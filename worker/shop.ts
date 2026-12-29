// Магазин: каталог, замовлення, оплата (WayForPay, monobank), Нова Пошта, е-книги.
//
// Дані: Cloudflare D1 (binding DB) — таблиці products, orders; файли: R2 (binding FILES) — фото товарів (img/…) і е-книги (ebook/…).
// Таблиці створюються самі під час першого запиту, а порожній каталог заповнюється стартовими товарами (src/data/shop.ts → SEED).
// Без DB сайт показує стартовий каталог, а замовлення йдуть лише в Telegram і Таблицю з оплатою за посиланням від Шени.
//
// Маршрути:
//   GET  /api/shop/products            видимий каталог і доступні способи оплати
//   POST /api/shop/order               нове замовлення → { number, pay? }
//   GET  /api/shop/status?o=&t=        стан замовлення для сторінки /shop/thanks
//   POST /api/shop/repay               нове посилання на оплату для неоплаченого замовлення
//   GET|POST /api/shop/return?o=&t=    повернення з платіжної сторінки → /shop/thanks
//   POST /api/shop/wayforpay           serviceUrl WayForPay (підпис HMAC-MD5)
//   POST /api/shop/monobank            webhook monobank (стан перевіряємо запитом до API)
//   GET  /api/shop/img/<key>           фото з R2
//   GET  /api/shop/download?o=&t=&p=   файл е-книги для оплаченого замовлення
//   GET  /api/np/cities?q=, /api/np/warehouses?city=&q=   пошук Нової Пошти
//
// Переказ на IBAN (src/data/requisites.ts): покупець бачить реквізити на /shop/thanks і в листі, а оплату
// підтверджує людина: в адмінці ставить замовленню статус «Оплачено» (worker/admin.ts).
//
// Секрети (Workers → shenadji-com → Settings → Variables and Secrets, тип Secret):
//   WFP_MERCHANT, WFP_SECRET   — WayForPay: Merchant login і Merchant secret key (кабінет → Налаштування магазину)
//   MONO_TOKEN                 — monobank еквайринг: токен з web.monobank.ua (X-Token)
//   NP_API_KEY                 — (за бажанням) ключ API Нової Пошти
import { createHmac } from 'node:crypto';
import { SEED, visible, canBuy, isPainting, unitPrice, type Product, type OrderStatus, type PaymentMethod, PAYMENT_UK, ORDER_STATUS_UK } from '../src/data/shop';
import { REQUISITES, paymentPurpose } from '../src/data/requisites';
import { courseAccess } from './admin';
import { json, clean, esc, sameOrigin, tgSend, toSheet, sendMail, type Env, type ExecutionContext, type D1 } from './common';

// ---------- База ----------
let schemaReady: Promise<void> | null = null;

const SEED_LATER = ['three-birds-theravada'];

export function ensureDB(db: D1): Promise<void> {
  schemaReady ??= (async () => {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, sort INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT UNIQUE, token TEXT NOT NULL, created_at TEXT NOT NULL,
        status TEXT NOT NULL, payment TEXT NOT NULL, total INTEGER NOT NULL, email TEXT, pay_ref TEXT, paid_at TEXT, ebook_sent_at TEXT, note TEXT DEFAULT '', data TEXT NOT NULL)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS orders_pay_ref ON orders(pay_ref)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`),
    ]);
    const seeded = await db.prepare(`SELECT v FROM meta WHERE k = 'seeded'`).first<{ v: string }>();
    if (!seeded) {
      await db.batch([
        ...SEED.map((p) => saveProductStmt(db, p)),
        db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES ('seeded', ?)`).bind(new Date().toISOString()),
      ]);
    }
    // Товари, додані в SEED після першого запуску: один раз дописати в живу базу (видалене в адмінці не повертається).
    for (const id of SEED_LATER) {
      const key = `seed:${id}`;
      if (await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(key).first()) continue;
      const p = SEED.find((x) => x.id === id);
      const exists = await db.prepare(`SELECT id FROM products WHERE id = ?`).bind(id).first();
      await db.batch([
        ...(p && !exists ? [saveProductStmt(db, p)] : []),
        db.prepare(`INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)`).bind(key, new Date().toISOString()),
      ]);
    }
  })().catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}

export function saveProductStmt(db: D1, p: Product) {
  const { id, sort, status, ...rest } = p;
  return db.prepare(`INSERT INTO products (id, sort, status, data, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET sort = excluded.sort, status = excluded.status, data = excluded.data, updated_at = excluded.updated_at`)
    .bind(id, sort, status, JSON.stringify(rest), new Date().toISOString());
}

