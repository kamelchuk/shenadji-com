// Telegram-канали Шени: статті блогу публікує бот блогу (BLOG_BOT_TOKEN), він має бути адміністратором обох каналів.
//   uk: BLOG_CHANNEL     (@mastershenachannel), статті з /blog/telegram.json
//   en: BLOG_CHANNEL_EN  (англійський канал), статті з /en/blog/telegram.json (готові англійські версії сайту)
// Стрічки збираються разом із сайтом (src/lib/tgfeed.ts). Що вже опубліковано: D1, таблиці blog_channel (uk) і
// blog_channel_en (en): slug → message_id, тож дублів немає.
// Режим (таблиця blog_settings, ключ channel_mode), керується командою /kanal у боті блогу, спільний для обох каналів:
//   off   нічого не публікуємо (типово);
//   burst заливка архіву: щохвилини до BURST статей без звуку, коли все залито — перехід в auto;
//   auto  нові статті з блогу йдуть у канали самі (зі звуком), щойно сайт перезбереться.
//         Якщо в каналі бракує більше ніж 3 статей (наприклад, щойно підключений англійський канал), це архів:
//         доливаємо по BURST без звуку.
// Пости, які Шена публікує в український канал сама, перекладає й дублює в англійський worker/mirror.ts.
// Посилання на сайті: /api/tg/<slug> (і /api/tg/en/<slug>) → пост у каналі (або сам канал, якщо статті там ще немає).
import type { Env, D1 } from './common';

export interface FeedItem { slug: string; title: string; date: string; url: string; cover: string; text: string }
export type ChannelMode = 'off' | 'burst' | 'auto';
export type ChannelLang = 'uk' | 'en';
const BURST = 5;

const CH = {
  uk: { table: 'blog_channel', feed: '/blog/telegram.json', more: 'Читати на сайті shenadji.com' },
  en: { table: 'blog_channel_en', feed: '/en/blog/telegram.json', more: 'Read on shenadji.com' },
} as const;

