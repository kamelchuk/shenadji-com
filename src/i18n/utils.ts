export const LOCALES = ['uk', 'en'] as const;
export type Lang = (typeof LOCALES)[number];
export const DEFAULT_LANG: Lang = 'uk';

export function getLang(url: URL): Lang {
  const first = url.pathname.split('/')[1];
  return first === 'en' ? 'en' : 'uk';
}

/** Шлях з урахуванням мови: localize('/neurocompass', 'en') → '/en/neurocompass'. */
export function localize(path: string, lang: Lang): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (lang === DEFAULT_LANG) return clean;
  return clean === '/' ? '/en/' : `/en${clean}`;
}

/** Відповідник поточної сторінки іншою мовою (для перемикача мов). */
export function switchLang(url: URL, to: Lang): string {
  const parts = url.pathname.replace(/^\/en(\/|$)/, '/');
  return localize(parts || '/', to);
}

/** Шляхи, що відрізняються між мовами (slug-и). */
export const PATHS = {
  neurocompass: { uk: '/neurocompass', en: '/neurocompass' },
  runes: { uk: '/programs/24-runy', en: '/programs/24-runes' },
  meditations: { uk: '/meditations', en: '/meditations' },
} as const;

export function pathFor(key: keyof typeof PATHS, lang: Lang): string {
  return localize(PATHS[key][lang], lang);
}