export async function allProducts(env: Env): Promise<Product[]> {
  if (!env.DB) return SEED;
  await ensureDB(env.DB);
  const { results } = await env.DB.prepare(`SELECT id, sort, status, data FROM products ORDER BY sort, id`).all<{ id: string; sort: number; status: string; data: string }>();
  return results.map((r) => ({ ...(JSON.parse(r.data) as Omit<Product, 'id' | 'sort' | 'status'>), id: r.id, sort: r.sort, status: r.status as Product['status'] }));
}

/** Для сайту: без службових полів (ключ файлу е-книги не показуємо). */
const publicProduct = ({ file, ...p }: Product) => ({ ...p, hasFile: !!file });

export function paymentsAvailable(env: Env) {
  return {
    wayforpay: !!(env.DB && env.WFP_MERCHANT && env.WFP_SECRET),
    monobank: !!(env.DB && env.MONO_TOKEN),
    cod: true,
    iban: !!env.DB, // сторінка з реквізитами читає замовлення з бази
  };
}

// ---------- Замовлення ----------
export interface OrderLine { id: string; title: string; option: string; qty: number; price: number; unit: number; kind: Product['kind'] }
export interface OrderData {
  name: string; email: string; phone: string; telegram: string; comment: string;
  lines: OrderLine[]; subtotal: number; veteran: boolean;
  np: { city: string; cityRef: string; wh: string; whRef: string; text: string } | null;
  lang: 'uk' | 'en'; source: string;
}
export interface OrderRow {
  id: number; number: string; token: string; created_at: string; status: OrderStatus; payment: PaymentMethod;
  total: number; email: string; pay_ref: string | null; paid_at: string | null; ebook_sent_at: string | null; note: string; data: string;
}

const rand = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

export const orderSummary = (d: OrderData) => d.lines.map((l) => `${l.title}${l.option ? ` (${l.option})` : ''} × ${l.qty}`).join(', ');
export const npSummary = (d: OrderData) => !d.np ? '' : d.np.text || [d.np.city, d.np.wh].filter(Boolean).join(', ');

