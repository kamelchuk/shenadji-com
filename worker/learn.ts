// LMS: кабінет учениці на /learn (сторінки статичні з Astro, дані й доступ тут).
//
// Доступ:
//   /learn/<курс>/<урок> віддаємо лише учасницям курсу (крім безкоштовних уроків з src/data/courses.ts → free).
//   Без входу → /learn?next=…, без доступу до курсу → /learn/<курс>?locked=<урок>.
//   LMS_DEMO = "1" (лише на прев'ю гілок, wrangler.jsonc → previews.vars) відкриває все без входу,
//   прогрес тоді зберігається в браузері.
//
// Вхід без пароля:
//   POST /api/learn/login {email}        код із 6 цифр і посилання на пошту (Cloudflare Email Sending), 15 хв.
//   POST /api/learn/verify {email, code} → cookie сесії (120 днів).
//   POST /api/learn/enter {t}            вхід за посиланням (з листа або створене в адмінці, 7 днів).
//   POST /api/learn/logout
// Дані:
//   GET  /api/learn/me                   хто увійшов, курси, тиждень темпу
//   GET  /api/learn/progress?course=     прогрес по уроках
//   PUT  /api/learn/progress             {course, lesson, done?, days?, answers?}
// Адмінка (через worker/admin.ts, після перевірки входу адміна): /api/admin/learn/*.
//
// Таблиці D1 (та сама база DB, що й магазин) створюються самі: lms_users, lms_enroll, lms_tokens, lms_progress.
// Відповіді щоденника бачить лише сама учениця: адмінка показує тільки кількість пройденого.
import { COURSES, paceFor } from '../src/data/courses';
import { json, clean, esc, sameOrigin, sendMail, tgSend, type Env, type D1 } from './common';

const SESSION_DAYS = 120;
const COOKIE = 'sl_s';

let ready: Promise<void> | null = null;
function ensureLMS(db: D1): Promise<void> {
  ready ??= db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS lms_users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT DEFAULT '', created_at TEXT NOT NULL)`),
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

/** Одноразове посилання для входу: /learn/enter?t=… (сторінка з кнопкою, щоб прев'ю посилань у месенджерах його не «з'їдали»). */
export async function loginLink(env: Env, userId: number, origin: string, days = 7, next = '') {
  const tok = randomToken();
  await env.DB!.prepare(`INSERT INTO lms_tokens (hash, kind, user_id, expires_at) VALUES (?, 'link', ?, ?)`)
    .bind(await sha(tok), userId, Date.now() + days * 864e5).run();
  return `${origin}/learn/enter?t=${tok}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
}

/** Створює ученицю (або знаходить за email) і відкриває курс. Для адмінки і для оплати курсу. */
export async function grantCourse(env: Env, email: string, name: string, course: string, source: string, startedAt?: string) {
  await ensureLMS(env.DB!);
  email = email.toLowerCase();
  await env.DB!.prepare(`INSERT INTO lms_users (email, name, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE lms_users.name END`)
    .bind(email, name, now()).run();
  const u = (await env.DB!.prepare(`SELECT id, email, name FROM lms_users WHERE email = ?`).bind(email).first<User>())!;
  await env.DB!.prepare(`INSERT INTO lms_enroll (user_id, course, created_at, started_at, source) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, course) DO NOTHING`)
    .bind(u.id, course, now(), startedAt || now(), source).run();
  return u;
}

