// Адмінка магазину: /api/admin/* (сторінка /admin, src/pages/admin.astro).
//
// Вхід (будь-який із двох, налаштовується в Cloudflare):
//  1. Cloudflare Access (рекомендовано): застосунок Zero Trust на shenadji.com/admin і shenadji.com/api/admin,
//     вхід кодом на пошту. Worker перевіряє підпис токена Access (заголовок Cf-Access-Jwt-Assertion).
//     Змінні: ACCESS_TEAM_DOMAIN (напр. shena.cloudflareaccess.com), ACCESS_AUD (Application Audience tag),
//     ADMIN_EMAILS (через кому; порожньо — будь-хто, кого пустив Access).
//  2. Пароль: Secret ADMIN_PASSWORD; сторінка /admin попросить його один раз (зберігається в браузері).
// Нічого не налаштовано → адмінка закрита (503).
import { ORDER_STATUSES, type Product, type OrderStatus } from '../src/data/shop';
import { json, clean, sameOrigin, clientIp, ensureRl, type Env } from './common';
import { blogBotSetup } from './blogbot';
import { handleLearnAdmin, enrollFromOrder } from './learn';
import { COURSES } from '../src/data/courses';
import { allProducts, ensureDB, saveProductStmt, paymentsAvailable, sendEbooks, type OrderRow } from './shop';

// ---------- Перевірка входу ----------
let jwks: { at: number; keys: (JsonWebKey & { kid?: string })[] } | null = null;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

async function accessEmail(req: Request, env: Env): Promise<string | null> {
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  const header = JSON.parse(new TextDecoder().decode(b64url(h))) as { kid?: string; alg?: string };
  const payload = JSON.parse(new TextDecoder().decode(b64url(p))) as { aud?: string | string[]; exp?: number; email?: string; iss?: string };
  if (header.alg !== 'RS256') return null;
  if (!jwks || Date.now() - jwks.at > 3600_000) {
    const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
    jwks = { at: Date.now(), keys: ((await r.json()) as { keys: (JsonWebKey & { kid?: string })[] }).keys };
  }
  const jwk = jwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD) || !payload.exp || payload.exp * 1000 < Date.now() || !payload.email) return null;
  const allow = (env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.includes(payload.email.toLowerCase())) return null;
  return payload.email;
}