async function createOrder(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); }
  if (clean(raw.website, 200)) return json({ ok: true, number: '—' });

  const products = await allProducts(env);
  // Знижки військовим і ветеранам у магазині немає (рішення Юрія 09.12.2026): лише на послуги.
  const veteran = false;
  const lang = raw.lang === 'en' ? 'en' : 'uk';
  const lines: OrderLine[] = [];
  for (const it of (Array.isArray(raw.items) ? raw.items : []).slice(0, 10) as Record<string, unknown>[]) {
    const p = products.find((x) => x.id === it?.id);
    if (!p || !canBuy(p) || lines.some((l) => l.id === p.id)) return json({ ok: false, error: 'item' }, 422);
    const qty = isPainting(p) ? 1 : Math.min(10, Math.max(1, Math.floor(Number(it.qty) || 1)));
    const opt = p.options[Math.max(0, Math.floor(Number(it.opt) || 0))] ?? p.options[0];
    lines.push({ id: p.id, title: p.uk.title, option: opt?.uk ?? '', qty, price: p.price, unit: unitPrice(p.price, veteran), kind: p.kind });
  }
  if (!lines.length) return json({ ok: false, error: 'items' }, 422);
  const physical = lines.some((l) => l.kind === 'physical');
  const ebook = lines.some((l) => l.kind === 'ebook');

  const name = clean(raw.name, 100);
  const email = clean(raw.email, 150).toLowerCase();
  const phone = clean(raw.phone, 30).replace(/[^\d+()\-\s]/g, '');
  let telegram = clean(raw.telegram, 64).replace(/^https?:\/\/t\.me\//i, '');
  if (telegram && !telegram.startsWith('@') && !/^\+?\d/.test(telegram)) telegram = '@' + telegram;
  if (!name) return json({ ok: false, error: 'name' }, 422);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, error: 'email' }, 422);
  if (physical && phone.replace(/\D/g, '').length < 9) return json({ ok: false, error: 'phone' }, 422);
  if (raw.consent !== 'yes') return json({ ok: false, error: 'consent' }, 422);

  let np: OrderData['np'] = null;
  if (physical) {
    const n = (raw.np ?? {}) as Record<string, unknown>;
    np = { city: clean(n.city, 120), cityRef: clean(n.cityRef, 40), wh: clean(n.wh, 200), whRef: clean(n.whRef, 40), text: clean(n.text, 200) };
    if (!(np.cityRef && np.whRef) && np.text.length < 3) return json({ ok: false, error: 'np' }, 422);
  }

  const pay = paymentsAvailable(env);
  const payment = String(raw.pay) as PaymentMethod;
  const allowed: PaymentMethod[] = [
    ...(pay.wayforpay ? ['wayforpay' as const] : []), ...(pay.monobank ? ['monobank' as const] : []),
    ...(physical && !ebook ? ['cod' as const] : []), ...(pay.iban ? ['iban' as const] : []),
    ...(!pay.wayforpay && !pay.monobank ? ['manual' as const] : []),
  ];
  if (!allowed.includes(payment)) return json({ ok: false, error: 'pay' }, 422);

  const data: OrderData = {
    name, email, phone, telegram, comment: clean(raw.comment, 500), lines, veteran, np, lang,
    subtotal: lines.reduce((s, l) => s + l.price * l.qty, 0),
    source: `${clean(raw.source, 80)} ${clean(raw.page, 120)}`.trim(),
  };
  const total = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const online = payment === 'wayforpay' || payment === 'monobank';
  // Картина в одному примірнику: без онлайн-оплати резервуємо її одразу, з онлайн-оплатою — коли гроші надійшли (markPaid).
  const art = products.filter((p) => isPainting(p) && lines.some((l) => l.id === p.id));
  const reserved: Product[] = [];
  if (!online && env.DB) {
    for (const p of art) {
      if (await takePainting(env, p.id)) { reserved.push(p); continue; }
      for (const r of reserved) await env.DB.prepare(`UPDATE products SET status = ? WHERE id = ? AND status = 'soldout'`).bind(r.status, r.id).run();
      return json({ ok: false, error: 'item' }, 422);
    }
  }
  const artNote = reserved.length ? `Картину знято з продажу (${reserved.map((p) => p.uk.title).join(', ')}). Якщо замовлення скасовано, поверніть їй статус «В наявності» в адмінці.` : '';
  const status: OrderStatus = online || payment === 'iban' ? 'pending' : 'new';
  const token = rand(24);
  const created = new Date().toISOString();

  let order: OrderRow;
  if (env.DB) {
    await ensureDB(env.DB);
    const r = await env.DB.prepare(`INSERT INTO orders (token, created_at, status, payment, total, email, data) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(token, created, status, payment, total, email, JSON.stringify(data)).run();
    const id = r.meta.last_row_id;
    const number = `SD-${1000 + id}`;
    await env.DB.prepare(`UPDATE orders SET number = ? WHERE id = ?`).bind(number, id).run();
    order = { id, number, token, created_at: created, status, payment, total, email, pay_ref: null, paid_at: null, ebook_sent_at: null, note: '', data: JSON.stringify(data) };
  } else {
    // Без бази: номер з часу, замовлення живе лише в Telegram і Таблиці.
    order = { id: 0, number: `SD-${Date.now().toString(36).toUpperCase()}`, token, created_at: created, status, payment, total, email, pay_ref: null, paid_at: null, ebook_sent_at: null, note: '', data: JSON.stringify(data) };
  }

  if (payment === 'iban') {
    const url = thanksUrl(order, lang);
    ctx.waitUntil(Promise.all([
      notifyOrder(env, order, data, 'new', 'Покупець платить переказом на IBAN. Коли гроші надійдуть, поставте замовленню статус «Оплачено» в адмінці.' + (artNote ? `\n${artNote}` : '')),
      mailRequisites(env, order, lang, new URL(req.url).origin + url),
    ]));
    return json({ ok: true, number: order.number, pay: { method: 'GET', url } });
  }
  if (!online) {
    ctx.waitUntil(notifyOrder(env, order, data, 'new', artNote));
    return json({ ok: true, number: order.number });
  }
  try {
    const payInfo = await startPayment(env, order, data, new URL(req.url).origin);
    return json({ ok: true, number: order.number, pay: payInfo });
  } catch (e) {
    console.error('payment init failed', order.number, String(e));
    await env.DB!.prepare(`UPDATE orders SET note = ? WHERE id = ?`).bind(`Помилка створення оплати: ${String(e).slice(0, 200)}`, order.id).run();
    return json({ ok: false, error: 'payment' }, 502);
  }
}

/** Зняти картину з продажу. false: її вже продано або приховано. Один запит, тож двоє покупців одночасно її не отримають. */
async function takePainting(env: Env, id: string): Promise<boolean> {
  const r = await env.DB!.prepare(`UPDATE products SET status = 'soldout', updated_at = ? WHERE id = ? AND status IN ('active', 'preorder')`).bind(new Date().toISOString(), id).run();
  return !!r.meta.changes;
}

// ---------- Оплата ----------
const thanksUrl = (o: OrderRow, lang: 'uk' | 'en') => `${lang === 'en' ? '/en' : ''}/shop/thanks?o=${encodeURIComponent(o.number)}&t=${o.token}`;

/** Лист покупцю з реквізитами. Без тексту з форми: адресу ніхто не перевіряв, тож чужих слів у листі бути не повинно. */
async function mailRequisites(env: Env, o: OrderRow, lang: 'uk' | 'en', link: string) {
  const en = lang === 'en';
  const rows: [string, string][] = [
    [en ? 'Recipient' : 'Отримувач', REQUISITES.name], ['IBAN', REQUISITES.iban],
    [en ? 'Recipient tax ID (РНОКПП)' : 'РНОКПП', REQUISITES.code], [en ? 'Bank' : 'Банк', REQUISITES.bank],
    [en ? 'Amount' : 'Сума', `${o.total} ${en ? 'UAH' : 'грн'}`], [en ? 'Payment purpose' : 'Призначення платежу', paymentPurpose(o.number)],
  ];
  const intro = en ? `Thank you for your order ${o.number}. Bank details for the transfer:` : `Дякуємо за замовлення ${o.number}. Реквізити для переказу:`;
  const outro = en ? 'We will process the order once the money arrives. Order page:' : 'Замовлення передамо в роботу, щойно надійдуть кошти. Сторінка замовлення:';
  const sign = en ? 'With warmth,\nShena' : 'З теплом,\nШена';
  try {
    await sendMail(env, {
      to: [o.email], subject: en ? `Bank details · order ${o.number}` : `Реквізити для оплати · замовлення ${o.number}`,
      replyTo: env.LEAD_EMAIL_TO?.split(',')[0]?.trim(),
      text: `${intro}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${outro} ${link}\n\n${sign}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1E2430"><p>${esc(intro)}</p><table cellpadding="6">${rows.map(([k, v]) => `<tr><td style="color:#4A5263">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table><p>${esc(outro)} <a href="${esc(link)}">${esc(o.number)}</a></p><p>${sign.replace('\n', '<br>')}</p></div>`,
    });
  } catch (e) { console.error('requisites mail', o.number, String(e)); }
}

