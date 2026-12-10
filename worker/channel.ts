// Telegram-канал Шени: статті блогу публікує бот блогу (BLOG_BOT_TOKEN), він має бути адміністратором каналу.
//
// Звідки статті: /blog/telegram.json (src/pages/blog/telegram.json.ts), збирається разом із сайтом.
// Що вже опубліковано: D1, таблиця blog_channel (slug → message_id), тож дублів немає.
// Режим (таблиця blog_settings, ключ channel_mode), керується командою /kanal у боті блогу:
//   off   нічого не публікуємо (типово);
//   burst заливка архіву: щохвилини до BURST статей без звуку, коли все залито — перехід в auto;
//   auto  нові статті з блогу йдуть у канал самі (зі звуком), щойно сайт перезбереться.
// Посилання на сайті: /api/tg/<slug> → пост у каналі (або сам канал, якщо статті там ще немає).
//
// Змінна BLOG_CHANNEL: @username каналу (Workers → shenadji-com → Settings → Variables, або vars у wrangler.jsonc).
import type { Env, D1 } from './common';

export interface FeedItem { slug: string; title: string; date: string; url: string; cover: string; text: string }
export type ChannelMode = 'off' | 'burst' | 'auto';
const BURST = 5;

let ready: Promise<void> | null = null;
export function ensureChannel(db: D1) {
  ready ??= db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_channel (slug TEXT PRIMARY KEY, message_id INTEGER NOT NULL, posted_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`),
  ]).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

export const channelId = (env: Env) => (env.BLOG_CHANNEL ?? '').trim();
/** Публічне посилання на канал (для @username). */
export const channelUrl = (env: Env) => {
  const c = channelId(env);
  return c.startsWith('@') ? `https://t.me/${c.slice(1)}` : '';
};

async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.BLOG_BOT_TOKEN?.trim()}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({})) as { ok?: boolean; result?: T; description?: string };
  if (!out.ok) throw new Error(`telegram ${method}: ${out.description ?? res.status}`);
  return out.result as T;
}

export async function getMode(db: D1): Promise<ChannelMode> {
  const r = await db.prepare(`SELECT value FROM blog_settings WHERE key = 'channel_mode'`).first<{ value: string }>();
  return (r?.value as ChannelMode) || 'off';
}
export const setMode = (db: D1, mode: ChannelMode) =>
  db.prepare(`INSERT INTO blog_settings (key, value) VALUES ('channel_mode', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(mode).run();

export async function loadFeed(env: Env): Promise<FeedItem[]> {
  const res = await env.ASSETS.fetch(new Request('https://shenadji.com/blog/telegram.json'));
  if (!res.ok) throw new Error(`telegram.json: ${res.status}`);
  return res.json() as Promise<FeedItem[]>;
}

/** Статті, яких ще немає в каналі, найстаріші першими. */
export async function pending(env: Env, db: D1) {
  const feed = await loadFeed(env);
  const done = new Set((await db.prepare(`SELECT slug FROM blog_channel`).all<{ slug: string }>()).results.map((r) => r.slug));
  return { feed, todo: feed.filter((i) => !done.has(i.slug)), posted: done.size };
}

/** Одне повідомлення: велика обкладинка над текстом, назва, повний текст, посилання на сайт. */
export function render(i: FeedItem) {
  const tail = `\n\n<a href="${i.url}">Читати на сайті shenadji.com</a>`;
  const head = `<b>${i.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b>\n\n`;
  let body = i.text;
  // Ліміт Telegram 4096 знаків видимого тексту (теги не рахуються): довше обрізаємо по абзацу, решта на сайті.
  const visible = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt);/g, '_').length;
  if (visible(head + body + tail) > 4090) body = body.slice(0, 3700).replace(/\n\n[^]*$/, '') + '\n\n…';
  return head + body + tail;
}

export async function sendItem(env: Env, chat: string | number, i: FeedItem, silent: boolean) {
  const m = await tg<{ message_id: number }>(env, 'sendMessage', {
    chat_id: chat, text: render(i), parse_mode: 'HTML', disable_notification: silent,
    link_preview_options: { url: i.cover, prefer_large_media: true, show_above_text: true },
  });
  return m.message_id;
}

async function postToChannel(env: Env, db: D1, i: FeedItem, silent: boolean) {
  const id = await sendItem(env, channelId(env), i, silent);
  await db.prepare(`INSERT OR REPLACE INTO blog_channel (slug, message_id, posted_at) VALUES (?, ?, ?)`).bind(i.slug, id, new Date().toISOString()).run();
  return id;
}

/** Опублікувати n наступних статей зараз (кнопка в боті). */
export async function postNext(env: Env, db: D1, n: number, silent: boolean) {
  const { todo } = await pending(env, db);
  let done = 0;
  for (const i of todo.slice(0, n)) { await postToChannel(env, db, i, silent); done++; }
  return done;
}

/** Cron (щохвилини): заливка архіву або нові статті. */
export async function runChannel(env: Env) {
  if (!env.DB || !env.BLOG_BOT_TOKEN || !channelId(env)) return;
  await ensureChannel(env.DB);
  const mode = await getMode(env.DB);
  if (mode === 'off') return;
  const { todo } = await pending(env, env.DB);
  if (mode === 'burst') {
    for (const i of todo.slice(0, BURST)) { await postToChannel(env, env.DB, i, true); await new Promise((r) => setTimeout(r, 1500)); }
    if (todo.length <= BURST) await setMode(env.DB, 'auto');
    return;
  }
  // auto: нова стаття з бота з'являється тут після перезбірки сайту. Більше 3 за раз — дивно, тож обмежуємо.
  for (const i of todo.slice(0, 3)) await postToChannel(env, env.DB, i, false);
}

/** /api/tg/<slug>: перехід із сайту на пост у каналі. */
export async function handleTgLink(env: Env, url: URL): Promise<Response> {
  const base = channelUrl(env) || 'https://t.me/';
  const slug = decodeURIComponent(url.pathname.slice('/api/tg/'.length)).replace(/\/$/, '');
  let target = base;
  if (env.DB && slug && channelUrl(env)) {
    try {
      await ensureChannel(env.DB);
      const r = await env.DB.prepare(`SELECT message_id FROM blog_channel WHERE slug = ?`).bind(slug).first<{ message_id: number }>();
      if (r) target = `${base}/${r.message_id}`;
    } catch (e) { console.error('tg link', String(e)); }
  }
  return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'no-store' } });
}