async function sameText(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

// Захист пароля від підбору: 5 невірних паролів з однієї IP за 15 хвилин → вхід за паролем з неї закрито на 15 хвилин.
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;

async function lockedUntil(env: Env, ip: string): Promise<number> {
  if (!env.DB) return 0;
  await ensureRl(env.DB);
  const r = await env.DB.prepare(`SELECT n, reset FROM rl WHERE k = ?`).bind(`admin:${ip}`).first<{ n: number; reset: number }>();
  return r && r.n >= MAX_FAILS && r.reset > Date.now() ? r.reset : 0;
}

async function countFail(env: Env, ip: string) {
  if (!env.DB) return;
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO rl (k, n, reset) VALUES (?, 1, ?)
    ON CONFLICT(k) DO UPDATE SET
      n = CASE WHEN rl.reset < ? THEN 1 ELSE rl.n + 1 END,
      reset = CASE WHEN rl.reset < ? THEN excluded.reset WHEN rl.n + 1 >= ? THEN ? ELSE rl.reset END`)
    .bind(`admin:${ip}`, now + LOCK_MS, now, now, MAX_FAILS, now + LOCK_MS).run();
  console.log('admin: wrong password from', ip);
}

type Auth = { user: string } | { locked: number } | null;

async function adminUser(req: Request, env: Env): Promise<Auth> {
  try { const email = await accessEmail(req, env); if (email) return { user: email }; } catch (e) { console.error('access jwt', String(e)); }
  const pass = req.headers.get('x-admin-password');
  if (!env.ADMIN_PASSWORD || !pass) return null;
  const ip = clientIp(req);
  try {
    const until = await lockedUntil(env, ip);
    if (until) return { locked: until };
    if (await sameText(pass, env.ADMIN_PASSWORD)) return { user: 'password' };
    await countFail(env, ip);
  } catch (e) {
    // Збій бази не має відкривати адмінку: лише перевіряємо пароль без лічильника.
    console.error('admin lock', String(e));
    if (await sameText(pass, env.ADMIN_PASSWORD)) return { user: 'password' };
  }
  return null;
}

// ---------- Товари ----------
const STATUSES = ['active', 'preorder', 'soldout', 'hidden'] as const;

function parseProduct(raw: Record<string, unknown>, id: string, prev?: Product): Product | string {
  const txt = (o: unknown) => {
    const x = (o ?? {}) as Record<string, unknown>;
    return { title: clean(x.title, 120), text: clean(x.text, 200), desc: String(x.desc ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, 4000), badge: clean(x.badge, 40) };
  };
  const uk = txt(raw.uk); const en = txt(raw.en);
  if (!uk.title) return 'title';
  if (!en.title) en.title = uk.title;
  const price = Math.round(Number(raw.price));
  if (!(price > 0 && price < 1_000_000)) return 'price';
  const imgOk = (s: string) => /^\/(shop|api\/shop\/img)\/[\w./%-]+$/.test(s);
  const images = (Array.isArray(raw.images) ? raw.images : []).map((s) => clean(s, 300)).filter(imgOk).slice(0, 8);
  const options = (Array.isArray(raw.options) ? raw.options : []).slice(0, 12)
    .map((o) => ({ uk: clean((o as Record<string, unknown>)?.uk, 60), en: clean((o as Record<string, unknown>)?.en, 60) }))
    .filter((o) => o.uk).map((o) => ({ uk: o.uk, en: o.en || o.uk }));
  const file = raw.file && typeof raw.file === 'object' ? raw.file as Product['file'] : null;
  return {
    id, sort: Math.round(Number(raw.sort) || 0),
    status: STATUSES.includes(raw.status as never) ? raw.status as Product['status'] : 'hidden',
    kind: raw.kind === 'ebook' || raw.kind === 'course' ? raw.kind : 'physical',
    course: raw.kind === 'course' && COURSES[String(raw.course)] ? String(raw.course) : undefined,
    price, look: raw.look === 'book' || raw.look === 'photo' ? raw.look : 'box',
    images, zsu: raw.zsu !== false,
    related: (Array.isArray(raw.related) ? raw.related : []).map((s) => clean(s, 40)).filter(Boolean).slice(0, 3),
    options, link: /^\/[\w/-]*$/.test(String(raw.link ?? '')) ? String(raw.link) : '',
    file: file && typeof file.key === 'string' && file.key.startsWith('ebook/') ? { key: file.key, name: clean(file.name, 120), size: Number(file.size) || 0 } : (prev?.file ?? null),
    uk, en,
  };
}

/** Курси в оплаченому замовленні → доступ у кабінет (worker/learn.ts). */
export async function courseAccess(env: Env, o: OrderRow, origin: string): Promise<string> {
  const d = JSON.parse(o.data) as { name: string; lang: string; lines: { id: string; kind: string }[] };
  const lines = d.lines.filter((l) => l.kind === 'course');
  if (!lines.length) return '';
  const products = await allProducts(env);
  const ids = lines.map((l) => products.find((p) => p.id === l.id)?.course).filter((x): x is string => !!x);
  return enrollFromOrder(env, origin, o, d.name, ids, d.lang).catch((e) => { console.error('lms enroll', o.number, String(e)); return `⚠️ Курс не відкрито автоматично (${String(e).slice(0, 120)}). Відкрийте вручну в адмінці → Учні.`; });
}

// ---------- Маршрути ----------
export async function handleAdmin(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.ADMIN_PASSWORD && !(env.ACCESS_AUD && env.ACCESS_TEAM_DOMAIN)) return json({ ok: false, error: 'not configured' }, 503);
  if (req.method !== 'GET' && !sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  const auth = await adminUser(req, env);
  if (auth && 'locked' in auth) return json({ ok: false, error: 'locked', until: auth.locked }, 429);
  if (!auth) return json({ ok: false, error: 'auth', password: !!env.ADMIN_PASSWORD }, 401);
  const user = auth.user;
  const p = url.pathname.replace(/^\/api\/admin/, '');
  const m = req.method;
  try {
    if (p.startsWith('/learn/')) return await handleLearnAdmin(req, env, url, p);
    if (p === '/blogbot-setup' && m === 'POST') return await blogBotSetup(env);
    if (p === '/me') return json({ ok: true, user, db: !!env.DB, files: !!env.FILES, email: !!env.EMAIL, payments: paymentsAvailable(env) });

    if (p === '/products' && m === 'GET') return json({ ok: true, products: await allProducts(env) });
    const pm = p.match(/^\/products\/([a-z0-9-]{2,40})$/);
    if (pm) {
      if (!env.DB) return json({ ok: false, error: 'no db' }, 503);
      await ensureDB(env.DB);
      const id = pm[1];
      if (m === 'PUT') {
        const prev = (await allProducts(env)).find((x) => x.id === id);
        const prod = parseProduct(await req.json() as Record<string, unknown>, id, prev);
        if (typeof prod === 'string') return json({ ok: false, error: prod }, 422);
        await saveProductStmt(env.DB, prod).run();
        return json({ ok: true, product: prod });
      }
      if (m === 'DELETE') {
        await env.DB.prepare(`DELETE FROM products WHERE id = ?`).bind(id).run();
        return json({ ok: true });
      }
    }

    if (p === '/upload' && m === 'POST') {
      if (!env.FILES) return json({ ok: false, error: 'no storage' }, 503);
      const kind = url.searchParams.get('kind') === 'ebook' ? 'ebook' : 'img';
      const name = decodeURIComponent(req.headers.get('x-file-name') || 'file').replace(/[^\w.\-а-яіїєґА-ЯІЇЄҐ ]/g, '_').slice(-100);
      const type = req.headers.get('content-type') || 'application/octet-stream';
      const size = Number(req.headers.get('content-length') || 0);
      if (kind === 'img' && !/^image\/(jpeg|png|webp|avif|gif)$/.test(type)) return json({ ok: false, error: 'type' }, 415);
      if (size > (kind === 'img' ? 10 : 90) * 1024 * 1024) return json({ ok: false, error: 'size' }, 413);
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase().replace(/[^.\w]/g, '') : '';
      const key = `${kind}/${Date.now().toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}${ext}`;
      const buf = await req.arrayBuffer();
      await env.FILES.put(key, buf, { httpMetadata: { contentType: type }, customMetadata: { name } });
      return kind === 'img' ? json({ ok: true, url: `/api/shop/${key}` }) : json({ ok: true, file: { key, name, size: buf.byteLength } });
    }

    if (p === '/orders' && m === 'GET') {
      if (!env.DB) return json({ ok: true, orders: [] });
      await ensureDB(env.DB);
      const status = url.searchParams.get('status');
      const q = status && ORDER_STATUSES.includes(status as OrderStatus)
        ? env.DB.prepare(`SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 300`).bind(status)
        : env.DB.prepare(`SELECT * FROM orders ORDER BY id DESC LIMIT 300`);
      const { results } = await q.all<OrderRow>();
      return json({ ok: true, orders: results.map(({ token: _t, data, ...o }) => ({ ...o, data: JSON.parse(data) })) });
    }
    const om = p.match(/^\/orders\/(\d+)(\/ebook)?$/);
    if (om && env.DB) {
      await ensureDB(env.DB);
      const o = await env.DB.prepare(`SELECT * FROM orders WHERE id = ?`).bind(Number(om[1])).first<OrderRow>();
      if (!o) return json({ ok: false, error: 'not found' }, 404);
      if (om[2] && m === 'POST') return json({ ok: true, note: await sendEbooks(env, o, url.origin) });
      if (m === 'PATCH') {
        const b = await req.json() as Record<string, unknown>;
        const status = ORDER_STATUSES.includes(b.status as OrderStatus) ? b.status as OrderStatus : o.status;
        const note = b.note === undefined ? o.note : String(b.note).slice(0, 2000);
        const paidAt = !o.paid_at && (status === 'paid' || status === 'shipped' || status === 'done') ? new Date().toISOString() : o.paid_at;
        await env.DB.prepare(`UPDATE orders SET status = ?, note = ?, paid_at = ? WHERE id = ?`).bind(status, note, paidAt, o.id).run();
        // Оплату підтверджено вручну (напр. переказ на картку): відкрити курси із замовлення.
        let lms = '';
        if (!o.paid_at && paidAt) lms = await courseAccess(env, o, url.origin);
        return json({ ok: true, lms });
      }
    }
  } catch (e) {
    console.error('admin', p, String(e));
    return json({ ok: false, error: String(e).slice(0, 200) }, 500);
  }
  return json({ ok: false, error: 'not found' }, 404);
}