const hmacMd5 = (key: string, s: string) => createHmac('md5', key).update(s, 'utf8').digest('hex');

async function startPayment(env: Env, order: OrderRow, d: OrderData, origin: string) {
  const back = `${origin}/api/shop/return?o=${encodeURIComponent(order.number)}&t=${order.token}`;
  const names = d.lines.map((l) => `${l.title}${l.option ? ` (${l.option})` : ''}`);
  if (order.payment === 'wayforpay') {
    const ref = `${order.number}-${rand(4)}`;
    const date = Math.floor(Date.now() / 1000);
    const f = {
      merchantAccount: env.WFP_MERCHANT!, merchantDomainName: env.WFP_DOMAIN || 'shenadji.com', merchantAuthType: 'SimpleSignature',
      orderReference: ref, orderDate: String(date), amount: String(order.total), currency: 'UAH',
      productName: names, productCount: d.lines.map((l) => String(l.qty)), productPrice: d.lines.map((l) => String(l.unit)),
    };
    const sign = [f.merchantAccount, f.merchantDomainName, f.orderReference, f.orderDate, f.amount, f.currency, ...f.productName, ...f.productCount, ...f.productPrice].join(';');
    await env.DB!.prepare(`UPDATE orders SET pay_ref = ? WHERE id = ?`).bind(ref, order.id).run();
    return {
      method: 'POST', url: 'https://secure.wayforpay.com/pay',
      fields: {
        ...f, merchantSignature: hmacMd5(env.WFP_SECRET!, sign), language: d.lang === 'en' ? 'EN' : 'UA',
        returnUrl: back, serviceUrl: `${origin}/api/shop/wayforpay`,
        clientFirstName: d.name.split(' ')[0], clientLastName: d.name.split(' ').slice(1).join(' ') || d.name.split(' ')[0], clientEmail: d.email, clientPhone: d.phone,
      },
    };
  }
  // monobank: рахунок через API, людину ведемо на pageUrl.
  const res = await fetch('https://api.monobank.ua/api/merchant/invoice/create', {
    method: 'POST', headers: { 'x-token': env.MONO_TOKEN!, 'content-type': 'application/json' },
    body: JSON.stringify({
      amount: order.total * 100, ccy: 980,
      merchantPaymInfo: {
        reference: order.number, destination: `Замовлення ${order.number} на shenadji.com`,
        basketOrder: d.lines.map((l, i) => ({ name: names[i], qty: l.qty, sum: l.unit * 100, total: l.unit * l.qty * 100, code: l.id, unit: 'шт.' })),
      },
      redirectUrl: back, webHookUrl: `${origin}/api/shop/monobank`, validity: 24 * 3600,
    }),
  });
  const out = await res.json().catch(() => ({})) as { invoiceId?: string; pageUrl?: string; errText?: string };
  if (!res.ok || !out.invoiceId || !out.pageUrl) throw new Error(`monobank ${res.status}: ${out.errText ?? ''}`);
  await env.DB!.prepare(`UPDATE orders SET pay_ref = ? WHERE id = ?`).bind(out.invoiceId, order.id).run();
  return { method: 'GET', url: out.pageUrl };
}

