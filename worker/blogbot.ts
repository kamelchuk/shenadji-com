// Telegram-бот для блогу: Шена чи Юрій надсилають посилання на пост Instagram або текст і фото,
// бот готує назву, анонс і текст українською, показує попередній перегляд і після «Опублікувати»
// комітить пост у репозиторій (src/content/blog/<slug>.md + src/assets/blog/<slug>/NN.jpg).
// Cloudflare перезбирає сайт з main сам, пост з'являється на shenadji.com/blog за 1–3 хвилини.
//
// Маршрути:
//   GET  /api/blogbot/setup   один раз після додавання секретів: реєструє webhook і меню команд бота
//   POST /api/blogbot/hook    webhook Telegram (перевіряється секретний заголовок)
//
// Секрети (Workers → shenadji-com → Settings → Variables and Secrets, тип Secret):
//   BLOG_BOT_TOKEN   токен бота від @BotFather
//   BLOG_BOT_USERS   Telegram user id через кому, кому можна писати боту (свій id бот показує у відповідь на /start)
//   GITHUB_TOKEN     fine-grained token GitHub з доступом Contents: Read and write лише до kamelchuk/shenadji-com
// Змінні (за бажанням): BLOG_REPO (типово kamelchuk/shenadji-com), BLOG_BRANCH (типово main).
//
// Дані чернеток: D1 (binding DB), таблиці blog_drafts і blog_updates (захист від повторної доставки).
// Тексти готує Workers AI (binding AI), ключ не потрібен.
import { Buffer } from 'node:buffer';
import { json, esc, type Env, type D1 } from './common';
import { channelId, channelUrl, channels, ensureChannel, getMode, pending, postNext, sendItem, setMode } from './channel';
import { onChannelPost, type ChannelMsg } from './mirror';

const SITE = 'https://shenadji.com';
const AI_MODELS = ['@cf/openai/gpt-oss-120b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];

interface Photo { file_id?: string; url?: string }
interface Draft {
  text: string;            // оригінальний текст (як надіслали чи з Instagram)
  photos: Photo[];
  instagram?: string;
  date?: string;           // ISO
  title?: string;
  excerpt?: string;
  body?: string;           // markdown українською
  slug?: string;
  group?: string;          // останній media_group_id, щоб не відповідати на кожне фото альбому
  noEnglish?: boolean;     // англійську версію не вдалося зробити
}
interface Row { id: number; status: 'collecting' | 'preview'; awaiting: string; data: string }

// ---------- Telegram ----------
async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.BLOG_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({})) as { ok?: boolean; result?: T; description?: string };
  if (!out.ok) throw new Error(`telegram ${method}: ${out.description ?? res.status}`);
  return out.result as T;
}
const say = (env: Env, chat: number, html: string, buttons?: [string, string][][]) =>
  tg(env, 'sendMessage', {
    chat_id: chat, text: html.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons.map((r) => r.map(([text, data]) => ({ text, callback_data: data }))) } } : {}),
  });

async function webhookSecret(env: Env) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`blogbot:${env.BLOG_BOT_TOKEN}`));
  return Buffer.from(d).toString('hex').slice(0, 48);
}

