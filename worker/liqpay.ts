// LiqPay (ПриватБанк): підпис, кнопка оплати, перевірка сповіщення й запит стану.
//
// Документація: https://www.liqpay.ua/doc/api/internet_acquiring/checkout, https://www.liqpay.ua/doc/api/callback
//   data      = base64(JSON параметрів)
//   signature = base64(hash(private_key + data + private_key))
// Текст документації (12.2026) називає hash = SHA3-256 і версію API 7, а приклади коду там само ще використовують SHA-1.
// Тому: підписуємо SHA3-256 (або SHA-1, якщо задано LIQPAY_SIGN=sha1), а підпис сповіщення приймаємо в будь-якому з двох
// (обидва рахуються з приватним ключем, підробити жоден без ключа не можна).
//
// SHA3-256 немає у WebCrypto, тому тут власна реалізація Keccak-f[1600] (перевірена на тестових векторах FIPS 202).

const enc = new TextEncoder();

// ---------- SHA3-256 ----------
const RC: [number, number][] = [
  [0x00000001, 0x00000000], [0x00008082, 0x00000000], [0x0000808a, 0x80000000], [0x80008000, 0x80000000],
  [0x0000808b, 0x00000000], [0x80000001, 0x00000000], [0x80008081, 0x80000000], [0x00008009, 0x80000000],
  [0x0000008a, 0x00000000], [0x00000088, 0x00000000], [0x80008009, 0x00000000], [0x8000000a, 0x00000000],
  [0x8000808b, 0x00000000], [0x0000008b, 0x80000000], [0x00008089, 0x80000000], [0x00008003, 0x80000000],
  [0x00008002, 0x80000000], [0x00000080, 0x80000000], [0x0000800a, 0x00000000], [0x8000000a, 0x80000000],
  [0x80008081, 0x80000000], [0x00008080, 0x80000000], [0x80000001, 0x00000000], [0x80008008, 0x80000000],
];
// Зсуви ρ і перестановка π для позиції x + 5y.
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function keccakF(lo: Uint32Array, hi: Uint32Array) {
  const cl = new Uint32Array(5), ch = new Uint32Array(5), bl = new Uint32Array(25), bh = new Uint32Array(25);
  for (let r = 0; r < 24; r++) {
    // θ
    for (let x = 0; x < 5; x++) {
      cl[x] = lo[x] ^ lo[x + 5] ^ lo[x + 10] ^ lo[x + 15] ^ lo[x + 20];
      ch[x] = hi[x] ^ hi[x + 5] ^ hi[x + 10] ^ hi[x + 15] ^ hi[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const pl = cl[(x + 1) % 5], ph = ch[(x + 1) % 5];
      const dl = cl[(x + 4) % 5] ^ ((pl << 1) | (ph >>> 31));
      const dh = ch[(x + 4) % 5] ^ ((ph << 1) | (pl >>> 31));
      for (let y = 0; y < 25; y += 5) { lo[x + y] ^= dl; hi[x + y] ^= dh; }
    }
    // ρ і π
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
      const i = x + 5 * y, n = ROT[i], l = lo[i], h = hi[i];
      let rl: number, rh: number;
      if (n === 0) { rl = l; rh = h; }
      else if (n < 32) { rl = (l << n) | (h >>> (32 - n)); rh = (h << n) | (l >>> (32 - n)); }
      else if (n === 32) { rl = h; rh = l; }
      else { const m = n - 32; rl = (h << m) | (l >>> (32 - m)); rh = (l << m) | (h >>> (32 - m)); }
      const j = y + 5 * ((2 * x + 3 * y) % 5);
      bl[j] = rl; bh[j] = rh;
    }
    // χ
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) {
      lo[x + y] = bl[x + y] ^ (~bl[((x + 1) % 5) + y] & bl[((x + 2) % 5) + y]);
      hi[x + y] = bh[x + y] ^ (~bh[((x + 1) % 5) + y] & bh[((x + 2) % 5) + y]);
    }
    // ι
    lo[0] ^= RC[r][0]; hi[0] ^= RC[r][1];
  }
}

export function sha3_256(input: Uint8Array): Uint8Array {
  const rate = 136; // байт для SHA3-256
  const len = input.length;
  const padded = new Uint8Array((Math.floor(len / rate) + 1) * rate);
  padded.set(input);
  padded[len] ^= 0x06;
  padded[padded.length - 1] ^= 0x80;
  const lo = new Uint32Array(25), hi = new Uint32Array(25);
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      const p = off + i * 8;
      lo[i] ^= padded[p] | (padded[p + 1] << 8) | (padded[p + 2] << 16) | (padded[p + 3] << 24);
      hi[i] ^= padded[p + 4] | (padded[p + 5] << 8) | (padded[p + 6] << 16) | (padded[p + 7] << 24);
    }
    keccakF(lo, hi);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    for (let b = 0; b < 4; b++) { out[i * 8 + b] = (lo[i] >>> (8 * b)) & 0xff; out[i * 8 + 4 + b] = (hi[i] >>> (8 * b)) & 0xff; }
  }
  return out;
}

