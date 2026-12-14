// Спільне для обробників Worker: змінні середовища, відповіді JSON, відправка в Telegram, пошту й Google Таблицю.

/* Мінімальні типи прив'язок Cloudflare (без @cloudflare/workers-types). */
export interface D1Result<T> { results: T[] }
export interface D1Stmt {
  bind(...v: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<{ meta: { last_row_id: number; changes: number } }>;
}
export interface D1 { prepare(sql: string): D1Stmt; batch(s: D1Stmt[]): Promise<unknown[]> }
export interface R2Obj { body: ReadableStream; size: number; httpEtag: string; httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string>; arrayBuffer(): Promise<ArrayBuffer> }
export interface R2 {
  get(key: string): Promise<R2Obj | null>;
  put(key: string, body: ReadableStream | ArrayBuffer | null, opts?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> }): Promise<unknown>;
  delete(key: string): Promise<void>;
}
export type ExecutionContext = { waitUntil(p: Promise<unknown>): void };

export interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  EMAIL?: { send(msg: Record<string, unknown>): Promise<{ messageId: string }> };
  LEAD_EMAIL_TO?: string;
  LEAD_EMAIL_FROM?: string;
  LEAD_FORM_URL?: string;
  TG_BOT_TOKEN?: string;
  TG_CHAT_ID?: string;
  // Магазин (worker/shop.ts)
  DB?: D1;
  FILES?: R2;
  WFP_MERCHANT?: string;
  WFP_SECRET?: string;
  WFP_DOMAIN?: string;
  MONO_TOKEN?: string;
  NP_API_KEY?: string;
  // LMS (worker/learn.ts): "1" лише на прев'ю — уроки відкриті без входу, прогрес у браузері.
  LMS_DEMO?: string;
  // Адмінка (worker/admin.ts)
  ADMIN_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ADMIN_PASSWORD?: string;
  // Telegram-бот блогу (worker/blogbot.ts)
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  BLOG_BOT_TOKEN?: string;
  BLOG_BOT_USERS?: string;
  GITHUB_TOKEN?: string;
  BLOG_REPO?: string;
  BLOG_BRANCH?: string;
  BLOG_CHANNEL?: string; // @username Telegram-каналу Шени (worker/channel.ts)
  BLOG_CHANNEL_EN?: string; // @username англійського каналу (worker/channel.ts, worker/mirror.ts)
  // Захист форм від ботів: Cloudflare Turnstile. Працює, лише коли задано обидва (див. README, «Захист від спаму»).
  TURNSTILE_SITEKEY?: string; // Site Key (звичайна змінна)
  TURNSTILE_SECRET?: string;  // Secret Key (тип Secret)
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Запит зі сторінок цього ж сайту (захист від чужих форм і скриптів).
 *  Браузер завжди додає Origin до POST/PUT/PATCH/DELETE, тож запит без нього надіслав не наш сайт. */
export const sameOrigin = (req: Request) => {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host === new URL(req.url).host; } catch { return false; }
};

/** IP відвідувача (Cloudflare додає заголовок сам). */
export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') || 'unknown';

// ---------- Ліміти запитів (D1, таблиця rl) ----------
let rlReady: Promise<void> | null = null;
export function ensureRl(db: D1): Promise<void> {
  rlReady ??= db.prepare(`CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL)`).run()
    .then(() => undefined).catch((e) => { rlReady = null; throw e; });
  return rlReady;
}

/** Рахує запит і повідомляє, чи він ще в межах ліміту: не більше `limit` за `windowSec` секунд з одного ключа.
 *  Без бази або при збої бази пропускає (краще пропустити заявку, ніж загубити справжню). */
export async function rateLimit(env: Env, key: string, limit: number, windowSec: number): Promise<boolean> {
  if (!env.DB) return true;
  try {
    await ensureRl(env.DB);
    const now = Date.now();
    const row = await env.DB.prepare(`INSERT INTO rl (k, n, reset) VALUES (?, 1, ?)
      ON CONFLICT(k) DO UPDATE SET n = CASE WHEN rl.reset < ? THEN 1 ELSE rl.n + 1 END, reset = CASE WHEN rl.reset < ? THEN excluded.reset ELSE rl.reset END
      RETURNING n`).bind(key, now + windowSec * 1000, now, now).first<{ n: number }>();
    // Зрідка прибираємо старі записи.
    if (Math.random() < 0.02) await env.DB.prepare(`DELETE FROM rl WHERE reset < ?`).bind(now - 86400_000).run();
    return (row?.n ?? 1) <= limit;
  } catch (e) {
    console.error('rate limit', String(e));
    return true;
  }
}