// ---------- База ----------
let ready: Promise<void> | null = null;
function ensure(db: D1) {
  ready ??= db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
      status TEXT NOT NULL, awaiting TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS blog_drafts_chat ON blog_drafts(chat_id, status)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_updates (update_id INTEGER PRIMARY KEY, at TEXT NOT NULL)`),
  ]).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}
const now = () => new Date().toISOString();
const active = (db: D1, chat: number) =>
  db.prepare(`SELECT id, status, awaiting, data FROM blog_drafts WHERE chat_id = ? AND status IN ('collecting','preview') ORDER BY id DESC LIMIT 1`).bind(chat).first<Row>();
const save = (db: D1, id: number, status: string, awaiting: string, d: Draft) =>
  db.prepare(`UPDATE blog_drafts SET status = ?, awaiting = ?, data = ?, updated_at = ? WHERE id = ?`).bind(status, awaiting, JSON.stringify(d), now(), id).run();
async function create(db: D1, chat: number, user: number, d: Draft) {
  await db.prepare(`UPDATE blog_drafts SET status = 'cancelled', updated_at = ? WHERE chat_id = ? AND status IN ('collecting','preview')`).bind(now(), chat).run();
  const r = await db.prepare(`INSERT INTO blog_drafts (chat_id, user_id, status, awaiting, data, created_at, updated_at) VALUES (?, ?, 'collecting', '', ?, ?, ?)`)
    .bind(chat, user, JSON.stringify(d), now(), now()).run();
  return r.meta.last_row_id;
}

// ---------- Instagram ----------
const IG_RE = /https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)\S*/i;
const IG_ANY = /https?:\/\/(?:www\.)?instagram\.com\/\S*/gi;

const decode = (s: string) => s
  .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Пробуємо взяти текст і фото зі сторінки вбудовування Instagram. Instagram часто не віддає її серверам: тоді null. */
async function fetchInstagram(code: string): Promise<{ text: string; photos: string[]; date?: string } | null> {
  try {
    const res = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, {
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'accept-language': 'uk,en;q=0.8' },
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const html = await res.text();
    let text = '';
    const cap = html.match(/<div class="Caption">([\s\S]*?)<div class="CaptionComments">/);
    if (cap) text = decode(cap[1].replace(/<a class="CaptionUsername"[\s\S]*?<\/a>/, '')).trim();
    // Повний розмір і всі фото каруселі є в JSON сторінки (display_url), інакше беремо картинку вбудовування.
    const urls = new Set<string>();
    for (const m of html.matchAll(/\\?"display_url\\?":\\?"(https:[^"\\]*(?:\\\\?\/[^"\\]*)*)/g)) urls.add(m[1].replace(/\\+\//g, '/').replace(/\\u0026/g, '&'));
    if (!urls.size) for (const m of html.matchAll(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/g)) urls.add(decode(m[1]));
    const ts = html.match(/\\?"taken_at_timestamp\\?":(\d{9,})/);
    if (!text && !urls.size) return null;
    return { text, photos: [...urls].slice(0, 10), date: ts ? new Date(+ts[1] * 1000).toISOString() : undefined };
  } catch { return null; }
}

// ---------- Тексти ----------
const stripTags = (s: string) => s.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const isUkrainian = (s: string) => /[іїєґ]/i.test(s) && (s.match(/[іїєґ]/gi)?.length ?? 0) >= (s.match(/[ыэъё]/gi)?.length ?? 0) * 3;

function aiText(out: unknown): string {
  const o = out as Record<string, any>;
  if (typeof o?.response === 'string') return o.response;
  if (o?.response && typeof o.response === 'object') return JSON.stringify(o.response);
  if (Array.isArray(o?.choices)) return o.choices[0]?.message?.content ?? o.choices[0]?.text ?? '';
  if (Array.isArray(o?.output)) {
    return o.output.filter((x: any) => x.type === 'message').flatMap((x: any) => x.content ?? []).map((c: any) => c.text ?? '').join('');
  }
  return typeof out === 'string' ? out : '';
}

/** Питає моделі по черзі, доки відповідь не пройде перевірку ok (типово: не порожня). */
export async function ask(env: Env, system: string, user: string, ok: (t: string) => boolean = Boolean): Promise<string> {
  if (!env.AI) throw new Error('Workers AI (binding AI) не підключено');
  let last: unknown;
  for (const model of AI_MODELS) {
    try {
      // gpt-oss на Workers AI приймає формат Responses API (instructions + input), інші моделі — messages.
      const out = await env.AI.run(model, model.includes('gpt-oss')
        ? { instructions: system, input: user, reasoning: { effort: 'low' } }
        : { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 4096, temperature: 0.4 });
      const t = aiText(out).trim();
      if (ok(t)) return t;
      last = `${model}: невідповідна відповідь`;
      console.error('ai', model, 'bad output', JSON.stringify(out).slice(0, 500));
    } catch (e) { last = e; console.error('ai', model, String(e)); }
  }
  throw new Error(`AI: ${String(last ?? 'порожня відповідь')}`);
}

const parseJson = (s: string) => {
  const m = s.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) as Record<string, string> : null; } catch { return null; }
};
const hasTitle = (t: string) => typeof parseJson(t)?.title === 'string' && !!parseJson(t)!.title.trim();
/** Запасний варіант, якщо AI не впорався: перше речення як назва, початок тексту як анонс (Шена може виправити кнопками). */
function fallbackMeta(body: string) {
  const flat = body.replace(/\s+/g, ' ').trim();
  const first = flat.split(/(?<=[.!?…])\s/)[0] ?? flat;
  return { title: clip(first.replace(/[.!?…]+$/, ''), 41), excerpt: clip(flat, 160) };
}

const META_PROMPT = `Ти редактор блогу Шени Джи (Master Shena), духовної наставниці. Тобі дають текст посту з Instagram.
Поверни ЛИШЕ JSON без пояснень: {"title": "...", "excerpt": "..."}.
title: назва статті українською, до 40 знаків, без лапок і емодзі, тепла й змістовна, не клікбейт.
excerpt: анонс українською, 120–160 знаків, одне-два речення, що передають суть і запрошують читати. Без хештегів і емодзі.
Пиши живою українською, без кальок з російської.`;

const TRANSLATE_PROMPT = `Переклади текст посту українською мовою. Зберігай голос авторки, особисту інтонацію, звертання й зміст, нічого не додавай і не скорочуй.
Абзаци розділяй порожнім рядком. Прибери хештеги. Емодзі можна лишити. Живою українською, без кальок і суржику.
Поверни лише перекладений текст, без пояснень.`;

async function prepare(env: Env, d: Draft, regen = false) {
  const src = stripTags(d.text);
  if (!d.body) d.body = isUkrainian(src) ? src : stripTags(await ask(env, TRANSLATE_PROMPT, src));
  let meta: Record<string, string> | null = null;
  try { meta = parseJson(await ask(env, META_PROMPT + (regen ? '\nЗапропонуй інший варіант, ніж очевидний.' : ''), d.body.slice(0, 6000), hasTitle)); }
  catch (e) { console.error('meta', String(e)); }
  meta ??= fallbackMeta(d.body);
  d.title = clip(meta.title.replace(/^["«]|["»]$/g, ''), 60);
  d.excerpt = clip(meta.excerpt ?? '', 220);
}
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s).trim();

// Транслітерація за постановою КМУ № 55 (2010).
const TR: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', '’': '', "'": '', ы: 'y', э: 'e', ё: 'io', ъ: '' };
const START: Record<string, string> = { є: 'ye', ї: 'yi', й: 'y', ю: 'yu', я: 'ya' };
export function slugify(s: string) {
  const out = s.toLowerCase().replace(/зг/g, 'zgh').split(/(\s+|-)/).map((w) =>
    [...w].map((c, i) => (i === 0 && START[c]) || (c in TR ? TR[c] : c)).join('')).join('');
  let slug = out.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length > 60) slug = slug.slice(0, 61).replace(/-[^-]*$/, '');
  return slug || 'post';
}

function toMarkdown(text: string) {
  // В Instagram абзац — це новий рядок, тож кожен рядок стає абзацом. Символи розмітки на початку рядка екрануємо.
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^([#>*+-]|\d+\.)(?=\s)/, '\\$1')).join('\n\n');
}

const isoDate = (iso?: string) => (iso ? new Date(iso) : new Date()).toISOString();

// ---------- Попередній перегляд ----------
async function showPreview(env: Env, chat: number, d: Draft) {
  const head = `<b>${esc(d.title ?? '')}</b>\n\n${esc(d.excerpt ?? '')}\n\n<i>Фото: ${d.photos.length} · адреса: /blog/${esc(d.slug ?? '')}/</i>`;
  const cover = d.photos[0];
  if (cover) {
    try { await tg(env, 'sendPhoto', { chat_id: chat, photo: cover.file_id ?? cover.url, caption: head.slice(0, 1000), parse_mode: 'HTML' }); }
    catch { await say(env, chat, head); }
  } else await say(env, chat, head);
  const body = d.body ?? '';
  await say(env, chat, `${esc(body.length > 3300 ? body.slice(0, 3300) + '…' : body)}\n\n<i>${body.length} знаків</i>`, [
    [['✅ Опублікувати', 'pub']],
    [['✏️ Назва', 'title'], ['✏️ Анонс', 'excerpt'], ['✏️ Текст', 'body']],
    [['🔁 Інший варіант назви', 'regen'], ['❌ Скасувати', 'cancel']],
  ]);
}

// ---------- GitHub ----------
async function gh<T = any>(env: Env, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> {
  const repo = env.BLOG_REPO || 'kamelchuk/shenadji-com';
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'shenadji-blogbot', 'x-github-api-version': '2022-11-28', ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({})) as T;
  if (res.status >= 400 && res.status !== 404) throw new Error(`GitHub ${path}: ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return { status: res.status, data };
}