// ---------- Ворота для сторінок уроків ----------
export async function gateLearn(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  const m = path.match(/^\/learn\/([\w-]+)\/([\w-]+)$/);
  const course = m ? COURSES[m[1]] : undefined;
  const isLesson = !!(m && course && m[2] !== 'enter');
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
async function sendCode(env: Env, email: string, origin: string, next: string) {
  const u = await env.DB!.prepare(`SELECT id, email, name FROM lms_users WHERE email = ?`).bind(email).first<User>();
  // Лист лише тим, у кого є доступ до курсу; відповідь однакова, щоб не показувати, чия пошта є в базі.
  if (!u) return 'unknown';
  const has = await env.DB!.prepare(`SELECT 1 AS x FROM lms_enroll WHERE user_id = ? LIMIT 1`).bind(u.id).first();
  if (!has) return 'no course';
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  await env.DB!.prepare(`DELETE FROM lms_tokens WHERE kind = 'code' AND email = ?`).bind(email).run();
  await env.DB!.prepare(`INSERT INTO lms_tokens (hash, kind, user_id, email, expires_at) VALUES (?, 'code', ?, ?, ?)`)
    .bind(await sha(`${email}:${code}`), u.id, email, Date.now() + 15 * 60_000).run();
  const link = await loginLink(env, u.id, origin, 1 / 96, next);
  const hi = u.name ? `${u.name}, вітаю!` : 'Вітаю!';
  return sendMail(env, {
    to: [email], subject: `Код для входу: ${code} · Shena Dji`,
    text: `${hi}\n\nКод для входу в кабінет навчання: ${code}\nАбо відкрийте посилання: ${link}\n\nКод і посилання діють 15 хвилин. Якщо ви не просили вхід, просто проігноруйте цей лист.\n\nШена Джи`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#1E2430;max-width:520px">
      <p>${esc(hi)}</p><p>Код для входу в кабінет навчання:</p>
      <p style="font-size:32px;letter-spacing:6px;font-weight:700;color:#102A5C">${code}</p>
      <p><a href="${esc(link)}" style="display:inline-block;background:#D9779B;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700">Увійти в кабінет</a></p>
      <p style="color:#4A5263;font-size:14px">Код і посилання діють 15 хвилин. Якщо ви не просили вхід, просто проігноруйте цей лист.</p>
      <p style="font-family:Georgia,serif;color:#102A5C">Шена Джи</p></div>`,
  });
}

interface LessonData { days?: boolean[]; answers?: Record<string, string> }

export async function handleLearn(req: Request, env: Env, url: URL): Promise<Response> {
  const p = url.pathname.replace(/^\/api\/learn/, '');
  const m = req.method;
  if (m !== 'GET' && !sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  const demo = env.LMS_DEMO === '1';
  if (!env.DB) {
    if (p === '/me') return json({ ok: true, user: null, demo, login: false });
    return json({ ok: false, error: 'no db', demo }, 503);
  }
  await ensureLMS(env.DB);
  const secure = url.protocol === 'https:';
  let body: Record<string, unknown> = {};
  if (m === 'POST' || m === 'PUT') { try { body = await req.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); } }

  try {
    if (p === '/login' && m === 'POST') {
      const email = clean(body.email, 150).toLowerCase();
      if (!validEmail(email)) return json({ ok: false, error: 'email' }, 422);
      if (!env.EMAIL) return json({ ok: false, error: 'mail off' }, 503);
      const next = String(body.next ?? '').match(/^\/learn[\w/-]*$/)?.[0] ?? '';
      const r = await sendCode(env, email, url.origin, next).catch((e) => { console.error('learn code', String(e)); return 'error'; });
      console.log('learn login', email.replace(/^(.).*@/, '$1***@'), r);
      if (r === 'error') return json({ ok: false, error: 'send' }, 502);
      return json({ ok: true });
    }

    if (p === '/verify' && m === 'POST') {
      const email = clean(body.email, 150).toLowerCase();
      const code = clean(body.code, 10).replace(/\D/g, '');
      const row = await env.DB.prepare(`SELECT hash, user_id, tries FROM lms_tokens WHERE kind = 'code' AND email = ? AND expires_at > ?`).bind(email, Date.now()).first<{ hash: string; user_id: number; tries: number }>();
      if (!row) return json({ ok: false, error: 'expired' }, 400);
      if (row.hash !== await sha(`${email}:${code}`)) {
        if (row.tries >= 4) await env.DB.prepare(`DELETE FROM lms_tokens WHERE hash = ?`).bind(row.hash).run();
        else await env.DB.prepare(`UPDATE lms_tokens SET tries = tries + 1 WHERE hash = ?`).bind(row.hash).run();
        return json({ ok: false, error: row.tries >= 4 ? 'expired' : 'code' }, 400);
      }
      await env.DB.prepare(`DELETE FROM lms_tokens WHERE hash = ?`).bind(row.hash).run();
      return json({ ok: true }, 200, { 'set-cookie': await startSession(env, row.user_id, secure) });
    }

    if (p === '/enter' && m === 'POST') {
      const tok = clean(body.t, 100);
      const hash = await sha(tok);
      const row = await env.DB.prepare(`SELECT user_id FROM lms_tokens WHERE hash = ? AND kind = 'link' AND expires_at > ?`).bind(hash, Date.now()).first<{ user_id: number }>();
      if (!row) return json({ ok: false, error: 'expired' }, 400);
      await env.DB.prepare(`DELETE FROM lms_tokens WHERE hash = ?`).bind(hash).run();
      return json({ ok: true }, 200, { 'set-cookie': await startSession(env, row.user_id, secure) });
    }

    if (p === '/logout' && m === 'POST') {
      const tok = readCookie(req, COOKIE);
      if (tok) await env.DB.prepare(`DELETE FROM lms_tokens WHERE hash = ?`).bind(await sha(tok)).run();
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}` });
    }

    const user = await sessionUser(req, env);
    if (p === '/me') {
      if (!user) return json({ ok: true, user: null, demo, login: !!env.EMAIL });
      const { results } = await env.DB.prepare(`SELECT course, created_at, started_at FROM lms_enroll WHERE user_id = ?`).bind(user.id).all<{ course: string; created_at: string; started_at: string | null }>();
      const courses = results.filter((r) => COURSES[r.course]).map((r) => ({ id: r.course, started_at: r.started_at, pace: paceFor(COURSES[r.course], r.started_at) }));
      return json({ ok: true, user: { email: user.email, name: user.name }, courses, demo });
    }
    if (!user) return json({ ok: false, error: 'auth' }, 401);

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
    const u = await grantCourse(env, email, clean(b.name, 100), course, 'admin', started);
    if (clean(b.note, 300)) await env.DB.prepare(`UPDATE lms_enroll SET note = ? WHERE user_id = ? AND course = ?`).bind(clean(b.note, 300), u.id, course).run();
    return json({ ok: true, link: await loginLink(env, u.id, url.origin, 7, `/learn/${course}`) });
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
  if (p === '/learn/link' && m === 'POST') {
    const b = await req.json() as Record<string, unknown>;
    const u = await env.DB.prepare(`SELECT id FROM lms_users WHERE email = ?`).bind(clean(b.email, 150).toLowerCase()).first<{ id: number }>();
    if (!u) return json({ ok: false, error: 'not found' }, 404);
    return json({ ok: true, link: await loginLink(env, u.id, url.origin, 7, String(b.course ?? '') ? `/learn/${b.course}` : '') });
  }
  return json({ ok: false, error: 'not found' }, 404);
}

/** Повідомлення Шені про нову ученицю (для оплати курсу). */
export function notifyEnroll(env: Env, email: string, name: string, course: string, source: string) {
  return tgSend(env, `🎓 <b>Нова учениця курсу «${esc(COURSES[course]?.title ?? course)}»</b>\n\n${esc(name || '—')} · ${esc(email)}\nДжерело: ${esc(source)}`);
}