// ---------- base64 ----------
const toB64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
export const b64json = (o: unknown) => toB64(enc.encode(JSON.stringify(o)));
export function fromB64json<T = Record<string, unknown>>(data: string): T | null {
  try { const bin = atob(data); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as T; }
  catch { return null; }
}

// ---------- Підпис ----------
export type LiqpayAlgo = 'sha3-256' | 'sha1';

export async function liqpaySign(privateKey: string, data: string, algo: LiqpayAlgo = 'sha3-256'): Promise<string> {
  const bytes = enc.encode(privateKey + data + privateKey);
  if (algo === 'sha1') return toB64(new Uint8Array(await crypto.subtle.digest('SHA-1', bytes)));
  return toB64(sha3_256(bytes));
}

/** Порівняння без витоку за часом. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Підпис від LiqPay справжній: збігається з SHA3-256 або SHA-1 від нашого приватного ключа. */
export async function liqpayVerify(privateKey: string, data: string, signature: string): Promise<boolean> {
  if (!privateKey || !data || !signature) return false;
  for (const algo of ['sha3-256', 'sha1'] as const) if (same(await liqpaySign(privateKey, data, algo), signature)) return true;
  return false;
}

export interface LiqpayKeys { LIQPAY_PUBLIC_KEY?: string; LIQPAY_PRIVATE_KEY?: string; LIQPAY_SIGN?: string }
const algoOf = (env: LiqpayKeys): LiqpayAlgo => (env.LIQPAY_SIGN === 'sha1' ? 'sha1' : 'sha3-256');
const VERSION = 7; // «Версія API. Поточне значення — 7» (документація LiqPay, 12.2026)

/** Поля форми для https://www.liqpay.ua/api/3/checkout (POST data + signature). */
export async function liqpayCheckout(env: LiqpayKeys, p: {
  orderId: string; amount: number; description: string; resultUrl: string; serverUrl: string; lang: 'uk' | 'en'; expiresHours?: number;
}) {
  const params: Record<string, unknown> = {
    version: VERSION, public_key: env.LIQPAY_PUBLIC_KEY, action: 'pay',
    amount: p.amount, currency: 'UAH', description: p.description.slice(0, 250), order_id: p.orderId,
    result_url: p.resultUrl, server_url: p.serverUrl, language: p.lang === 'en' ? 'en' : 'uk',
  };
  if (p.expiresHours) params.expired_date = new Date(Date.now() + p.expiresHours * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
  const data = b64json(params);
  return { method: 'POST' as const, url: 'https://www.liqpay.ua/api/3/checkout', fields: { data, signature: await liqpaySign(env.LIQPAY_PRIVATE_KEY!, data, algoOf(env)) } };
}

export interface LiqpayPayment { status?: string; order_id?: string; amount?: number | string; currency?: string; public_key?: string; payment_id?: number; err_code?: string; err_description?: string }

/** Розібрати сповіщення server_url (POST data, signature). null — підпис не збігся або дані биті. */
export async function liqpayCallback(env: LiqpayKeys, form: { data?: string | null; signature?: string | null }): Promise<LiqpayPayment | null> {
  const data = String(form.data ?? ''), signature = String(form.signature ?? '');
  if (!await liqpayVerify(env.LIQPAY_PRIVATE_KEY ?? '', data, signature)) return null;
  const p = fromB64json<LiqpayPayment>(data);
  if (!p) return null;
  if (p.public_key && env.LIQPAY_PUBLIC_KEY && p.public_key !== env.LIQPAY_PUBLIC_KEY) return null;
  return p;
}

/** Запит стану платежу напряму в LiqPay (action=status). */
export async function liqpayStatus(env: LiqpayKeys, orderId: string): Promise<LiqpayPayment> {
  const data = b64json({ action: 'status', version: VERSION, public_key: env.LIQPAY_PUBLIC_KEY, order_id: orderId });
  const body = new URLSearchParams({ data, signature: await liqpaySign(env.LIQPAY_PRIVATE_KEY!, data, algoOf(env)) });
  const r = await fetch('https://www.liqpay.ua/api/request', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
  return await r.json() as LiqpayPayment;
}

/** Оплачено: success (або sandbox — тестовий режим магазину в кабінеті LiqPay), та сама сума в гривнях. */
export const liqpayPaid = (p: LiqpayPayment | null, total: number) =>
  !!p && (p.status === 'success' || p.status === 'sandbox') && (p.currency ?? 'UAH') === 'UAH' && Math.abs(Number(p.amount) - total) < 0.005;