async function downloadPhoto(env: Env, p: Photo): Promise<ArrayBuffer> {
  let url = p.url;
  if (p.file_id) {
    const f = await tg<{ file_path: string }>(env, 'getFile', { file_id: p.file_id });
    url = `https://api.telegram.org/file/bot${env.BLOG_BOT_TOKEN}/${f.file_path}`;
  }
  const res = await fetch(url!, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`фото: ${res.status}`);
  return res.arrayBuffer();
}

const ext = (buf: ArrayBuffer) => {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0x89 && b[1] === 0x50) return 'png';
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  return 'jpg';
};

const EN_BODY_PROMPT = `Translate this blog post by Master Shena (Shena Dji), a spiritual mentor, from Ukrainian into natural, warm English.
Keep her voice, personal tone and meaning; add nothing and cut nothing. Separate paragraphs with a blank line. Return only the translation.`;
const EN_META_PROMPT = `You edit the English blog of Master Shena (Shena Dji), a spiritual mentor. Given a post, return ONLY JSON: {"title": "...", "excerpt": "..."}.
title: up to 40 characters, no quotes or emoji, warm and meaningful, not clickbait. excerpt: 120–160 characters, one or two sentences inviting to read.`;

async function toEnglish(env: Env, d: Draft) {
  const body = stripTags(await ask(env, EN_BODY_PROMPT, d.body ?? ''));
  const meta = parseJson(await ask(env, EN_META_PROMPT, `Ukrainian title: ${d.title}\n\n${body.slice(0, 6000)}`, hasTitle));
  if (!body || !meta?.title) throw new Error('AI не повернув англійську версію');
  return { title: clip(meta.title.replace(/^"|"$/g, ''), 60), excerpt: clip(meta.excerpt ?? '', 220), body };
}