/** Перевірка оплати напряму в платіжній системі (на випадок, якщо сповіщення запізнилося). */
async function checkPayment(env: Env, o: OrderRow): Promise<boolean> {
  if (!o.pay_ref || o.status !== 'pending') return false;
  try {
    if (o.payment === 'monobank' && env.MONO_TOKEN) {
      const r = await fetch(`https://api.monobank.ua/api/merchant/invoice/status?invoiceId=${encodeURIComponent(o.pay_ref)}`, { headers: { 'x-token': env.MONO_TOKEN } });
      const s = await r.json() as { status?: string; amount?: number };
      return s.status === 'success' && s.amount === o.total * 100;
    }
    if (o.payment === 'wayforpay' && env.WFP_MERCHANT && env.WFP_SECRET) {
      const r = await fetch('https://api.wayforpay.com/api', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ transactionType: 'CHECK_STATUS', merchantAccount: env.WFP_MERCHANT, orderReference: o.pay_ref, apiVersion: 1,
          merchantSignature: hmacMd5(env.WFP_SECRET, `${env.WFP_MERCHANT};${o.pay_ref}`) }),
      });
      const s = await r.json() as { transactionStatus?: string; amount?: number };
      return s.transactionStatus === 'Approved' && Number(s.amount) === o.total;
    }
  } catch (e) { console.error('check payment', o.number, String(e)); }
  return false;
}

async function markPaid(env: Env, o: OrderRow, origin: string) {
  const r = await env.DB!.prepare(`UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ? AND status = 'pending'`).bind(new Date().toISOString(), o.id).run();
  if (!r.meta.changes) return; // уже оплачено раніше
  const d = JSON.parse(o.data) as OrderData;
  const fresh = { ...o, status: 'paid' as const };
  let ebookNote = '';
  if (d.lines.some((l) => l.kind === 'ebook')) ebookNote = await sendEbooks(env, fresh, origin);
  // Курс: відкрити кабінет навчання, пароль новій учениці листом (worker/learn.ts).
  const lmsNote = d.lines.some((l) => l.kind === 'course') ? await courseAccess(env, fresh, origin) : '';
  const products = await allProducts(env);
  let artNote = '';
  for (const p of products.filter((x) => isPainting(x) && d.lines.some((l) => l.id === x.id))) {
    if (!(await takePainting(env, p.id))) artNote = `⚠️ Картину ${p.uk.title} уже було знято з продажу до цієї оплати: перевірте, чи немає іншого замовлення на неї.`;
  }
  await notifyOrder(env, fresh, d, 'paid', [ebookNote, lmsNote, artNote].filter(Boolean).join('\n'));
}

async function wfpCallback(req: Request, env: Env): Promise<Response> {
  // WayForPay шле JSON, часто з content-type форми: читаємо як текст.
  const text = await req.text();
  let b: Record<string, string> = {};
  try { b = JSON.parse(text); } catch { try { b = JSON.parse([...new URLSearchParams(text).keys()][0] ?? '{}'); } catch { /* */ } }
  if (!env.WFP_SECRET || !env.DB) return json({ ok: false }, 503);
  const sign = [b.merchantAccount, b.orderReference, b.amount, b.currency, b.authCode, b.cardPan, b.transactionStatus, b.reasonCode].join(';');
  if (!b.merchantSignature || hmacMd5(env.WFP_SECRET, sign) !== b.merchantSignature) return json({ ok: false, error: 'signature' }, 400);
  await ensureDB(env.DB);
  const o = await env.DB.prepare(`SELECT * FROM orders WHERE pay_ref = ?`).bind(b.orderReference).first<OrderRow>();
  if (o && b.transactionStatus === 'Approved' && Number(b.amount) === o.total) await markPaid(env, o, new URL(req.url).origin);
  else console.log('wfp callback', b.orderReference, b.transactionStatus, b.reason);
  const time = Math.floor(Date.now() / 1000);
  return json({ orderReference: b.orderReference, status: 'accept', time, signature: hmacMd5(env.WFP_SECRET, `${b.orderReference};accept;${time}`) });
}

async function monoWebhook(req: Request, env: Env): Promise<Response> {
  // Тілу webhook не довіряємо: беремо invoiceId і питаємо стан у monobank з нашим токеном.
  const b = await req.json().catch(() => ({})) as { invoiceId?: string };
  if (!b.invoiceId || !env.DB) return json({ ok: true });
  await ensureDB(env.DB);
  const o = await env.DB.prepare(`SELECT * FROM orders WHERE pay_ref = ?`).bind(b.invoiceId).first<OrderRow>();
  if (o && await checkPayment(env, o)) await markPaid(env, o, new URL(req.url).origin);
  return json({ ok: true });
}

