// LMS: кабінет учениці на /learn (сторінки статичні з Astro, дані й доступ тут).
//
// Доступ:
//   /learn/<курс>/<урок> віддаємо лише учасницям курсу (крім безкоштовних уроків з src/data/courses.ts → free).
//   Без входу → /learn?next=…, без доступу до курсу → /learn/<курс>?locked=<урок>.
//   LMS_DEMO = "1" (лише на прев'ю гілок, wrangler.jsonc → previews.vars) відкриває все без входу,
//   прогрес тоді зберігається в браузері.
//
// Вхід за email і паролем (рішення Юрія 10.12.2026):
//   пароль генерується, коли учениця оплатила курс (лист з логіном і паролем) або коли Шена відкриває доступ вручну
//   в адмінці (пароль показується там, щоб передати учениці, і йде листом, якщо пошта сайту увімкнена).
//   POST /api/learn/login {email, password} → cookie сесії (120 днів). 5 помилок → пауза 15 хв.
//   POST /api/learn/password {current, next} зміна пароля самою ученицею.
//   POST /api/learn/logout
// Дані:
//   GET  /api/learn/me                   хто увійшов, курси, тиждень темпу
//   GET  /api/learn/progress?course=     прогрес по уроках
//   PUT  /api/learn/progress             {course, lesson, done?, days?, answers?}
// Адмінка (через worker/admin.ts, після перевірки входу адміна): /api/admin/learn/*.
//
// Таблиці D1 (та сама база DB, що й магазин) створюються самі: lms_users, lms_enroll, lms_tokens, lms_progress.
// Щоденник і практику учениці бачить також Шена в адмінці (рішення Юрія 10.12.2026).
import { COURSES, paceFor } from '../src/data/courses';
import { json, clean, esc, sameOrigin, clientIp, rateLimit, sendMail, tgSend, type Env, type D1 } from './common';

const SESSION_DAYS = 120;
const COOKIE = 'sl_s';