async function publish(env: Env, d: Draft): Promise<string> {
  const branch = env.BLOG_BRANCH || 'main';
  // Вільна адреса: якщо така вже є, додаємо -2, -3…
  let slug = d.slug || slugify(d.title ?? 'post');
  for (let i = 2; (await gh(env, `/contents/src/content/blog/${slug}.md?ref=${branch}`)).status !== 404; i++) slug = `${(d.slug || slugify(d.title ?? 'post'))}-${i}`;
  d.slug = slug;

  const files: { path: string; content: string; encoding: 'base64' | 'utf-8' }[] = [];
  const names: string[] = [];
  for (const [i, p] of d.photos.entries()) {
    const buf = await downloadPhoto(env, p);
    const name = `${String(i + 1).padStart(2, '0')}.${ext(buf)}`;
    names.push(name);
    files.push({ path: `src/assets/blog/${slug}/${name}`, content: Buffer.from(buf).toString('base64'), encoding: 'base64' });
  }
  const q = (s: string) => JSON.stringify(s);
  const fm = (title: string, excerpt: string, lang: 'uk' | 'en') => [
    '---',
    `title: ${q(title)}`,
    `excerpt: ${q(excerpt)}`,
    `date: ${q(isoDate(d.date))}`,
    ...(names.length ? [`cover: ${q(`../../assets/blog/${slug}/${names[0]}`)}`, 'images:', ...names.map((n) => `  - ${q(`../../assets/blog/${slug}/${n}`)}`)] : []),
    ...(d.instagram ? [`instagram: ${q(d.instagram)}`] : []),
    `lang: "${lang}"`,
    '---',
    '',
  ].join('\n');
  files.push({ path: `src/content/blog/${slug}.md`, content: fm(d.title ?? '', d.excerpt ?? '', 'uk') + toMarkdown(d.body ?? '') + '\n', encoding: 'utf-8' });
  // Англійська версія для /en/blog (той самий slug, файл <slug>.en.md). Якщо переклад не вдався, публікуємо лише українською.
  try {
    const en = await toEnglish(env, d);
    files.push({ path: `src/content/blog/${slug}.en.md`, content: fm(en.title, en.excerpt, 'en') + toMarkdown(en.body) + '\n', encoding: 'utf-8' });
  } catch (e) { console.error('blogbot en', String(e)); d.noEnglish = true; }

  // Один коміт з усіма файлами через Git Data API.
  const ref = await gh(env, `/git/ref/heads/${branch}`);
  const parent = ref.data.object.sha as string;
  const base = (await gh(env, `/git/commits/${parent}`)).data.tree.sha as string;
  const tree = [];
  for (const f of files) {
    const blob = await gh(env, '/git/blobs', { method: 'POST', body: { content: f.content, encoding: f.encoding } });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.data.sha });
  }
  const t = await gh(env, '/git/trees', { method: 'POST', body: { base_tree: base, tree } });
  const c = await gh(env, '/git/commits', { method: 'POST', body: { message: `Блог: ${d.title} (через Telegram-бот)`, tree: t.data.sha, parents: [parent] } });
  const upd = await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: c.data.sha } });
  if (upd.status >= 300) throw new Error(`GitHub: не вдалося оновити ${branch}`);
  return `${SITE}/blog/${slug}/`;
}