async function findOrder(env: Env, number: string, token: string) {
  if (!env.DB || !number || !token) return null;
  await ensureDB(env.DB);
  return env.DB.prepare(`SELECT * FROM orders WHERE number = ? AND token = ?`).bind(number, token).first<OrderRow>();
}

const isPaid = (s: OrderStatus) => s === 'paid' || s === 'shipped' || s === 'done';

async function orderStatus(env: Env, url: URL): Promise<Response> {
  let o = await findOrder(env, clean(url.searchParams.get('o'), 30), clean(url.searchParams.get('t'), 40));
  if (!o) return json({ ok: false, error: 'not found' }, 404);
  if (o.status === 'pending' && await checkPayment(env, o)) {
    await markPaid(env, o, url.origin);
    o = (await findOrder(env, o.number, o.token))!;
  }
  const d = JSON.parse(o.data) as OrderData;
  const products = await allProducts(env);
  const ebooks = isPaid(o.status) ? d.lines.filter((l) => l.kind === 'ebook').map((l) => {
    const p = products.find((x) => x.id === l.id);
    return { title: p?.[d.lang].title ?? l.title, url: `/api/shop/download?o=${encodeURIComponent(o!.number)}&t=${o!.token}&p=${encodeURIComponent(l.id)}` };
  }) : [];
  return json({ ok: true, number: o.number, status: o.status, paid: isPaid(o.status), payment: o.payment, total: o.total, ebooks, lang: d.lang });
}

async function repay(req: Request, env: Env): Promise<Response> {
  if (!sameOrigin(req)) return json({ ok: false, error: 'origin' }, 403);
  const b = await req.json().catch(() => ({})) as Record<string, string>;
  const o = await findOrder(env, clean(b.o, 30), clean(b.t, 40));
  if (!o || o.status !== 'pending' || o.payment === 'iban') return json({ ok: false, error: 'state' }, 409);
  // Картину тим часом міг купити хтось інший.
  const ids = (JSON.parse(o.data) as OrderData).lines.map((l) => l.id);
  if ((await allProducts(env)).some((p) => isPainting(p) && ids.includes(p.id) && !canBuy(p))) return json({ ok: false, error: 'item' }, 409);
  try { return json({ ok: true, pay: await startPayment(env, o, JSON.parse(o.data), new URL(req.url).origin) }); }
  catch (e) { console.error('repay', String(e)); return json({ ok: false, error: 'payment' }, 502); }
}

// ---------- Е-книги ----------
const MAX_ATTACH = 3_500_000; // лист до 5 МБ разом із вкладенням (base64 +33%)

function b64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Надіслати покупцю файли е-книг. Повертає примітку для Шени (що вдалося). */
export async function sendEbooks(env: Env, o: OrderRow, origin: string): Promise<string> {
  const d = JSON.parse(o.data) as OrderData;
  const products = await allProducts(env);
  const books = d.lines.filter((l) => l.kind === 'ebook').map((l) => products.find((p) => p.id === l.id)).filter(Boolean) as Product[];
  if (!books.length) return '';
  const missing = books.filter((p) => !p.file);
  if (missing.length || !env.FILES) return `⚠️ Е-книгу не надіслано: у адмінці не завантажено файл (${missing.map((p) => p.uk.title).join(', ') || 'R2'}). Надішліть вручну.`;
  if (!env.EMAIL) return '⚠️ Е-книгу не надіслано: пошта сайту (Email Sending) ще не увімкнена. Надішліть вручну.';
  const en = d.lang === 'en';
  const attachments: unknown[] = [];
  let size = 0;
  const links: string[] = [];
  for (const p of books) {
    links.push(`${p[d.lang].title}: ${origin}/api/shop/download?o=${encodeURIComponent(o.number)}&t=${o.token}&p=${encodeURIComponent(p.id)}`);
    if (p.file!.size + size <= MAX_ATTACH) {
      const obj = await env.FILES.get(p.file!.key);
      if (obj) { attachments.push({ content: b64(await obj.arrayBuffer()), filename: p.file!.name, type: obj.httpMetadata?.contentType || 'application/octet-stream', disposition: 'attachment' }); size += p.file!.size; }
    }
  }
  const text = en
    ? `Hello, ${d.name}!\n\nThank you for your order ${o.number}. Your e-book is attached${attachments.length < books.length ? ' or available at the link' : ''}:\n\n${links.join('\n')}\n\nWith warmth,\nShena`
    : `Вітаю, ${d.name}!\n\nДякуємо за замовлення ${o.number}. Е-книга у вкладенні${attachments.length < books.length ? ' або за посиланням' : ''}:\n\n${links.join('\n')}\n\nЗ теплом,\nШена`;
  try {
    await sendMail(env, {
      to: [d.email], subject: en ? `Your e-book · order ${o.number}` : `Ваша е-книга · замовлення ${o.number}`,
      text, html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1E2430">${esc(text).replace(/(https:\/\/\S+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</div>`,
      replyTo: env.LEAD_EMAIL_TO?.split(',')[0]?.trim(), attachments,
    });
    if (env.DB && o.id) await env.DB.prepare(`UPDATE orders SET ebook_sent_at = ? WHERE id = ?`).bind(new Date().toISOString(), o.id).run();
    return `📘 Е-книгу надіслано на ${d.email}${attachments.length ? ' (файлом)' : ' (посиланням)'}.`;
  } catch (e) {
    console.error('ebook mail', o.number, String(e));
    return `⚠️ Е-книгу не вдалося надіслати автоматично (${String(e).slice(0, 120)}). Надішліть вручну.`;
  }
}