let ready: Promise<void> | null = null;
export function ensureChannel(db: D1) {
  ready ??= db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_channel (slug TEXT PRIMARY KEY, message_id INTEGER NOT NULL, posted_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_channel_en (slug TEXT PRIMARY KEY, message_id INTEGER NOT NULL, posted_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`),
  ]).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

export const channelId = (env: Env, lang: ChannelLang = 'uk') => ((lang === 'uk' ? env.BLOG_CHANNEL : env.BLOG_CHANNEL_EN) ?? '').trim();
/** Публічне посилання на канал (для @username). */
export const channelUrl = (env: Env, lang: ChannelLang = 'uk') => {
  const c = channelId(env, lang);
  return c.startsWith('@') ? `https://t.me/${c.slice(1)}` : '';
};
/** Канали, які налаштовано. */
export const channels = (env: Env): ChannelLang[] => (['uk', 'en'] as const).filter((l) => channelId(env, l));

export async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T> {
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

export async function loadFeed(env: Env, lang: ChannelLang = 'uk'): Promise<FeedItem[]> {
  const res = await env.ASSETS.fetch(new Request(`https://shenadji.com${CH[lang].feed}`));
  if (!res.ok) throw new Error(`${CH[lang].feed}: ${res.status}`);
  return res.json() as Promise<FeedItem[]>;
}

/** Статті, яких ще немає в каналі, найстаріші першими. */
export async function pending(env: Env, db: D1, lang: ChannelLang = 'uk') {
  const feed = await loadFeed(env, lang);
  const done = new Set((await db.prepare(`SELECT slug FROM ${CH[lang].table}`).all<{ slug: string }>()).results.map((r) => r.slug));
  return { feed, todo: feed.filter((i) => !done.has(i.slug)), posted: done.size };
}

/** Чи це повідомлення — наша стаття (щоб дзеркало не перекладало її вдруге). */
export async function isArticlePost(db: D1, messageId: number) {
  await ensureChannel(db);
  return !!(await db.prepare(`SELECT 1 FROM blog_channel WHERE message_id = ?`).bind(messageId).first());
}

/** Одне повідомлення: велика обкладинка над текстом, назва, повний текст, посилання на сайт. */
export function render(i: FeedItem, lang: ChannelLang = 'uk') {
  const tail = `\n\n<a href="${i.url}">${CH[lang].more}</a>`;
  const head = `<b>${i.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b>\n\n`;
  let body = i.text;
  // Ліміт Telegram 4096 знаків видимого тексту (теги не рахуються): довше обрізаємо по абзацу, решта на сайті.
  const visible = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt);/g, '_').length;
  if (visible(head + body + tail) > 4090) body = body.slice(0, 3700).replace(/\n\n[^]*$/, '') + '\n\n…';
  return head + body + tail;
}

export async function sendItem(env: Env, chat: string | number, i: FeedItem, silent: boolean, lang: ChannelLang = 'uk') {
  const m = await tg<{ message_id: number }>(env, 'sendMessage', {
    chat_id: chat, text: render(i, lang), parse_mode: 'HTML', disable_notification: silent,
    link_preview_options: { url: i.cover, prefer_large_media: true, show_above_text: true },
  });
  return m.message_id;
}

async function postToChannel(env: Env, db: D1, i: FeedItem, silent: boolean, lang: ChannelLang) {
  const id = await sendItem(env, channelId(env, lang), i, silent, lang);
  await db.prepare(`INSERT OR REPLACE INTO ${CH[lang].table} (slug, message_id, posted_at) VALUES (?, ?, ?)`).bind(i.slug, id, new Date().toISOString()).run();
  return id;
}

/** Опублікувати n наступних статей зараз (кнопка в боті). */
export async function postNext(env: Env, db: D1, n: number, silent: boolean, lang: ChannelLang = 'uk') {
  const { todo } = await pending(env, db, lang);
  let done = 0;
  for (const i of todo.slice(0, n)) { await postToChannel(env, db, i, silent, lang); done++; }
  return done;
}

/** Cron (щохвилини): заливка архіву або нові статті, для кожного налаштованого каналу. */
export async function runChannel(env: Env) {
  if (!env.DB || !env.BLOG_BOT_TOKEN || !channelId(env)) return;
  await ensureChannel(env.DB);
  const mode = await getMode(env.DB);
  if (mode === 'off') return;
  let backlog = false;
  for (const lang of channels(env)) {
    try {
      const { todo } = await pending(env, env.DB, lang);
      const archive = mode === 'burst' || todo.length > 3;
      if (archive) {
        for (const i of todo.slice(0, BURST)) { await postToChannel(env, env.DB, i, true, lang); await new Promise((r) => setTimeout(r, 1500)); }
        if (todo.length > BURST) backlog = true;
      } else for (const i of todo) await postToChannel(env, env.DB, i, false, lang);
    } catch (e) { console.error('channel', lang, String(e)); }
  }
  if (mode === 'burst' && !backlog) await setMode(env.DB, 'auto');
}

/** /api/tg/<slug> і /api/tg/en/<slug>: перехід із сайту на пост у каналі. */
export async function handleTgLink(env: Env, url: URL): Promise<Response> {
  let rest = decodeURIComponent(url.pathname.slice('/api/tg/'.length)).replace(/\/$/, '');
  const lang: ChannelLang = rest.startsWith('en/') && channelId(env, 'en') ? 'en' : 'uk';
  rest = rest.replace(/^en\//, '');
  const base = channelUrl(env, lang) || 'https://t.me/';
  let target = base;
  if (env.DB && rest && channelUrl(env, lang)) {
    try {
      await ensureChannel(env.DB);
      const r = await env.DB.prepare(`SELECT message_id FROM ${CH[lang].table} WHERE slug = ?`).bind(rest).first<{ message_id: number }>();
      if (r) target = `${base}/${r.message_id}`;
    } catch (e) { console.error('tg link', String(e)); }
  }
  return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'no-store' } });
}