// ---------- Telegram-канал (worker/channel.ts) ----------
const MODE_TEXT = { off: 'вимкнено', burst: 'іде заливка архіву (тихо, по 5 статей щохвилини)', auto: 'нові статті блогу йдуть у канал самі' };
async function enLine(env: Env, db: D1) {
  if (!channels(env).includes('en')) return '';
  const en = await pending(env, db, 'en');
  return `\n\n<b>Англійський канал ${esc(channelId(env, 'en'))}</b>\nУ каналі: ${en.posted} · ще не опубліковано: ${en.todo.length} з ${en.feed.length}\nВласні пости Шени з українського каналу перекладаються туди автоматично.`;
}
async function channelPanel(env: Env, db: D1, chat: number) {
  if (!channelId(env)) return say(env, chat, 'Канал не налаштовано: додайте змінну BLOG_CHANNEL (@username каналу) у Cloudflare.');
  await ensureChannel(db);
  const [{ feed, todo, posted }, mode] = await Promise.all([pending(env, db), getMode(db)]);
  return say(env, chat, `<b>Канал ${esc(channelId(env))}</b>\nУ каналі: ${posted} · ще не опубліковано: ${todo.length} з ${feed.length}\nРежим: ${MODE_TEXT[mode]}`
    + (todo[0] ? `\nНаступна: «${esc(todo[0].title)}»` : '') + await enLine(env, db), [
    [['👁 Показати наступну мені', 'ch:test']],
    [['📤 Опублікувати 1 зараз', 'ch:one']],
    [[`📚 Залити всі ${todo.length} тихо`, 'ch:burst']],
    [['🔁 Лише нові статті', 'ch:auto'], ['⏸ Вимкнути', 'ch:off']],
  ]);
}
async function onChannelButton(env: Env, db: D1, chat: number, data: string) {
  await ensureChannel(db);
  switch (data) {
    case 'ch:test': {
      const { todo } = await pending(env, db);
      if (!todo[0]) return say(env, chat, 'Усі статті вже в каналі.');
      await sendItem(env, chat, todo[0], true);
      return say(env, chat, 'Ось так стаття виглядатиме в каналі.', [[['📤 Опублікувати її', 'ch:one']], [['Назад', 'ch:panel']]]);
    }
    case 'ch:one': {
      const n = await postNext(env, db, 1, false);
      await say(env, chat, n ? `Опубліковано: ${channelUrl(env)}` : 'Усі статті вже в каналі.');
      break;
    }
    case 'ch:burst': {
      // Перші 5 одразу (і помилка, якщо є, видно тут), решту доллє cron щохвилини.
      await setMode(db, 'burst');
      const n = await postNext(env, db, 5, true);
      await say(env, chat, `Опубліковано ${n} статей. Далі по 5 щохвилини без звуку, потім нові статті йтимуть у канал самі.`);
      break;
    }
    case 'ch:auto': await setMode(db, 'auto'); break;
    case 'ch:off': await setMode(db, 'off'); break;
  }
  return channelPanel(env, db, chat);
}

// ---------- Обробка повідомлень ----------
const HELP = `Надішліть мені пост для блогу:
• посилання на пост в Instagram, або
• текст поста і фото (можна альбомом, можна переслати).

Я підготую назву, анонс і текст українською, покажу, як буде, і після «Опублікувати» пост з'явиться на shenadji.com/blog за 2–3 хвилини.

/new почати новий пост · /cancel скасувати · /kanal статті в Telegram-каналі`;