let ready: Promise<void> | null = null;
function ensureLMS(db: D1): Promise<void> {
  ready ??= db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS lms_users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT DEFAULT '', created_at TEXT NOT NULL,
      pass TEXT DEFAULT '', fails INTEGER DEFAULT 0, locked_until INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lms_enroll (user_id INTEGER NOT NULL, course TEXT NOT NULL, created_at TEXT NOT NULL, started_at TEXT, source TEXT DEFAULT '', note TEXT DEFAULT '', PRIMARY KEY (user_id, course))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lms_tokens (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER, email TEXT, expires_at INTEGER NOT NULL, tries INTEGER DEFAULT 0)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS lms_tokens_email ON lms_tokens(email, kind)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lms_progress (user_id INTEGER NOT NULL, course TEXT NOT NULL, lesson TEXT NOT NULL, done_at TEXT, data TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL, PRIMARY KEY (user_id, course, lesson))`),
  ]).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

interface User { id: number; email: string; name: string }

// ---------- Паролі (PBKDF2-SHA256, сіль на кожен пароль) ----------
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
async function pbkdf2(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iter = 100_000;
  return `pbkdf2$${iter}$${hex(salt)}$${await pbkdf2(password, salt, iter)}`;
}
async function checkPassword(password: string, stored: string) {
  const [kind, iter, salt, hash] = stored.split('$');
  if (kind !== 'pbkdf2' || !hash) return false;
  const got = await pbkdf2(password, unhex(salt), Number(iter));
  let d = got.length ^ hash.length;
  for (let i = 0; i < Math.min(got.length, hash.length); i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}
/** Пароль, який легко передиктувати й набрати з телефона: без схожих символів (0/O, 1/l/I). */
export function newPassword() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  const s = [...r].map((x) => abc[x % abc.length]).join('');
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
/** Задає новий пароль учениці й повертає його відкритим текстом (лише щоб передати учениці). */
export async function setNewPassword(env: Env, userId: number) {
  const pw = newPassword();
  await env.DB!.prepare(`UPDATE lms_users SET pass = ?, fails = 0, locked_until = 0 WHERE id = ?`).bind(await hashPassword(pw), userId).run();
  await env.DB!.prepare(`DELETE FROM lms_tokens WHERE user_id = ? AND kind = 'session'`).bind(userId).run();
  return pw;
}

/** Лист учениці з логіном і паролем. */
export async function mailCredentials(env: Env, origin: string, email: string, name: string, password: string, courseTitle: string) {
  const hi = name ? `${name}, вітаю!` : 'Вітаю!';
  const url = `${origin}/learn`;
  return sendMail(env, {
    to: [email], subject: `Доступ до курсу «${courseTitle}» · Shena Dji`,
    replyTo: env.LEAD_EMAIL_TO?.split(',')[0]?.trim(),
    text: `${hi}\n\nВаш доступ до курсу «${courseTitle}» відкрито.\n\nКабінет навчання: ${url}\nЛогін: ${email}\nПароль: ${password}\n\nПароль можна змінити в кабінеті. Збережіть цей лист.\n\nЗ теплом,\nШена`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1E2430;max-width:520px">
      <p>${esc(hi)}</p><p>Ваш доступ до курсу <b>«${esc(courseTitle)}»</b> відкрито.</p>
      <table cellpadding="6" style="font-size:16px;background:#F8F6F4;border-radius:12px"><tr><td style="color:#4A5263">Логін</td><td><b>${esc(email)}</b></td></tr>
      <tr><td style="color:#4A5263">Пароль</td><td><b style="font-family:monospace;font-size:18px;letter-spacing:1px">${esc(password)}</b></td></tr></table>
      <p><a href="${esc(url)}" style="display:inline-block;background:#D9779B;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700">Увійти в кабінет</a></p>
      <p style="color:#4A5263;font-size:14px">Пароль можна змінити в кабінеті. Збережіть цей лист.</p>
      <p style="font-family:Georgia,serif;color:#102A5C">З теплом,<br>Шена</p></div>`,
  });
}

function readCookie(req: Request, name: string) {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : '';
}

async function sessionUser(req: Request, env: Env): Promise<User | null> {
  const tok = readCookie(req, COOKIE);
  if (!tok || !env.DB) return null;
  await ensureLMS(env.DB);
  return env.DB.prepare(`SELECT u.id, u.email, u.name FROM lms_tokens t JOIN lms_users u ON u.id = t.user_id WHERE t.hash = ? AND t.kind = 'session' AND t.expires_at > ?`)
    .bind(await sha(tok), Date.now()).first<User>();
}

async function enrollment(env: Env, userId: number, course: string) {
  return env.DB!.prepare(`SELECT * FROM lms_enroll WHERE user_id = ? AND course = ?`).bind(userId, course).first<{ started_at: string | null; created_at: string }>();
}

