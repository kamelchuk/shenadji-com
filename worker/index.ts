// Worker сайту shenadji.com.
// Статичні сторінки (Astro, dist/) віддає Cloudflare напряму; сюди потрапляє лише /api/* (run_worker_first у wrangler.jsonc).
//
// POST /api/lead — заявка з форми «Отримати практики» (і надалі інших форм сайту).
// Заявка йде в три місця паралельно; збій одного не зупиняє інших:
//   1. Google Таблиця «Заявки з сайту shenadji.com» через прив'язану Google Форму (LEAD_FORM_URL);
//   2. лист на LEAD_EMAIL_TO через Cloudflare Email Service (binding EMAIL);
//   3. повідомлення Шені в Telegram через бота сповіщень (TG_BOT_TOKEN + TG_CHAT_ID).
// Секрети задаються в Cloudflare: Workers → shenadji-com → Settings → Variables and Secrets.
// Поки секрету немає, відповідний канал просто пропускається.
//
// Форма замовлення (OrderForm.astro) додає format (id з ORDER_FORMATS) і topic (тема картки чи програми):
// у колонку «Що хоче» йде «Формат · тема».

import { ORDER_FORMATS } from '../src/i18n/order';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  EMAIL?: { send(msg: Record<string, unknown>): Promise<{ messageId: string }> };
  LEAD_EMAIL_TO?: string;
  LEAD_EMAIL_FROM?: string;
  LEAD_FORM_URL?: string;
  TG_BOT_TOKEN?: string;
  TG_CHAT_ID?: string;
}

interface Lead {
  name: string; email: string; telegram: string; phone: string;
  topic: string; source: string; lang: string; page: string;
  military: boolean;
}

const TOPICS: Record<string, string> = {
  home_free: 'Безкоштовні медитації',
  meditations_page: 'Безкоштовні медитації',
};

const MILITARY = '🎖 Військовий/ветеран: знижка 50%';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

function parseLead(raw: Record<string, unknown>): Lead | string {
  const name = clean(raw.name, 100);
  const email = clean(raw.email, 150).toLowerCase();
  let telegram = clean(raw.telegram, 64).replace(/^https?:\/\/t\.me\//i, '');
  if (telegram && !telegram.startsWith('@') && !/^\+?\d/.test(telegram)) telegram = '@' + telegram;
  const phone = clean(raw.phone, 30).replace(/[^\d+()\-\s]/g, '');
  const source = clean(raw.source, 40).replace(/[^\w-]/g, '') || 'site';
  const lang = raw.lang === 'en' ? 'en' : 'uk';
  if (!name) return 'name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'email';
  if (raw.consent !== 'yes') return 'consent';
  // Замовлення: формат зі списку (невідомий id → «Інше»), тема — вільний текст з кнопки.
  let topic = TOPICS[source] ?? source;
  if (raw.format !== undefined && raw.format !== '') {
    const fmt = ORDER_FORMATS.find((o) => o.id === raw.format) ?? ORDER_FORMATS.find((o) => o.id === 'other')!;
    const subject = clean(raw.topic, 100);
    topic = subject ? `${fmt.uk} · ${subject}` : fmt.uk;
  }
  // Галочка «Я військовослужбовець чи ветеран» у формі замовлення: Шена може дати знижку 50%.
  const military = raw.military === 'yes';
  if (military) topic += ` · ${MILITARY}`;
  return { name, email, telegram, phone, source, lang, topic, military, page: clean(raw.page, 120) };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function lines(l: Lead): [string, string][] {
  return [
    ...(l.military ? [['Статус', MILITARY] as [string, string]] : []),
    ['Ім’я', l.name], ['Email', l.email], ['Telegram', l.telegram || '—'], ['Телефон', l.phone || '—'],
    ['Що хоче', l.topic], ['Джерело', `${l.source} · ${l.page || '/'}`], ['Мова', l.lang.toUpperCase()],
  ];
}

// Google Форма «Заявки з сайту shenadji.com (форма для сайту)», прив'язана до Таблиці (аркуш «Заявки»).
// Форма приймає відповіді без входу в Google, тож ключі й дозволи не потрібні.
// Номери entry.* — це поля форми; якщо в формі змінити чи додати питання, номери треба оновити тут.
const FORM_FIELDS = {
  name: 'entry.1831810605', email: 'entry.2061299996', telegram: 'entry.1446707036', phone: 'entry.589967831',
  topic: 'entry.203472510', source: 'entry.781909292', lang: 'entry.1994299352',
} as const;

async function toSheet(env: Env, l: Lead) {
  if (!env.LEAD_FORM_URL) return 'skip';
  const body = new URLSearchParams();
  const values = { ...l, source: `${l.source} ${l.page}`.trim(), lang: l.lang.toUpperCase() };
  // Текст, що починається з = + - @, Таблиця сприйняла б як формулу: додаємо апостроф.
  for (const [k, field] of Object.entries(FORM_FIELDS)) {
    const v = String(values[k as keyof typeof values] ?? '');
    body.set(field, /^[=+\-@]/.test(v) ? `'${v}` : v);
  }
  const res = await fetch(env.LEAD_FORM_URL, { method: 'POST', body, redirect: 'manual' });
  // Успішна відповідь Google Форми — 200 зі сторінкою «відповідь записано» (або редірект на неї).
  if (res.status >= 400) throw new Error(`form: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return 'ok';
}

async function toEmail(env: Env, l: Lead) {
  if (!env.EMAIL || !env.LEAD_EMAIL_TO) return 'skip';
  const rows = lines(l);
  await env.EMAIL.send({
    to: env.LEAD_EMAIL_TO.split(',').map((s) => s.trim()).filter(Boolean),
    from: { email: env.LEAD_EMAIL_FROM || 'site@shenadji.com', name: 'Сайт shenadji.com' },
    replyTo: l.email,
    subject: `Нова заявка: ${l.topic} · ${l.name}`,
    text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: `<h2 style="font-family:Georgia,serif;color:#102A5C">Нова заявка з сайту</h2><table cellpadding="6" style="font-family:Arial,sans-serif;font-size:15px">${rows
      .map(([k, v]) => `<tr><td style="color:#4A5263">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>`,
  });
  return 'ok';
}

async function toTelegram(env: Env, l: Lead) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHAT_ID) return 'skip';
  const text = `🌿 <b>Нова заявка з сайту</b>\n\n${lines(l).map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join('\n')}`;
  const res = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TG_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`telegram: ${res.status} ${await res.text()}`);
  return 'ok';
}