type Msg = { message_id: number; chat: { id: number }; from?: { id: number; first_name?: string }; text?: string; caption?: string; media_group_id?: string;
  photo?: { file_id: string; width: number }[]; document?: { file_id: string; mime_type?: string }; forward_origin?: unknown };

async function onMessage(env: Env, db: D1, m: Msg) {
  const chat = m.chat.id;
  const text = (m.text ?? m.caption ?? '').trim();
  if (/^\/(start|help)/.test(text)) return say(env, chat, HELP);
  if (/^\/(kanal|channel)/.test(text)) return channelPanel(env, db, chat);
  if (/^\/(cancel|new)/.test(text)) {
    await db.prepare(`UPDATE blog_drafts SET status = 'cancelled', updated_at = ? WHERE chat_id = ? AND status IN ('collecting','preview')`).bind(now(), chat).run();
    return say(env, chat, /^\/new/.test(text) ? 'Добре, надсилайте новий пост.' : 'Скасовано.');
  }

  let row = await active(db, chat);
  // Очікуємо правку назви, анонсу чи тексту.
  if (row?.awaiting && text && !m.photo) {
    const d = JSON.parse(row.data) as Draft;
    if (row.awaiting === 'title') { d.title = clip(text, 60); d.slug = slugify(d.title); }
    if (row.awaiting === 'excerpt') d.excerpt = clip(text, 220);
    if (row.awaiting === 'body') d.body = stripTags(text);
    await save(db, row.id, 'preview', '', d);
    return showPreview(env, chat, d);
  }

  // Посилання на Instagram: новий пост.
  const ig = text.match(IG_RE);
  if (ig && text.replace(IG_ANY, '').trim().length < 20 && !m.photo) {
    await tg(env, 'sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
    const got = await fetchInstagram(ig[1]);
    const d: Draft = { text: got?.text ?? '', photos: (got?.photos ?? []).map((url) => ({ url })), instagram: `https://www.instagram.com/p/${ig[1]}/`, date: got?.date };
    const id = await create(db, chat, m.from?.id ?? 0, d);
    if (!got?.text) {
      return say(env, chat, `Instagram не віддав цей пост${got?.photos.length ? ' (є лише фото)' : ''}. Перешліть, будь ласка, текст поста${got?.photos.length ? '' : ' і фото'} сюди, посилання я запам'ятав.`, [[['Скасувати', 'cancel']]]);
    }
    return prepareAndShow(env, db, chat, id, d);
  }

  // Текст і фото: додаємо до чернетки (або починаємо нову).
  const photo = m.photo?.length ? { file_id: m.photo[m.photo.length - 1].file_id }
    : m.document?.mime_type?.startsWith('image/') ? { file_id: m.document.file_id } : null;
  if (!text && !photo) return say(env, chat, 'Надішліть текст, фото або посилання на пост в Instagram.');

  let d: Draft;
  let id: number;
  if (row) { d = JSON.parse(row.data) as Draft; id = row.id; }
  else { d = { text: '', photos: [] }; id = await create(db, chat, m.from?.id ?? 0, d); }
  if (photo && d.photos.length < 10) d.photos.push(photo);
  if (text) {
    const link = text.match(IG_RE);
    if (link && !d.instagram) d.instagram = `https://www.instagram.com/p/${link[1]}/`;
    const clean = text.replace(IG_ANY, '').trim();
    if (clean) d.text = d.text ? `${d.text}\n\n${clean}` : clean;
  }
  d.body = undefined;
  const sameAlbum = !text && m.media_group_id && d.group === m.media_group_id;
  if (m.media_group_id) d.group = m.media_group_id;
  await save(db, id, 'collecting', '', d);
  if (sameAlbum) return;
  return say(env, chat, `Отримав: фото ${d.photos.length}, текст ${d.text.length} знаків.${d.text ? '' : '\nДодайте ще текст поста.'} Можна надіслати ще або готувати.`,
    [[['✨ Підготувати пост', 'prep']], [['Скасувати', 'cancel']]]);
}

async function prepareAndShow(env: Env, db: D1, chat: number, id: number, d: Draft, regen = false) {
  if (!d.text.trim()) return say(env, chat, 'Бракує тексту поста. Надішліть його повідомленням.');
  await tg(env, 'sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
  try { await prepare(env, d, regen); }
  catch (e) { console.error('prepare', String(e)); return say(env, chat, `Не вдалося підготувати текст: ${esc(String(e)).slice(0, 300)}. Спробуйте ще раз.`, [[['✨ Ще раз', 'prep']]]); }
  d.slug = slugify(d.title ?? '');
  await save(db, id, 'preview', '', d);
  return showPreview(env, chat, d);
}

async function onCallback(env: Env, db: D1, q: { id: string; data?: string; message?: { chat: { id: number }; message_id: number } }) {
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  const chat = q.message?.chat.id;
  if (!chat) return;
  if (q.data?.startsWith('ch:')) return onChannelButton(env, db, chat, q.data);
  const row = await active(db, chat);
  if (!row) return say(env, chat, 'Цей пост уже опубліковано або скасовано. Надішліть новий.');
  const d = JSON.parse(row.data) as Draft;
  switch (q.data) {
    case 'prep': return prepareAndShow(env, db, chat, row.id, d);
    case 'regen': return prepareAndShow(env, db, chat, row.id, d, true);
    case 'cancel':
      await save(db, row.id, 'cancelled', '', d);
      return say(env, chat, 'Скасовано. Надішліть новий пост, коли буде готовий.');
    case 'title': case 'excerpt': case 'body':
      await save(db, row.id, 'preview', q.data, d);
      return say(env, chat, q.data === 'title' ? 'Надішліть нову назву (до 40 знаків).' : q.data === 'excerpt' ? 'Надішліть новий анонс (120–160 знаків).' : 'Надішліть повний текст статті одним повідомленням.');
    case 'pub': {
      if (row.status !== 'preview') return say(env, chat, 'Спершу підготуйте пост.', [[['✨ Підготувати пост', 'prep']]]);
      if (!env.GITHUB_TOKEN) return say(env, chat, 'Не налаштовано GITHUB_TOKEN у Cloudflare, публікація поки неможлива.');
      // На сайті в кожного посту є обкладинка (cover обов'язковий у src/content.config.ts): без фото збірка впала б.
      if (!d.photos.length) return say(env, chat, 'Для посту потрібне хоча б одне фото (воно стане обкладинкою). Надішліть фото, а потім натисніть «Підготувати пост».');
      await say(env, chat, 'Публікую…');
      try {
        const url = await publish(env, d);
        await db.prepare(`UPDATE blog_drafts SET status = 'published', awaiting = '', data = ?, updated_at = ? WHERE id = ?`).bind(JSON.stringify(d), now(), row.id).run();
        return say(env, chat, `✅ Готово! Сайт оновиться за 2–3 хвилини:\n${url}${d.noEnglish ? '\n\nАнглійську версію зробити не вдалося, пост буде лише українською.' : `\nАнглійською: ${url.replace('/blog/', '/en/blog/')}`}`);
      } catch (e) {
        console.error('publish', String(e));
        return say(env, chat, `Не вдалося опублікувати: ${esc(String(e)).slice(0, 300)}`, [[['✅ Спробувати ще раз', 'pub']]]);
      }
    }
  }
}

export async function handleBlogBot(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.BLOG_BOT_TOKEN) return json({ ok: false, error: 'BLOG_BOT_TOKEN не задано' }, 503);

  // Зайві пробіли чи перенос рядка, вставлені разом із секретом у дашборді, ламають запити до Telegram і GitHub.
  env = { ...env, BLOG_BOT_TOKEN: env.BLOG_BOT_TOKEN.trim(), GITHUB_TOKEN: env.GITHUB_TOKEN?.trim(), BLOG_BOT_USERS: (env.BLOG_BOT_USERS?.match(/\d{5,}/g) ?? []).join(',') };
  // Зі списку беремо лише числа: «Ваш id: 123», пробіли, крапки з комою тощо не заважають.

  // Налаштування бота (webhook, меню) — лише з адмінки, кнопка «Бот блогу» (worker/admin.ts → blogBotSetup).
  // Відкрите посилання дозволяло будь-кому перереєструвати webhook і скинути чергу повідомлень бота.
  if (url.pathname === '/api/blogbot/setup') return json({ ok: false, error: 'Відкрийте shenadji.com/admin і натисніть «Бот блогу»' }, 403);

  if (url.pathname !== '/api/blogbot/hook' || req.method !== 'POST') return json({ ok: false, error: 'not found' }, 404);
  if (req.headers.get('x-telegram-bot-api-secret-token') !== await webhookSecret(env)) return json({ ok: false }, 403);
  if (!env.DB) return json({ ok: false, error: 'DB' }, 503);
  await ensure(env.DB);

  const upd = await req.json() as { update_id: number; channel_post?: ChannelMsg; message?: Msg; callback_query?: Parameters<typeof onCallback>[2] & { from: { id: number } } };
  // Telegram повторює доставку, якщо відповідь затрималась: кожне оновлення обробляємо один раз.
  const fresh = await env.DB.prepare(`INSERT OR IGNORE INTO blog_updates (update_id, at) VALUES (?, ?)`).bind(upd.update_id, now()).run();
  if (!fresh.meta.changes) return json({ ok: true });

  // Пост в українському каналі: перекладаємо в англійський (worker/mirror.ts).
  if (upd.channel_post) {
    try { await onChannelPost(env, env.DB, upd.channel_post); } catch (e) { console.error('mirror', String(e)); }
    return json({ ok: true });
  }
  const from = upd.message?.from?.id ?? upd.callback_query?.from.id;
  const chat = upd.message?.chat.id ?? upd.callback_query?.message?.chat.id;
  const allowed = (env.BLOG_BOT_USERS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  try {
    if (!from || !allowed.includes(String(from))) {
      if (chat && upd.message) await say(env, chat, `Цей бот лише для команди shenadji.com.\nВаш Telegram id: <code>${from}</code>`);
      return json({ ok: true });
    }
    if (upd.message) await onMessage(env, env.DB, upd.message);
    else if (upd.callback_query) await onCallback(env, env.DB, upd.callback_query);
  } catch (e) {
    console.error('blogbot', String(e));
    if (chat) await say(env, chat, `Сталася помилка: ${esc(String(e)).slice(0, 300)}`).catch(() => {});
  }
  return json({ ok: true });
}

/** Реєструє webhook і меню команд бота. Викликає адмінка (POST /api/admin/blogbot-setup). */
export async function blogBotSetup(env: Env): Promise<Response> {
  // Webhook завжди на основний домен: кнопка на прев'ю не має перевести бота на прев'ю.
  if (!env.BLOG_BOT_TOKEN) return json({ ok: false, error: 'BLOG_BOT_TOKEN не задано' }, 503);
  env = { ...env, BLOG_BOT_TOKEN: env.BLOG_BOT_TOKEN.trim(), GITHUB_TOKEN: env.GITHUB_TOKEN?.trim(), BLOG_BOT_USERS: (env.BLOG_BOT_USERS?.match(/\d{5,}/g) ?? []).join(',') };
  // Кожен крок окремо, щоб сторінка показала, що саме не так (замість помилки 1101).
  const out: Record<string, unknown> = { users: (env.BLOG_BOT_USERS ?? '').split(',').filter(Boolean).map((id) => `…${id.slice(-3)}`), ai: !!env.AI, db: !!env.DB };
  try { out.bot = `@${(await tg<{ username: string }>(env, 'getMe', {})).username}`; }
  catch (e) { return json({ ok: false, step: 'Telegram getMe: перевірте BLOG_BOT_TOKEN', error: String(e), ...out }, 500); }
  try {
    out.webhook = await tg(env, 'setWebhook', {
      url: `${SITE}/api/blogbot/hook`, secret_token: await webhookSecret(env),
      allowed_updates: ['message', 'callback_query', 'channel_post'], max_connections: 1, drop_pending_updates: true,
    });
    await tg(env, 'setMyCommands', { commands: [{ command: 'new', description: 'Новий пост' }, { command: 'cancel', description: 'Скасувати чернетку' }, { command: 'kanal', description: 'Telegram-канал: статті блогу' }, { command: 'start', description: 'Як користуватися' }] });
  } catch (e) { return json({ ok: false, step: 'Telegram setWebhook', error: String(e), ...out }, 500); }
  if (env.GITHUB_TOKEN) {
    try { const r = await gh(env, `/git/ref/heads/${env.BLOG_BRANCH || 'main'}`); out.github = r.status === 200 ? 'ok' : `GitHub ${r.status}: токен не бачить репозиторій`; }
    catch (e) { out.github = String(e); }
  } else out.github = 'GITHUB_TOKEN не задано';
  return json({ ok: true, ...out });
}
