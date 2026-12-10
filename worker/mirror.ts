// Дзеркало українського каналу Шени в англійський: усе, що з'являється в BLOG_CHANNEL (і що Шена публікує сама),
// бот блогу перекладає англійською (Workers AI) і публікує в BLOG_CHANNEL_EN.
// Статті блогу сюди не потрапляють: для них в англійський канал іде готова англійська версія (worker/channel.ts).
//
// Текст: sendMessage з перекладом (форматування зберігаємо через HTML). Одне фото/відео/файл: copyMessage з
// перекладеним підписом. Альбом: Telegram надсилає кожне фото окремо, тож збираємо їх у D1 (mirror_queue) і
// cron за ~20 с надсилає альбом цілком (sendMediaGroup). Решту (опитування, стікери тощо) копіюємо як є.
// Бот має бути адміністратором обох каналів; webhook має отримувати channel_post (див. /api/blogbot/setup).
import type { Env, D1 } from './common';
import { ask } from './blogbot';
import { channelId, isArticlePost, tg } from './channel';

interface Entity { type: string; offset: number; length: number; url?: string; language?: string }
export interface ChannelMsg {
  message_id: number; chat: { id: number; username?: string }; media_group_id?: string;
  text?: string; entities?: Entity[]; caption?: string; caption_entities?: Entity[];
  photo?: { file_id: string }[]; video?: { file_id: string }; document?: { file_id: string }; audio?: { file_id: string }; animation?: { file_id: string };
}

const escH = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TAG: Record<string, [string, string]> = {
  bold: ['<b>', '</b>'], italic: ['<i>', '</i>'], underline: ['<u>', '</u>'], strikethrough: ['<s>', '</s>'],
  spoiler: ['<tg-spoiler>', '</tg-spoiler>'], code: ['<code>', '</code>'], pre: ['<pre>', '</pre>'],
  blockquote: ['<blockquote>', '</blockquote>'], expandable_blockquote: ['<blockquote expandable>', '</blockquote>'],
};
/** Текст з entities Telegram → HTML (зсуви в UTF-16, як і рядки JS). */
export function toHtml(text = '', entities: Entity[] = []) {
  const open = new Map<number, string[]>(); const close = new Map<number, string[]>();
  for (const e of entities) {
    const t = e.type === 'text_link' ? [`<a href="${escH(e.url ?? '')}">`, '</a>'] : TAG[e.type];
    if (!t) continue;
    (open.get(e.offset) ?? open.set(e.offset, []).get(e.offset)!).push(t[0]);
    (close.get(e.offset + e.length) ?? close.set(e.offset + e.length, []).get(e.offset + e.length)!).unshift(t[1]);
  }
  let out = '';
  for (let i = 0; i <= text.length; i++) {
    out += (close.get(i) ?? []).join('') + (open.get(i) ?? []).join('');
    if (i < text.length) out += escH(text[i]);
  }
  return out;
}

const PROMPT = `Translate this Telegram channel post by Master Shena (Shena Dji), a spiritual mentor, from Ukrainian (or Russian) into natural, warm English.
Keep her voice and meaning; add nothing and cut nothing. Keep every HTML tag (<b>, <i>, <u>, <s>, <a href="...">, <code>, <pre>, <blockquote>, <tg-spoiler>) exactly where it belongs, keep emoji, hashtags translated, line breaks and links as they are.
Return only the translated post, no comments.`;

async function translate(env: Env, html: string) {
  if (!html.trim()) return '';
  return (await ask(env, PROMPT, html)).replace(/^```(?:html)?\s*|\s*```$/g, '').trim();
}
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const fit = (html: string, n: number) => (plain(html).length <= n ? { text: html, html: true } : { text: plain(html).slice(0, n - 1) + '…', html: false });

function media(m: ChannelMsg): { type: string; media: string } | null {
  if (m.photo?.length) return { type: 'photo', media: m.photo[m.photo.length - 1].file_id };
  if (m.video) return { type: 'video', media: m.video.file_id };
  if (m.document) return { type: 'document', media: m.document.file_id };
  if (m.audio) return { type: 'audio', media: m.audio.file_id };
  return null;
}

