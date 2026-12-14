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
// /api/blogbot/* — Telegram-бот для публікацій у блог (worker/blogbot.ts).
// /api/shop/*, /api/np/* — магазин (worker/shop.ts); /api/admin/* — адмінка (worker/admin.ts).
// /api/learn/* і сторінки /learn/* — кабінет навчання (LMS, worker/learn.ts).
//
// Форма замовлення (OrderForm.astro) додає format (id з ORDER_FORMATS) і topic (тема картки чи програми):
// у колонку «Що хоче» йде «Формат · тема».

import { ORDER_FORMATS, VETERAN_FORMATS } from '../src/i18n/order';
import { json, clean, esc, sameOrigin, clientIp, rateLimit, checkTurnstile, turnstileOn, secure, tgSend, toSheet as sheetRow, sendMail, type Env, type ExecutionContext } from './common';
import { handleShop } from './shop';
import { handleAdmin } from './admin';
import { handleBlogBot } from './blogbot';
import { handleLearn, gateLearn } from './learn';
import { handleTgLink, runChannel } from './channel';
import { flushAlbums } from './mirror';


interface Lead {
  name: string; email: string; telegram: string; phone: string;
  topic: string; source: string; lang: string; page: string; veteran: boolean;
}

const TOPICS: Record<string, string> = {
  home_free: 'Безкоштовні медитації',
  meditations_page: 'Безкоштовні медитації',
};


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
  // Військовослужбовець чи ветеран: знижка 50%. Окремої колонки у формі немає, тож позначка йде в «Що хоче».
  // Лише для послуг зі знижкою: на книги, карти й інші товари знижки немає.
  const veteran = raw.veteran === 'yes' && (raw.format === undefined || VETERAN_FORMATS.includes(String(raw.format)));
  if (veteran) topic += ' · 🎖 Військовий/ветеран, знижка 50%';
  return { name, email, telegram, phone, source, lang, topic, page: clean(raw.page, 120), veteran };
}


function lines(l: Lead): [string, string][] {
  return [
    ['Ім’я', l.name], ['Email', l.email], ['Telegram', l.telegram || '—'], ['Телефон', l.phone || '—'],
    ['Що хоче', l.topic], ['Джерело', `${l.source} · ${l.page || '/'}`], ['Мова', l.lang.toUpperCase()],
  ];
}

function toSheet(env: Env, l: Lead) {
  return sheetRow(env, { name: l.name, email: l.email, telegram: l.telegram, phone: l.phone, topic: l.topic, source: `${l.source} ${l.page}`.trim(), lang: l.lang.toUpperCase() });
}

async function toEmail(env: Env, l: Lead) {
  if (!env.LEAD_EMAIL_TO) return 'skip';
  const rows = lines(l);
  return sendMail(env, {
    to: env.LEAD_EMAIL_TO.split(',').map((s) => s.trim()).filter(Boolean),
    replyTo: l.email,
    subject: `Нова заявка: ${l.topic} · ${l.name}`,
    text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: `<h2 style="font-family:Georgia,serif;color:#102A5C">Нова заявка з сайту</h2><table cellpadding="6" style="font-family:Arial,sans-serif;font-size:15px">${rows
      .map(([k, v]) => `<tr><td style="color:#4A5263">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>`,
  });
}

function toTelegram(env: Env, l: Lead) {
  return tgSend(env, `🌿 <b>Нова заявка з сайту</b>${l.veteran ? '\n🎖 <b>Військовий / ветеран: знижка 50%</b>' : ''}\n\n${lines(l).map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join('\n')}`);
}

async function handleLead(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  // Приймаємо лише запити зі сторінок цього ж сайту (той самий домен, що й у запиту).
  if (!sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); }
  // Пастка для ботів: приховане поле website заповнюють лише боти. Відповідаємо «ок», нічого не надсилаючи.
  if (clean(raw.website, 200)) return json({ ok: true });
  const lead = parseLead(raw);
  if (typeof lead === 'string') return json({ ok: false, error: lead }, 422);
  const ip = clientIp(req);

  // Самоперевірка запису в таблицю (без листа й Telegram): source=selftest, відповідь містить статус.
  if (lead.source === 'selftest') {
    if (!(await rateLimit(env, `selftest:${ip}`, 3, 3600))) return json({ ok: false, error: 'rate' }, 429);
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
  // Захист від спаму: не більше 5 заявок за 10 хвилин з однієї адреси й перевірка Turnstile (якщо ввімкнено).
  if (!(await rateLimit(env, `lead:${ip}`, 5, 600))) return json({ ok: false, error: 'rate' }, 429);
  if (!(await checkTurnstile(env, req, raw.cf_turnstile))) return json({ ok: false, error: 'captcha' }, 403);
  const results = await Promise.allSettled([toSheet(env, lead), toEmail(env, lead), toTelegram(env, lead)]);
  const names = ['sheet', 'email', 'telegram'];
  const status = Object.fromEntries(results.map((r, i) => [names[i], r.status === 'fulfilled' ? r.value : 'error']));
  results.forEach((r, i) => { if (r.status === 'rejected') console.error(`lead ${names[i]} failed:`, String(r.reason)); });
  console.log('lead', lead.source, JSON.stringify(status));
  void ctx;
  // Людина отримує доступ до практик, навіть якщо якийсь канал впав: заявку видно в логах Worker.
  return json({ ok: true });
}

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  // Ключ Turnstile для форм (публічний). null — захист не ввімкнено, форми надсилаються без нього.
  if (url.pathname === '/api/turnstile') return json({ ok: true, sitekey: turnstileOn(env) ? env.TURNSTILE_SITEKEY : null }, 200, { 'cache-control': 'public, max-age=300' });
  if (url.pathname === '/api/lead') {
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    return handleLead(req, env, ctx);
  }
  if (url.pathname.startsWith('/api/blogbot/')) return handleBlogBot(req, env, url);
  if (url.pathname.startsWith('/api/tg/')) return handleTgLink(env, url);
  if (url.pathname.startsWith('/api/admin/')) return handleAdmin(req, env, url);
  if (url.pathname.startsWith('/api/learn/')) return handleLearn(req, env, url);
  if (url.pathname === '/learn' || url.pathname.startsWith('/learn/')) return gateLearn(req, env, url);
  if (url.pathname.startsWith('/api/shop/') || url.pathname.startsWith('/api/np/')) return handleShop(req, env, ctx, url);
  if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not found' }, 404);
  return env.ASSETS.fetch(req);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return secure(await route(req, env, ctx));
  },
  // Cron (wrangler.jsonc → triggers): статті блогу в Telegram-канал Шени.
  async scheduled(_ev: unknown, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runChannel(env).catch((e) => console.error('channel', String(e))));
    ctx.waitUntil(flushAlbums(env).catch((e) => console.error('mirror', String(e))));
  },
};

