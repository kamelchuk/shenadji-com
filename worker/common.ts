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
  LIQPAY_PUBLIC_KEY?: string;
  LIQPAY_PRIVATE_KEY?: string;
  LIQPAY_SIGN?: string; // 'sha1' — запасний алгоритм підпису LiqPay (worker/liqpay.ts)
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
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Запит зі сторінок цього ж сайту (захист від чужих форм). */
export const sameOrigin = (req: Request) => {
  const origin = req.headers.get('origin');
  return !origin || new URL(origin).host === new URL(req.url).host;
};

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