async function handleLead(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  // Приймаємо лише запити зі сторінок цього ж сайту (той самий домен, що й у запиту).
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(req.url).host) return json({ ok: false, error: 'origin' }, 403);
  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); }
  // Пастка для ботів: приховане поле website заповнюють лише боти. Відповідаємо «ок», нічого не надсилаючи.
  if (clean(raw.website, 200)) return json({ ok: true });
  const lead = parseLead(raw);
  if (typeof lead === 'string') return json({ ok: false, error: lead }, 422);

  // Самоперевірка запису в таблицю (без листа й Telegram): source=selftest, відповідь містить статус.
  if (lead.source === 'selftest') {
    // Telegram перевіряємо без повідомлення Шені: getChat показує, чи бот бачить її чат.
    let telegram = 'skip';
    if (env.TG_BOT_TOKEN && env.TG_CHAT_ID) {
      const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/getChat?chat_id=${encodeURIComponent(env.TG_CHAT_ID)}`);
      const out = await r.json().catch(() => ({})) as { ok?: boolean; description?: string; result?: { type?: string } };
      telegram = out.ok ? `ok (${out.result?.type})` : `error ${r.status}: ${out.description ?? ''}`;
    } else telegram = `missing: ${[!env.TG_BOT_TOKEN && 'TG_BOT_TOKEN', !env.TG_CHAT_ID && 'TG_CHAT_ID'].filter(Boolean).join(', ')}`;
    try { return json({ ok: true, sheet: await toSheet(env, lead), telegram }); }
    catch (e) { return json({ ok: false, sheet: String(e) }, 502); }
  }
  const results = await Promise.allSettled([toSheet(env, lead), toEmail(env, lead), toTelegram(env, lead)]);
  const names = ['sheet', 'email', 'telegram'];
  const status = Object.fromEntries(results.map((r, i) => [names[i], r.status === 'fulfilled' ? r.value : 'error']));
  results.forEach((r, i) => { if (r.status === 'rejected') console.error(`lead ${names[i]} failed:`, String(r.reason)); });
  console.log('lead', lead.source, JSON.stringify(status));
  void ctx;
  // Людина отримує доступ до практик, навіть якщо якийсь канал впав: заявку видно в логах Worker.
  return json({ ok: true });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/lead') {
      if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
      return handleLead(req, env, ctx);
    }
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not found' }, 404);
    return env.ASSETS.fetch(req);
  },
};

type ExecutionContext = { waitUntil(p: Promise<unknown>): void };