async function startSession(env: Env, userId: number, secure: boolean) {
  const tok = randomToken();
  await env.DB!.prepare(`INSERT INTO lms_tokens (hash, kind, user_id, expires_at) VALUES (?, 'session', ?, ?)`)
    .bind(await sha(tok), userId, Date.now() + SESSION_DAYS * 864e5).run();
  return `${COOKIE}=${tok}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** Створює ученицю (або знаходить за email) і відкриває курс. Для адмінки і для оплати курсу. */
export async function grantCourse(env: Env, email: string, name: string, course: string, source: string, startedAt?: string) {
  await ensureLMS(env.DB!);
  email = email.toLowerCase();
  await env.DB!.prepare(`INSERT INTO lms_users (email, name, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE lms_users.name END`)
    .bind(email, name, now()).run();
  const u = (await env.DB!.prepare(`SELECT id, email, name, pass FROM lms_users WHERE email = ?`).bind(email).first<User & { pass: string }>())!;
  await env.DB!.prepare(`INSERT INTO lms_enroll (user_id, course, created_at, started_at, source) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, course) DO NOTHING`)
    .bind(u.id, course, now(), startedAt || now(), source).run();
  return { ...u, hasPassword: !!u.pass };
}

/** Після оплати замовлення: відкрити курси з нього, дати пароль новій учениці й надіслати лист. Повертає примітку для Шени. */
export async function enrollFromOrder(env: Env, origin: string, order: { number: string; email: string | null }, name: string, courseIds: string[], lang = 'uk'): Promise<string> {
  if (!env.DB || !order.email || !courseIds.length) return '';
  const notes: string[] = [];
  for (const id of courseIds) {
    const c = COURSES[id];
    if (!c) continue;
    const u = await grantCourse(env, order.email, name, id, `order ${order.number}`);
    if (u.hasPassword) {
      notes.push(`🎓 Курс «${c.title}» відкрито в кабінеті ${order.email} (пароль у неї вже був).`);
      if (env.EMAIL) await sendMail(env, { to: [order.email], subject: `Курс «${c.title}» відкрито · Shena Dji`, text: `Вітаю!\n\nКурс «${c.title}» уже у вашому кабінеті: ${origin}/learn\nВхід тим самим логіном і паролем.\n\nЗ теплом,\nШена`, html: `<p style="font-family:Arial,sans-serif;font-size:16px">Вітаю!<br><br>Курс «${esc(c.title)}» уже у вашому кабінеті: <a href="${origin}/learn">${origin}/learn</a><br>Вхід тим самим логіном і паролем.<br><br>З теплом,<br>Шена</p>` }).catch(() => 'error');
      continue;
    }
    const pw = await setNewPassword(env, u.id);
    let sent = 'skip';
    try { sent = await mailCredentials(env, origin, order.email, name, pw, c.title); } catch (e) { console.error('lms mail', String(e)); sent = 'error'; }
    notes.push(sent === 'ok'
      ? `🎓 Курс «${c.title}» відкрито, логін і пароль надіслано на ${order.email}.`
      : `🎓 Курс «${c.title}» відкрито, але лист не пішов (пошта сайту не увімкнена). Передайте учениці: логін ${order.email}, пароль ${pw}`);
  }
  void lang;
  return notes.join('\n');
}

// ---------- Ворота для сторінок уроків ----------
export async function gateLearn(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  const m = path.match(/^\/learn\/([\w-]+)\/([\w-]+)$/);
  const course = m ? COURSES[m[1]] : undefined;
  const isLesson = !!(m && course);
  if (!isLesson || env.LMS_DEMO === '1' || course!.free.includes(m![2])) return env.ASSETS.fetch(req);
  const user = await sessionUser(req, env).catch(() => null);
  if (!user) return Response.redirect(`${url.origin}/learn?next=${encodeURIComponent(path)}`, 302);
  if (!(await enrollment(env, user.id, course!.id))) return Response.redirect(`${url.origin}/learn/${course!.id}?locked=${m![2]}`, 302);
  const res = await env.ASSETS.fetch(req);
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'private, no-store');
  return out;
}

// ---------- API учениці ----------
interface LessonData { days?: boolean[]; answers?: Record<string, string> }

export async function handleLearn(req: Request, env: Env, url: URL): Promise<Response> {
  const p = url.pathname.replace(/^\/api\/learn/, '');
  const m = req.method;
  if (m !== 'GET' && !sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  const demo = env.LMS_DEMO === '1';
  if (!env.DB) {
    if (p === '/me') return json({ ok: true, user: null, demo });
    return json({ ok: false, error: 'no db', demo }, 503);
  }
  await ensureLMS(env.DB);
  const secure = url.protocol === 'https:';
  let body: Record<string, unknown> = {};
  if (m === 'POST' || m === 'PUT') { try { body = await req.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); } }

  try {
    if (p === '/login' && m === 'POST') {
      // Крім блоку на акаунт після 5 помилок: не більше 20 спроб входу за 15 хвилин з однієї адреси.
      if (!(await rateLimit(env, `login:${clientIp(req)}`, 20, 900))) return json({ ok: false, error: 'locked' }, 429);
      const email = clean(body.email, 150).toLowerCase();
      const password = String(body.password ?? '').trim().slice(0, 200);
      if (!validEmail(email) || !password) return json({ ok: false, error: 'wrong' }, 400);
      const u = await env.DB.prepare(`SELECT id, pass, fails, locked_until FROM lms_users WHERE email = ?`).bind(email).first<{ id: number; pass: string; fails: number; locked_until: number }>();
      if (u && u.locked_until > Date.now()) return json({ ok: false, error: 'locked' }, 429);
      if (!u || !u.pass || !(await checkPassword(password, u.pass))) {
        if (u) await env.DB.prepare(`UPDATE lms_users SET fails = fails + 1, locked_until = CASE WHEN fails + 1 >= 5 THEN ? ELSE 0 END WHERE id = ?`).bind(Date.now() + 15 * 60_000, u.id).run();
        if (u && u.fails + 1 >= 5) await env.DB.prepare(`UPDATE lms_users SET fails = 0 WHERE id = ?`).bind(u.id).run();
        return json({ ok: false, error: 'wrong' }, 400);
      }
      await env.DB.prepare(`UPDATE lms_users SET fails = 0, locked_until = 0 WHERE id = ?`).bind(u.id).run();
      return json({ ok: true }, 200, { 'set-cookie': await startSession(env, u.id, secure) });
    }

    if (p === '/logout' && m === 'POST') {
      const tok = readCookie(req, COOKIE);
      if (tok) await env.DB.prepare(`DELETE FROM lms_tokens WHERE hash = ?`).bind(await sha(tok)).run();
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}` });
    }

    const user = await sessionUser(req, env);
    if (p === '/me') {
      if (!user) return json({ ok: true, user: null, demo });
      const { results } = await env.DB.prepare(`SELECT course, created_at, started_at FROM lms_enroll WHERE user_id = ?`).bind(user.id).all<{ course: string; created_at: string; started_at: string | null }>();
      const courses = results.filter((r) => COURSES[r.course]).map((r) => ({ id: r.course, started_at: r.started_at, pace: paceFor(COURSES[r.course], r.started_at) }));
      return json({ ok: true, user: { email: user.email, name: user.name }, courses, demo });
    }
    if (!user) return json({ ok: false, error: 'auth' }, 401);

    if (p === '/password' && m === 'POST') {
      const row = await env.DB.prepare(`SELECT pass FROM lms_users WHERE id = ?`).bind(user.id).first<{ pass: string }>();
      if (!row?.pass || !(await checkPassword(String(body.current ?? '').trim(), row.pass))) return json({ ok: false, error: 'current' }, 400);
      const next = String(body.next ?? '').trim();
      if (next.length < 8 || next.length > 200) return json({ ok: false, error: 'short' }, 422);
      await env.DB.prepare(`UPDATE lms_users SET pass = ? WHERE id = ?`).bind(await hashPassword(next), user.id).run();
      // Інші пристрої виходять, цей лишається.
      const tok = readCookie(req, COOKIE);
      await env.DB.prepare(`DELETE FROM lms_tokens WHERE user_id = ? AND kind = 'session' AND hash <> ?`).bind(user.id, await sha(tok)).run();
      return json({ ok: true });
    }

    if (p === '/progress') {
      const course = String((m === 'GET' ? url.searchParams.get('course') : body.course) ?? '');
      if (!COURSES[course]) return json({ ok: false, error: 'course' }, 404);
      if (!(await enrollment(env, user.id, course))) return json({ ok: false, error: 'not enrolled' }, 403);
      if (m === 'GET') {
        const { results } = await env.DB.prepare(`SELECT lesson, done_at, data FROM lms_progress WHERE user_id = ? AND course = ?`).bind(user.id, course).all<{ lesson: string; done_at: string | null; data: string }>();
        return json({ ok: true, lessons: Object.fromEntries(results.map((r) => [r.lesson, { done: !!r.done_at, done_at: r.done_at, ...JSON.parse(r.data) }])) });
      }
      if (m === 'PUT') {
        const lesson = clean(body.lesson, 60);
        if (!/^[\w-]{2,60}$/.test(lesson)) return json({ ok: false, error: 'lesson' }, 422);
        const prev = await env.DB.prepare(`SELECT done_at, data FROM lms_progress WHERE user_id = ? AND course = ? AND lesson = ?`).bind(user.id, course, lesson).first<{ done_at: string | null; data: string }>();
        const data: LessonData = prev ? JSON.parse(prev.data) : {};
        if (Array.isArray(body.days)) data.days = (body.days as unknown[]).slice(0, 7).map(Boolean);
        if (body.answers && typeof body.answers === 'object') {
          const a = { ...(data.answers ?? {}) };
          for (const [k, v] of Object.entries(body.answers as Record<string, unknown>).slice(0, 20)) {
            if (/^\d{1,2}$/.test(k)) a[k] = String(v ?? '').replace(/\r/g, '').slice(0, 8000);
          }
          data.answers = a;
        }
        const doneAt = body.done === true ? (prev?.done_at ?? now()) : body.done === false ? null : (prev?.done_at ?? null);
        const raw = JSON.stringify(data);
        if (raw.length > 60_000) return json({ ok: false, error: 'too long' }, 413);
        await env.DB.prepare(`INSERT INTO lms_progress (user_id, course, lesson, done_at, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, course, lesson) DO UPDATE SET done_at = excluded.done_at, data = excluded.data, updated_at = excluded.updated_at`)
          .bind(user.id, course, lesson, doneAt, raw, now()).run();
        return json({ ok: true, done: !!doneAt });
      }
    }
  } catch (e) {
    console.error('learn', p, String(e));
    return json({ ok: false, error: 'server' }, 500);
  }
  return json({ ok: false, error: 'not found' }, 404);
}