// ---------- Cloudflare Turnstile ----------
export const turnstileOn = (env: Env) => !!(env.TURNSTILE_SITEKEY && env.TURNSTILE_SECRET);

/** Перевірка токена Turnstile з форми. Якщо ключі не задано, перевірки немає. */
export async function checkTurnstile(env: Env, req: Request, token: unknown): Promise<boolean> {
  if (!turnstileOn(env)) return true;
  if (typeof token !== 'string' || !token || token.length > 4096) return false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET!, response: token, remoteip: clientIp(req) });
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const out = await r.json() as { success?: boolean; 'error-codes'?: string[] };
    if (!out.success) console.log('turnstile fail', JSON.stringify(out['error-codes'] ?? []));
    return !!out.success;
  } catch (e) {
    // Turnstile недоступний: не блокуємо людей, ліміти все одно працюють.
    console.error('turnstile', String(e));
    return true;
  }
}

// ---------- Заголовки безпеки ----------
// Ті самі заголовки для статики задає public/_headers. Тут — для відповідей самого Worker (API, кабінет).
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://cloudflareinsights.com",
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://challenges.cloudflare.com",
  "form-action 'self' https://secure.wayforpay.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'content-security-policy': CSP,
};

/** Додає заголовки безпеки до відповіді (не чіпаючи вже заданих). */
export function secure(res: Response): Response {
  // Редиректи й відповіді fetch бувають незмінні: копіюємо.
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

/** Повідомлення Шені в Telegram (HTML). Без секретів просто пропускається. */
export async function tgSend(env: Env, html: string) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHAT_ID) return 'skip';
  const res = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TG_CHAT_ID, text: html.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`telegram: ${res.status} ${await res.text()}`);
  return 'ok';
}

// Google Форма «Заявки з сайту shenadji.com (форма для сайту)», прив'язана до Таблиці (аркуш «Заявки»).
// Форма приймає відповіді без входу в Google, тож ключі й дозволи не потрібні.
// Номери entry.* — це поля форми; якщо в формі змінити чи додати питання, номери треба оновити тут.
const FORM_FIELDS = {
  name: 'entry.1831810605', email: 'entry.2061299996', telegram: 'entry.1446707036', phone: 'entry.589967831',
  topic: 'entry.203472510', source: 'entry.781909292', lang: 'entry.1994299352',
} as const;
export type SheetRow = Record<keyof typeof FORM_FIELDS, string>;

export async function toSheet(env: Env, row: SheetRow) {
  if (!env.LEAD_FORM_URL) return 'skip';
  const body = new URLSearchParams();
  // Текст, що починається з = + - @, Таблиця сприйняла б як формулу: додаємо апостроф.
  for (const [k, field] of Object.entries(FORM_FIELDS)) {
    const v = String(row[k as keyof SheetRow] ?? '');
    body.set(field, /^[=+\-@]/.test(v) ? `'${v}` : v);
  }
  const res = await fetch(env.LEAD_FORM_URL, { method: 'POST', body, redirect: 'manual' });
  // Успішна відповідь Google Форми — 200 зі сторінкою «відповідь записано» (або редірект на неї).
  if (res.status >= 400) throw new Error(`form: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return 'ok';
}

/** Лист через Cloudflare Email Service (binding EMAIL). Без нього пропускається. */
export async function sendMail(env: Env, msg: { to: string[]; subject: string; text: string; html: string; replyTo?: string; attachments?: unknown[] }) {
  if (!env.EMAIL || !msg.to.length) return 'skip';
  await env.EMAIL.send({ ...msg, from: { email: env.LEAD_EMAIL_FROM || 'site@shenadji.com', name: 'Shena Dji' } });
  return 'ok';
}
