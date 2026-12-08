// @ts-check
import { defineConfig } from 'astro/config';

// Статичний сайт: Astro збирає HTML у dist/, Cloudflare Worker віддає його як assets.
// Коли дійдемо до LMS, сюди додається адаптер @astrojs/cloudflare (див. README).
export default defineConfig({
  site: 'https://shenadji.com',
  trailingSlash: 'ignore',
  i18n: {
    locales: ['uk', 'en'],
    defaultLocale: 'uk',
    routing: { prefixDefaultLocale: false },
  },
});
