// Cloudflare Turnstile для форм сайту (заявки, замовлення).
// Ключ береться з Worker (/api/turnstile): поки в Cloudflare не задано TURNSTILE_SITEKEY і TURNSTILE_SECRET,
// захист вимкнено і форми надсилаються як раніше. Перевірка зазвичай непомітна; якщо Cloudflare сумнівається,
// у формі з'являється галочка «Я людина».
interface Turnstile {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }

let siteKey: Promise<string | null> | null = null;
let script: Promise<void> | null = null;

const loadScript = () => (script ??= new Promise<void>((resolve, reject) => {
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  s.onload = () => resolve();
  s.onerror = () => { script = null; reject(new Error('turnstile load')); };
  document.head.append(s);
}));

/** Токен Turnstile для однієї відправки форми (або undefined, якщо захист вимкнено). */
export async function captchaToken(form: HTMLElement): Promise<string | undefined> {
  siteKey ??= fetch('/api/turnstile').then((r) => r.json()).then((o: { sitekey?: string | null }) => o.sitekey || null).catch(() => { siteKey = null; return null; });
  const key = await siteKey;
  if (!key) return undefined;
  try { await loadScript(); } catch { return undefined; }
  const ts = window.turnstile;
  if (!ts) return undefined;
  const box = document.createElement('div');
  box.className = 'ts-box';
  form.querySelector('button[type="submit"]')?.before(box) ?? form.append(box);
  return new Promise<string | undefined>((resolve) => {
    let id = '';
    const done = (t?: string) => { resolve(t); setTimeout(() => { try { ts.remove(id); } catch { /* */ } box.remove(); }, 0); };
    id = ts.render(box, {
      sitekey: key, appearance: 'interaction-only', language: document.documentElement.lang === 'en' ? 'en' : 'uk',
      callback: (t: string) => done(t), 'error-callback': () => done(), 'expired-callback': () => done(), 'timeout-callback': () => done(),
    });
  });
}
