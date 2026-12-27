// Прихована адреса сторінки адмінки. Секретний шлях задається змінною ADMIN_PATH (Cloudflare → Workers →
// shenadji-com → Settings → Variables and Secrets, тип Secret) і в коді та git ніде не записаний.
// - ADMIN_PATH не задано (або коротший за 16 символів): усе як раніше, сторінка відкривається на /admin.
// - ADMIN_PATH задано: сторінка відкривається лише на /k/<ADMIN_PATH>, а /admin, /admin/ і /admin/index.html
//   віддають звичайну сторінку «не знайдено». Будь-що інше під /k/ — теж «не знайдено».
// API /api/admin/* лишається на місці: вхід (Cloudflare Access або ADMIN_PASSWORD) перевіряє worker/admin.ts.
// Шляхи /admin і /k/* ідуть через Worker завдяки run_worker_first у wrangler.jsonc.

interface GateEnv {
  ASSETS: { fetch(req: Request | URL | string): Promise<Response> };
  ADMIN_PATH?: string;
}

const HIDE: Record<string, string> = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };

export const hiddenPathSet = (env: GateEnv) => typeof env.ADMIN_PATH === 'string' && env.ADMIN_PATH.length >= 16;

export const isOldAdmin = (path: string) => path === '/admin' || path.startsWith('/admin/');
export const isHiddenPrefix = (path: string) => path === '/k' || path.startsWith('/k/');

async function sameText(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

/** Та сама сторінка «не знайдено», що й для будь-якої відсутньої адреси сайту, зі статусом 404. */
export async function notFound(req: Request, env: GateEnv): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL('/404', req.url));
  const body = page.ok ? page.body : 'Not found';
  return new Response(body, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', ...HIDE } });
}

async function serveAdmin(req: Request, env: GateEnv): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL('/admin/', req.url));
  if (!page.ok) return notFound(req, env);
  const headers = new Headers(page.headers);
  for (const [k, v] of Object.entries(HIDE)) headers.set(k, v);
  headers.delete('etag'); headers.delete('last-modified');
  return new Response(req.method === 'HEAD' ? null : page.body, { status: 200, headers });
}

/** /admin...: без ADMIN_PATH — як раніше (статична сторінка), з ним — 404. */
export async function gateOldAdmin(req: Request, env: GateEnv): Promise<Response> {
  return hiddenPathSet(env) ? notFound(req, env) : env.ASSETS.fetch(req);
}

/** /k/<ADMIN_PATH> (зі слешем у кінці чи без) — сторінка адмінки; решта під /k/ — 404. */
export async function gateHidden(req: Request, env: GateEnv, url: URL): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(req, env);
  if (!hiddenPathSet(env)) return notFound(req, env);
  const m = url.pathname.match(/^\/k\/([^/]+)\/?$/);
  let token = '';
  try { token = m ? decodeURIComponent(m[1]) : ''; } catch { token = ''; }
  return token && await sameText(token, env.ADMIN_PATH!) ? serveAdmin(req, env) : notFound(req, env);
}
