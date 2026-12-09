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

Блоки без даних вимикаються в `FEATURES` (`src/site.ts`): смуга-оголошення про ретрит, членство «Коло Шени», календар подій.

Плейсхолдери `[ ціна ]`, `[ N ]`, `[ дата ]` в `src/i18n/home.ts` замінити, коли будуть дані.

## LMS (план, не зараз)

Власна LMS житиме на `/learn`. Тоді додамо адаптер `@astrojs/cloudflare`, D1 для курсів і прогресу, вхід за email. Статичні сторінки при цьому лишаються статичними.

## Архів старого сайту

Повна копія shenadji.com з Weblium (08.12.2026): тексти, фото, HTML. Лежить у файлах проєкту: `shena-sajt/archive-shenadji-2026-12-08/`.

## Анімації головної

Версія «Магія» (обрана 09.12.2026). `src/scripts/motion.ts` + `src/styles/home-motion.css`, без бібліотек; параметри руху ті самі, що на /neurocompass. Атрибути в `Home.astro`: `data-reveal` (поява блоку), `data-stagger` (діти з'являються по черзі), `data-parallax="0.2"` (шар паралаксу), `data-parallax-img` (фото всередині рамки), `data-count` (лічильник). З увімкненим «зменшити рух» анімацій немає, усе видно одразу.

Зображення в `src/assets/magic/`: hero, смуга з морем і чаша згенеровані з оригінальних фото Шени (обличчя не змінювали); фото з пером — оригінал лише з кольоровою обробкою. Оригінали й опис: project-files `shena-sajt/generated-2026-12-09/`.

## Telegram-боти й мітки заявок

`src/site.ts` → `BOTS`: `bazi` (@shenateabadzibot, розбір карти Бацзи), `tea` (чай), `leads` (усі інші заявки). Поки ботів для чаю й заявок немає, усі три ведуть на @shenateabadzibot.

Кожна кнопка відкриває бот з міткою `?start=site_<блок>_<тема>` через `botLink()`, щоб заявка прийшла Шені з позначкою, звідки вона. Для англійської версії до мітки додається `_en` (напр. `site_hero_en`). Мітки:

| Мітка | Де кнопка |
|---|---|
| `site_header` | «Записатися» в шапці |
| `site_hero` | головна кнопка першого екрана |
| `site_prog_pick` | «Підібрати формат» |
| `site_prog_<id>` | картка програми: `individual`, `bazi`, `mentoring`, `groups`, `retreat`, `tea` |
| `site_free` | безкоштовна практика |
| `site_shop_<id>` | магазин: `kintsugie`, `kintsugip`, `tea` |
| `site_faq` | «Написати в Telegram-бот» біля FAQ |
| `site_member`, `site_event` | членство й події (блоки поки вимкнені) |
| `site_req_<тема>` | картки «Що вас турбує»: burnout, anxiety, meaning, shadow, worth, conflict, transition, founder |

## Заявки з форм сайту і безкоштовні медитації

Блок «Медитації повернення до тиші» на головній відкриває форму (`src/components/LeadForm.astro`):
ім'я та email обов'язкові, Telegram і телефон за бажанням. Форма шле JSON на `POST /api/lead`,
який обробляє Worker `worker/index.ts`. Після успіху браузер запам'ятовує доступ і веде на
`/meditations` (EN: `/en/meditations`, там 4-та медитація англійською). Відео й тексти: `src/i18n/meditations.ts`.
Сторінка не індексується; без заповненої форми на ній показується та сама форма.

Кожна заявка паралельно йде в три місця (збій одного не зупиняє інших, людина все одно отримує доступ):

| Куди | Що потрібно в Cloudflare (Workers → shenadji-com → Settings → Variables and Secrets) |
|---|---|
| Google Таблиця «Заявки з сайту shenadji.com», аркуш «Заявки» (Диск: # CLAUDE / Shena / shenadji.com) | Нічого: Worker надсилає відповідь у прив'язану Google Форму (`LEAD_FORM_URL` у `wrangler.jsonc`, номери полів `FORM_FIELDS` у `worker/index.ts`). Колонки «Статус» і «Нотатки Шени» заповнює Шена. Apps Script не використовуємо: Google блокує скрипти на акаунті |
| Пошта `LEAD_EMAIL_TO` (у `wrangler.jsonc`) | Домен shenadji.com увімкнений у Email → Email Sending; на безкоштовному плані обидві адреси підтверджені як Destination addresses |
| Telegram Шені (тимчасовий бот сповіщень, поки немає бота заявок / «Крістофера») | Secret `TG_BOT_TOKEN` і `TG_CHAT_ID` |

Канал без налаштувань просто пропускається. Результат кожної заявки видно в Workers → shenadji-com → Logs (`lead home_free {"sheet":"ok",...}`).

### Форма замовлення «Написати Шені» (OrderForm.astro)

Діалог із контактами та вибором формату (src/i18n/order.ts → ORDER_FORMATS). Відкривається будь-якою кнопкою з `data-order-open`:
`data-order-topic` (тема, йде в таблицю), `data-order-format` (id формату, вибраний одразу), `data-lead-source` (мітка джерела).
`href` кнопки лишається запасним шляхом. У колонку «Що хоче» потрапляє «Формат · тема». Зараз форму відкривають «Підібрати формат»
і програми, крім Бацзи та чаю (у них власні боти).
