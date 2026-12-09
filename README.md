# shenadji.com

Сайт Шени Джи (Shena Dji, Майстер Шена) на Astro + Cloudflare Workers. Замінює старий сайт на Weblium.

- Прев'ю: https://shenadji-com.kamelchuk-yuriy.workers.dev (noindex)
- Мови: українська (`/`) і англійська (`/en/`)
- Запис і замовлення: Telegram-бот [@shenateabadzibot](https://t.me/shenateabadzibot)

## Запуск

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # збірка в dist/
```

Node 22.23.4 або новіший (`.nvmrc`). Wrangler не стоїть у залежностях: Cloudflare запускає його через `npx` (так `npm ci` не падає на розсинхроні lock-файла).

## Cloudflare

Worker `shenadji-com` (`wrangler.jsonc`) віддає статичний `dist/`.

- Команда збірки: `npm run build`
- Команда деплою: `npx wrangler deploy`

Домен shenadji.com ще НЕ підключено. Перед підключенням:
1. `NOINDEX = false` у `src/site.ts`;
2. прибрати `public/_headers` і `Disallow: /` у `public/robots.txt`.

## Структура

```
src/
  site.ts              налаштування: noindex, бот, соцмережі, увімкнені блоки
  i18n/ui.ts           спільні підписи UA/EN (меню, кнопки, футер)
  i18n/home.ts         тексти головної UA/EN
  i18n/utils.ts        мовні шляхи (localize, pathFor)
  layouts/Base.astro   <head>, хедер, футер, hreflang
  components/          Home, Header, Footer, ComingSoon, Icon
  pages/               index, neurocompass, programs/24-runy, 404
  pages/en/            англійські відповідники
  assets/photos/       фото з архіву старого сайту (Astro стискає у webp)
```

### Що де

| Сторінка | UA | EN | Стан |
|---|---|---|---|
| Головна | `/` | `/en/` | за макетом редизайну |
| Нейрокомпас | `/neurocompass` | `/en/neurocompass` | лендінг колоди; онлайн-оплата ще не підключена, замовлення через бот |
| 24 руни | `/programs/24-runy` | `/en/programs/24-runes` | заглушка «скоро» |
| LMS | `/learn` | `/en/learn` | шлях зарезервовано, не будуємо |
| Версії головної | `/lab`, `/lab/a`, `/lab/b`, `/lab/c` | — | чернетки з анімацією на вибір; після вибору переносимо на `/` і прибираємо |

Блоки без даних вимикаються в `FEATURES` (`src/site.ts`): смуга-оголошення про ретрит, членство «Коло Шени», календар подій.

Плейсхолдери `[ ціна ]`, `[ N ]`, `[ дата ]` в `src/i18n/home.ts` замінити, коли будуть дані.

## LMS (план, не зараз)

Власна LMS житиме на `/learn`. Тоді додамо адаптер `@astrojs/cloudflare`, D1 для курсів і прогресу, вхід за email. Статичні сторінки при цьому лишаються статичними.

## Архів старого сайту

Повна копія shenadji.com з Weblium (08.12.2026): тексти, фото, HTML. Лежить у файлах проєкту: `shena-sajt/archive-shenadji-2026-12-08/`.

## Анімації (версії на /lab)

`src/scripts/motion.ts` + `src/styles/lab.css`, без бібліотек. Атрибути в `Home.astro`: `data-reveal` (поява блоку), `data-stagger` (діти з'являються по черзі), `data-parallax="0.2"` (шар паралаксу), `data-parallax-img` (фото всередині рамки), `data-count` (лічильник). Без скрипта атрибути нічого не роблять, тож головна `/` не змінюється. З увімкненим «зменшити рух» анімацій немає.

Згенеровані зображення для версії C лежать у `src/assets/magic/` (оригінали й опис: project-files `shena-sajt/generated-2026-12-09/`).