async function download(env: Env, url: URL): Promise<Response> {
  const o = await findOrder(env, clean(url.searchParams.get('o'), 30), clean(url.searchParams.get('t'), 40));
  const pid = clean(url.searchParams.get('p'), 60);
  if (!o || !isPaid(o.status) || !env.FILES) return new Response('Not found', { status: 404 });
  const d = JSON.parse(o.data) as OrderData;
  if (!d.lines.some((l) => l.id === pid && l.kind === 'ebook')) return new Response('Not found', { status: 404 });
  const p = (await allProducts(env)).find((x) => x.id === pid);
  if (!p?.file) return new Response('Not found', { status: 404 });
  const obj = await env.FILES.get(p.file.key);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, { headers: {
    'content-type': obj.httpMetadata?.contentType || 'application/octet-stream',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.file.name)}`, 'cache-control': 'private, no-store',
  } });
}

// ---------- Сповіщення Шені ----------
async function notifyOrder(env: Env, o: OrderRow, d: OrderData, kind: 'new' | 'paid', extra = '') {
  const head = kind === 'paid' ? `💳 <b>Оплачене замовлення ${o.number}</b>` : `🛍 <b>Нове замовлення ${o.number}</b>`;
  const rows: [string, string][] = [
    ['Товари', d.lines.map((l) => `${l.title}${l.option ? ` (${l.option})` : ''} × ${l.qty} = ${l.unit * l.qty} грн`).join('\n')],
    ['Сума', `${o.total} грн${d.veteran ? ` (знижка 50% військовому/ветерану, без знижки ${d.subtotal} грн)` : ''}`],
    ['Оплата', `${PAYMENT_UK[o.payment]} · ${ORDER_STATUS_UK[o.status]}`],
    ['Ім’я', d.name], ['Телефон', d.phone || '—'], ['Email', d.email], ['Telegram', d.telegram || '—'],
    ...(d.np ? [['Нова Пошта', npSummary(d)] as [string, string]] : []),
    ...(d.comment ? [['Коментар', d.comment] as [string, string]] : []),
    ['Джерело', `${d.source} · ${d.lang.toUpperCase()}`],
  ];
  const html = `${head}${d.veteran ? '\n🎖 <b>Військовий / ветеран: перевірте підтвердження</b>' : ''}\n\n${rows.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join('\n')}${extra ? `\n\n${esc(extra)}` : ''}`;
  const topic = `Замовлення ${o.number}: ${orderSummary(d)} · ${o.total} грн · ${PAYMENT_UK[o.payment]}${kind === 'paid' ? ' · оплачено' : ''}${d.np ? ` · НП: ${npSummary(d)}` : ''}${d.veteran ? ' · 🎖 знижка 50%' : ''}`;
  const results = await Promise.allSettled([
    tgSend(env, html),
    toSheet(env, { name: d.name, email: d.email, telegram: d.telegram, phone: d.phone, topic, source: `shop ${d.source}`, lang: d.lang.toUpperCase() }),
    env.LEAD_EMAIL_TO ? sendMail(env, {
      to: env.LEAD_EMAIL_TO.split(',').map((s) => s.trim()).filter(Boolean), replyTo: d.email,
      subject: `${kind === 'paid' ? 'Оплачене замовлення' : 'Нове замовлення'} ${o.number} · ${d.name}`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join('\n') + (extra ? `\n\n${extra}` : ''),
      html: `<table cellpadding="6" style="font-family:Arial,sans-serif;font-size:15px">${rows.map(([k, v]) => `<tr><td style="color:#4A5263;vertical-align:top">${esc(k)}</td><td><b>${esc(v).replace(/\n/g, '<br>')}</b></td></tr>`).join('')}</table>${extra ? `<p>${esc(extra)}</p>` : ''}`,
    }) : Promise.resolve('skip'),
  ]);
  const names = ['telegram', 'sheet', 'email'];
  results.forEach((r, i) => { if (r.status === 'rejected') console.error(`order ${o.number} ${names[i]} failed:`, String(r.reason)); });
  console.log('order', o.number, kind, JSON.stringify(Object.fromEntries(results.map((r, i) => [names[i], r.status === 'fulfilled' ? r.value : 'error']))));
}

// ---------- Нова Пошта ----------
async function npCall(env: Env, calledMethod: string, methodProperties: Record<string, string>) {
  const res = await fetch('https://api.novaposhta.ua/v2.0/json/', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ apiKey: env.NP_API_KEY || '', modelName: 'AddressGeneral', calledMethod, methodProperties }),
  });
  const out = await res.json() as { success?: boolean; data?: unknown[]; errors?: string[] };
  if (!out.success) throw new Error(`np ${calledMethod}: ${(out.errors ?? []).join('; ')}`);
  return out.data ?? [];
}

async function npHandler(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  // Кеш Cloudflare на 12 год: однакові запити не йдуть у Нову Пошту.
  const cache = (globalThis as unknown as { caches?: { default: { match(r: Request): Promise<Response | undefined>; put(r: Request, res: Response): Promise<void> } } }).caches?.default;
  const key = new Request(url.toString(), { method: 'GET' });
  const hit = await cache?.match(key);
  if (hit) return hit;
  let items: { ref: string; name: string }[] = [];
  try {
    if (url.pathname === '/api/np/cities') {
      const q = clean(url.searchParams.get('q'), 60);
      if (q.length >= 2) {
        const data = await npCall(env, 'searchSettlements', { CityName: q, Limit: '12', Page: '1' }) as { Addresses?: { Present: string; DeliveryCity: string; Warehouses: number }[] }[];
        items = (data[0]?.Addresses ?? []).filter((a) => a.DeliveryCity && a.Warehouses > 0).map((a) => ({ ref: a.DeliveryCity, name: a.Present }));
      }
    } else if (url.pathname === '/api/np/warehouses') {
      const city = clean(url.searchParams.get('city'), 40);
      if (!/^[0-9a-f-]{36}$/i.test(city)) return json({ ok: false, error: 'city' }, 400);
      const q = clean(url.searchParams.get('q'), 60);
      const data = await npCall(env, 'getWarehouses', { CityRef: city, FindByString: q, Limit: '40', Page: '1' }) as { Ref: string; Description: string }[];
      items = data.map((w) => ({ ref: w.Ref, name: w.Description }));
    } else return json({ ok: false, error: 'not found' }, 404);
  } catch (e) {
    console.error('nova poshta', String(e));
    return json({ ok: false, error: 'np' }, 502);
  }
  const res = json({ ok: true, items }, 200, { 'cache-control': 'public, max-age=43200' });
  if (cache) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// ---------- Маршрути ----------
export async function handleShop(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const p = url.pathname;
  try {
    if (p.startsWith('/api/np/')) return await npHandler(req, env, ctx, url);
    if (p === '/api/shop/products' && req.method === 'GET') {
      const products = visible(await allProducts(env)).map(publicProduct);
      return json({ ok: true, products, payments: paymentsAvailable(env) }, 200, { 'cache-control': 'public, max-age=30' });
    }
    if (p === '/api/shop/order' && req.method === 'POST') return await createOrder(req, env, ctx);
    if (p === '/api/shop/status' && req.method === 'GET') return await orderStatus(env, url);
    if (p === '/api/shop/repay' && req.method === 'POST') return await repay(req, env);
    if (p === '/api/shop/wayforpay' && req.method === 'POST') return await wfpCallback(req, env);
    if (p === '/api/shop/monobank' && req.method === 'POST') return await monoWebhook(req, env);
    if (p === '/api/shop/download') return await download(env, url);
    if (p === '/api/shop/return') {
      // Сюди повертає платіжна сторінка (WayForPay — POST-ом, monobank — GET-ом).
      const o = await findOrder(env, clean(url.searchParams.get('o'), 30), clean(url.searchParams.get('t'), 40));
      const en = o ? (JSON.parse(o.data) as OrderData).lang === 'en' : false;
      const to = `${en ? '/en' : ''}/shop/thanks?o=${encodeURIComponent(url.searchParams.get('o') ?? '')}&t=${encodeURIComponent(url.searchParams.get('t') ?? '')}`;
      return new Response(null, { status: 303, headers: { location: to } });
    }
    if (p.startsWith('/api/shop/img/') && req.method === 'GET') {
      const key = decodeURIComponent(p.slice('/api/shop/'.length));
      if (!env.FILES || !key.startsWith('img/')) return new Response('Not found', { status: 404 });
      const obj = await env.FILES.get(key);
      if (!obj) return new Response('Not found', { status: 404 });
      return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', etag: obj.httpEtag } });
    }
  } catch (e) {
    console.error('shop', p, String(e));
    return json({ ok: false, error: 'server' }, 500);
  }
  return json({ ok: false, error: 'not found' }, 404);
}
