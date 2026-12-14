// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Статичний сайт: Astro збирає HTML у dist/, Cloudflare Worker віддає його як assets.
// Коли дійдемо до LMS, сюди додається адаптер @astrojs/cloudflare (див. README).
export default defineConfig({
  site: 'https://shenadji.com',
  trailingSlash: 'ignore',
  // sitemap-index.xml для Google (посилання в public/robots.txt). Службові сторінки не включаємо.
  integrations: [
    sitemap({
      filter: (page) => !/\/(admin|learn|shop\/thanks|404)(\/|$)/.test(new URL(page).pathname.replace(/^\/en/, '')),
      i18n: { defaultLocale: 'uk', locales: { uk: 'uk-UA', en: 'en-US' } },
    }),
  ],
  i18n: {
    locales: ['uk', 'en'],
    defaultLocale: 'uk',
    routing: { prefixDefaultLocale: false },
  },
});