let ready: Promise<void> | null = null;
function ensure(db: D1) {
  ready ??= db.prepare(`CREATE TABLE IF NOT EXISTS mirror_queue (group_id TEXT NOT NULL, message_id INTEGER NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (group_id, message_id))`)
    .run().then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

async function mirrorOne(env: Env, m: ChannelMsg) {
  const en = channelId(env, 'en');
  if (m.text !== undefined) {
    const t = await translate(env, toHtml(m.text, m.entities));
    const f = fit(t, 4096);
    try { await tg(env, 'sendMessage', { chat_id: en, text: f.text, ...(f.html ? { parse_mode: 'HTML' } : {}) }); }
    catch { await tg(env, 'sendMessage', { chat_id: en, text: plain(t).slice(0, 4096) }); }
    return;
  }
  const cap = m.caption ? await translate(env, toHtml(m.caption, m.caption_entities)) : '';
  const f = fit(cap, 1024);
  const base = { chat_id: en, from_chat_id: m.chat.id, message_id: m.message_id };
  if (!cap) return tg(env, 'copyMessage', base);
  try { await tg(env, 'copyMessage', { ...base, caption: f.text, ...(f.html ? { parse_mode: 'HTML' } : {}) }); }
  catch { await tg(env, 'copyMessage', { ...base, caption: plain(cap).slice(0, 1024) }); }
}

/** Webhook: новий пост в українському каналі. */
export async function onChannelPost(env: Env, db: D1, m: ChannelMsg) {
  const uk = channelId(env, 'uk').replace(/^@/, '').toLowerCase();
  if (!channelId(env, 'en') || (m.chat.username ?? '').toLowerCase() !== uk) return;
  // Наші статті блогу: в англійський канал іде готова англійська версія, не переклад.
  if (await isArticlePost(db, m.message_id) || /shenadji\.com\/blog\//.test(JSON.stringify(m.entities ?? []))) return;
  if (m.media_group_id) {
    await ensure(db);
    await db.prepare(`INSERT OR IGNORE INTO mirror_queue (group_id, message_id, data, at) VALUES (?, ?, ?, ?)`)
      .bind(m.media_group_id, m.message_id, JSON.stringify(m), Date.now()).run();
    return;
  }
  await mirrorOne(env, m);
}

/** Cron: альбоми, у яких 20 с не з'являлося нових фото, надсилаємо цілком. */
export async function flushAlbums(env: Env) {
  if (!env.DB || !env.BLOG_BOT_TOKEN || !channelId(env, 'en')) return;
  await ensure(env.DB);
  const groups = (await env.DB.prepare(`SELECT group_id FROM mirror_queue GROUP BY group_id HAVING MAX(at) < ?`).bind(Date.now() - 20_000).all<{ group_id: string }>()).results;
  for (const { group_id } of groups) {
    const rows = (await env.DB.prepare(`SELECT data FROM mirror_queue WHERE group_id = ? ORDER BY message_id`).bind(group_id).all<{ data: string }>()).results;
    await env.DB.prepare(`DELETE FROM mirror_queue WHERE group_id = ?`).bind(group_id).run();
    const msgs = rows.map((r) => JSON.parse(r.data) as ChannelMsg);
    try {
      const capMsg = msgs.find((x) => x.caption);
      const cap = capMsg ? await translate(env, toHtml(capMsg.caption, capMsg.caption_entities)) : '';
      const f = fit(cap, 1024);
      const items = msgs.map(media).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 10)
        .map((x, i) => (i === 0 && cap ? { ...x, caption: f.text, ...(f.html ? { parse_mode: 'HTML' } : {}) } : x));
      if (items.length) await tg(env, 'sendMediaGroup', { chat_id: channelId(env, 'en'), media: items });
    } catch (e) { console.error('mirror album', String(e)); }
  }
}