// ---------- Адмінка: учні ----------
export async function handleLearnAdmin(req: Request, env: Env, url: URL, p: string): Promise<Response> {
  if (!env.DB) return json({ ok: false, error: 'no db' }, 503);
  await ensureLMS(env.DB);
  const m = req.method;
  if (p === '/learn/students' && m === 'GET') {
    const { results } = await env.DB.prepare(`
      SELECT u.email, u.name, e.course, e.created_at, e.started_at, e.source, e.note,
        (SELECT COUNT(*) FROM lms_progress p WHERE p.user_id = u.id AND p.course = e.course AND p.done_at IS NOT NULL) AS done,
        (SELECT MAX(updated_at) FROM lms_progress p WHERE p.user_id = u.id AND p.course = e.course) AS last_at
      FROM lms_enroll e JOIN lms_users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 1000`).all();
    const courses = Object.values(COURSES).map((c) => ({ id: c.id, title: c.title, lessons: c.pace.flat().length }));
    return json({ ok: true, students: results, courses, email: !!env.EMAIL });
  }
  if (p === '/learn/students' && m === 'POST') {
    const b = await req.json() as Record<string, unknown>;
    const email = clean(b.email, 150).toLowerCase();
    const course = String(b.course ?? '');
    if (!validEmail(email)) return json({ ok: false, error: 'email' }, 422);
    if (!COURSES[course]) return json({ ok: false, error: 'course' }, 422);
    const started = /^\d{4}-\d{2}-\d{2}$/.test(String(b.started_at ?? '')) ? `${b.started_at}T00:00:00.000Z` : undefined;
    const name = clean(b.name, 100);
    const u = await grantCourse(env, email, name, course, 'admin', started);
    if (clean(b.note, 300)) await env.DB.prepare(`UPDATE lms_enroll SET note = ? WHERE user_id = ? AND course = ?`).bind(clean(b.note, 300), u.id, course).run();
    if (u.hasPassword) return json({ ok: true, email, password: null });
    const password = await setNewPassword(env, u.id);
    let mailed = false;
    if (b.mail !== false && env.EMAIL) { try { mailed = (await mailCredentials(env, url.origin, email, name || u.name, password, COURSES[course].title)) === 'ok'; } catch (e) { console.error('lms mail', String(e)); } }
    return json({ ok: true, email, password, mailed });
  }
  if (p === '/learn/password' && m === 'POST') {
    const b = await req.json() as Record<string, unknown>;
    const u = await env.DB.prepare(`SELECT id, name FROM lms_users WHERE email = ?`).bind(clean(b.email, 150).toLowerCase()).first<{ id: number; name: string }>();
    if (!u) return json({ ok: false, error: 'not found' }, 404);
    const password = await setNewPassword(env, u.id);
    let mailed = false;
    const c = COURSES[String(b.course ?? '')];
    if (b.mail === true && env.EMAIL && c) { try { mailed = (await mailCredentials(env, url.origin, clean(b.email, 150).toLowerCase(), u.name, password, c.title)) === 'ok'; } catch (e) { console.error('lms mail', String(e)); } }
    return json({ ok: true, password, mailed });
  }
  if (p === '/learn/journal' && m === 'GET') {
    const u = await env.DB.prepare(`SELECT id FROM lms_users WHERE email = ?`).bind((url.searchParams.get('email') ?? '').toLowerCase()).first<{ id: number }>();
    if (!u) return json({ ok: false, error: 'not found' }, 404);
    const { results } = await env.DB.prepare(`SELECT lesson, done_at, data, updated_at FROM lms_progress WHERE user_id = ? AND course = ?`).bind(u.id, url.searchParams.get('course') ?? '').all<{ lesson: string; done_at: string | null; data: string; updated_at: string }>();
    return json({ ok: true, lessons: Object.fromEntries(results.map((r) => [r.lesson, { done_at: r.done_at, updated_at: r.updated_at, ...JSON.parse(r.data) }])) });
  }
  if (p === '/learn/students' && m === 'PATCH') {
    const b = await req.json() as Record<string, unknown>;
    const u = await env.DB.prepare(`SELECT id FROM lms_users WHERE email = ?`).bind(clean(b.email, 150).toLowerCase()).first<{ id: number }>();
    if (!u) return json({ ok: false, error: 'not found' }, 404);
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.started_at ?? ''))) await env.DB.prepare(`UPDATE lms_enroll SET started_at = ? WHERE user_id = ? AND course = ?`).bind(`${b.started_at}T00:00:00.000Z`, u.id, String(b.course)).run();
    if (b.note !== undefined) await env.DB.prepare(`UPDATE lms_enroll SET note = ? WHERE user_id = ? AND course = ?`).bind(clean(b.note, 300), u.id, String(b.course)).run();
    return json({ ok: true });
  }
  if (p === '/learn/students' && m === 'DELETE') {
    const u = await env.DB.prepare(`SELECT id FROM lms_users WHERE email = ?`).bind((url.searchParams.get('email') ?? '').toLowerCase()).first<{ id: number }>();
    if (u) await env.DB.prepare(`DELETE FROM lms_enroll WHERE user_id = ? AND course = ?`).bind(u.id, url.searchParams.get('course') ?? '').run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'not found' }, 404);
}

/** Повідомлення Шені про нову ученицю (для оплати курсу). */
export function notifyEnroll(env: Env, email: string, name: string, course: string, source: string) {
  return tgSend(env, `🎓 <b>Нова учениця курсу «${esc(COURSES[course]?.title ?? course)}»</b>\n\n${esc(name || '—')} · ${esc(email)}\nДжерело: ${esc(source)}`);
}
