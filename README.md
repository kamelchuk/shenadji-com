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
| Нейрокомпас | `/neurocompass` | `/en/neurocompass` | лендінг колоди; кнопки замовлення відкривають форму магазину |
| Магазин | `/shop` | `/en/shop` | каталог з D1, адмінка `/admin` (або прихована `/k/<ADMIN_PATH>`) |
| 24 руни | `/programs/24-runy` | `/en/programs/24-runes` | заглушка «скоро» |
| Кабінет навчання (LMS) | `/learn` | — | курс «Шлях 24 рун», вхід за логіном (пошта) і паролем, адмінка «Учні» |

Блоки без даних вимикаються в `FEATURES` (`src/site.ts`): смуга-оголошення про ретрит, членство «Коло Шени», календар подій.

Плейсхолдери `[ ціна ]`, `[ N ]`, `[ дата ]` в `src/i18n/home.ts` замінити, коли будуть дані.

## Кабінет навчання (LMS)

`/learn` — кабінет учениці, `/learn/<курс>` — сторінка курсу з прогресом і темпом, `/learn/<курс>/<урок>` — урок.

- Уроки: `src/content/learn/<курс>/NN-<slug>.md` (NN — порядок). Курс «Шлях 24 рун» перенесено з трьох PDF скриптом `tools/course-pdf/` (`pdftotext -layout`, далі `build.py <тека>`). Практика «Сім днів» і питання щоденника лежать у frontmatter (`days`, `questions`), у тексті на їхньому місці `<div data-days>` / `<div data-journal>`.
- Опис курсу, модулі, безкоштовні уроки й темп по тижнях: `src/data/courses.ts`.
- Доступ: Worker (`worker/learn.ts`) пропускає `/learn/*` через себе (`run_worker_first`) і віддає урок лише учасниці курсу; безкоштовні уроки відкриті всім.
- Вхід: логін (пошта) і пароль. Пароль генерується, коли відкривається доступ (вручну в адмінці «Учні» або після оплати товару типу «курс»), і йде ученицям листом (потрібна Cloudflare Email Sending; без неї адмінка показує пароль, щоб переслати вручну). Ученицю можна змінити пароль у кабінеті, Шена може створити новий в адмінці. Щоденник учениці видно в адмінці.
- Прогрес, позначки днів і відповіді щоденника — у D1 (та сама база, що й магазин), таблиці `lms_*` створюються самі. Щоденник бачить лише учениця.
- На прев'ю гілок `LMS_DEMO=1` (`wrangler.jsonc` → `previews.vars`): усе відкрито без входу, прогрес у localStorage.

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

## Магазин і адмінка

Сторінка `/shop` (EN `/en/shop`), блок на головній (перші 4 товари), вікно товару і форма замовлення на будь-якій сторінці.
Кнопки: `data-product-open="<id>"` відкриває вікно товару, `data-shop-buy="<id>"` одразу форму замовлення.

| Що | Де |
|---|---|
| Тип товару, стартовий каталог, ціни зі знижкою | `src/data/shop.ts` |
| Тексти UA/EN | `src/i18n/shop.ts` |
| Картка товару (одна розмітка для збірки й браузера) | `src/scripts/shop-render.ts` |
| Вікно товару, форма, Нова Пошта, перехід до оплати | `src/components/ShopDialogs.astro`, `src/scripts/shop.ts` |
| Сторінка після оплати | `/shop/thanks` (`src/components/ShopThanks.astro`) |
| Сервер: каталог, замовлення, оплата, НП, е-книги | `worker/shop.ts` |
| Адмінка: сторінка і API | `/admin` або `/k/<ADMIN_PATH>` (`src/pages/admin.astro`, `src/scripts/admin.ts`, `worker/admin-gate.ts`), `worker/admin.ts` |

**Дані.** Товари й замовлення в D1 (`DB`), фото й файли е-книг у R2 (`FILES`). Cloudflare створює обидва ресурси сам під час
першого деплою; таблиці створює Worker, а порожній каталог заповнює товарами з `SEED`. Статичний HTML показує `SEED`,
а браузер одразу підтягує живий каталог з `/api/shop/products`.

**Замовлення.** До товару пропонуються 3 інші (обрані в адмінці або наступні «по колу»), людина додає їх галочкою.
Ціну рахує сервер. Знижки військовим і ветеранам у магазині немає (вона лише на послуги). Номер замовлення `SD-1001`…
Шені приходить Telegram, рядок у Таблицю й лист: для оплати при отриманні одразу, для онлайн-оплати після оплати.

**Оплата** (секрети тип Secret у Workers → shenadji-com → Settings → Variables and Secrets):
- WayForPay: `WFP_MERCHANT` (Merchant login), `WFP_SECRET` (Merchant secret key); домен магазину в кабінеті WayForPay — `shenadji.com`.
- monobank еквайринг: `MONO_TOKEN` (токен з web.monobank.ua).
- Без жодного з них форма пропонує «Посилання на оплату від Шени»; накладений платіж Нової Пошти є завжди для фізичних товарів.
- Підтвердження оплати: WayForPay `serviceUrl` → `/api/shop/wayforpay` (підпис HMAC-MD5), monobank webhook → `/api/shop/monobank`
  (стан перевіряється запитом до API), плюс перевірка на сторінці `/shop/thanks`.

**Е-книги.** У товарі з типом «Е-книга» в адмінці завантажується файл. Після оплати він іде покупцю листом
(до 3,5 МБ вкладенням, більший посиланням) і доступний на `/shop/thanks`. Потрібна пошта сайту (Email → Email Sending для shenadji.com).

**Нова Пошта.** Пошук міст і відділень через `/api/np/*`. Ключ `NP_API_KEY` за бажанням. Якщо API недоступне, форма просить написати місто й відділення текстом.

**Вхід в адмінку.** Найпростіше: Secret `ADMIN_PASSWORD`. Надійніше: Cloudflare Access (Zero Trust → Access → Applications →
Self-hosted, шляхи `shenadji.com/admin` і `shenadji.com/api/admin`, політика з email) і змінні `ACCESS_TEAM_DOMAIN`,
`ACCESS_AUD`, `ADMIN_EMAILS`. Без жодного адмінка закрита.

**Прихована адреса адмінки (ADMIN_PATH).** Репозиторій публічний, тож адресу `/admin` знає кожен. Щоб сторінка адмінки
відкривалася лише за секретною адресою, задайте Secret `ADMIN_PATH` (щонайменше 16 символів; літери, цифри, `-` і `_`,
придумати самому, напр. `openssl rand -hex 16`). Значення живе лише в Cloudflare, у коді й git його немає.
- `ADMIN_PATH` не задано: усе як раніше, сторінка на `/admin`.
- `ADMIN_PATH` задано: сторінка лише на `https://shenadji.com/k/<ADMIN_PATH>`, а `/admin` віддає звичайну сторінку 404.
  API лишається на `/api/admin/*` з тим самим входом (Access або `ADMIN_PASSWORD`).

Як увімкнути:
1. Злити гілку з цією зміною в main (Cloudflare сам перезбере й викладе сайт; до кроку 2 усе працює як раніше).
2. Cloudflare → Workers & Pages → shenadji-com → Settings → Variables and Secrets → Add → тип **Secret**,
   назва `ADMIN_PATH`, значення — ваш секрет → Deploy (або `npx wrangler secret put ADMIN_PATH`).
3. Якщо вхід через Cloudflare Access: Zero Trust → Access → Applications → застосунок адмінки → у шляхах замінити
   `shenadji.com/admin` на `shenadji.com/k/<ADMIN_PATH>`; `shenadji.com/api/admin` лишити. Інакше сторінка відкриється,
   а запити до API не пройдуть, доки браузер не увійде через Access.
4. Перевірити: `https://shenadji.com/admin` дає 404, `https://shenadji.com/k/<ADMIN_PATH>` відкриває адмінку.

Змінити секрет: нове значення `ADMIN_PATH` (і новий шлях в Access). Повернути `/admin`: видалити `ADMIN_PATH` (і повернути шлях в Access).

Локально: `npm run build && npx wrangler dev --local` з `.dev.vars` (`ADMIN_PASSWORD=...`, тестовий WayForPay `test_merch_n1`).

## Бот блогу (Telegram)

Шена і Юрій надсилають окремому боту посилання на пост Instagram або текст і фото (можна альбомом чи пересланим повідомленням).
Бот (worker/blogbot.ts) готує назву до 40 знаків, анонс 120–160 знаків і текст українською (пости іншими мовами перекладає Workers AI,
українські лишає як є, лише без хештегів), показує попередній перегляд з кнопками «Опублікувати», «Назва», «Анонс», «Текст»,
«Інший варіант назви», «Скасувати». Після «Опублікувати» робить один коміт у main:
`src/content/blog/<slug>.md` (title, excerpt, date, cover, images, instagram, lang), англійську версію `<slug>.en.md` (переклад Workers AI) і фото `src/assets/blog/<slug>/NN.jpg`.
Cloudflare перезбирає сайт, пост з'являється на /blog за 2–3 хвилини.

Instagram часто не віддає пости серверам Cloudflare. Тоді бот запам'ятовує посилання і просить переслати текст і фото.

Налаштування (один раз):
1. @BotFather → /newbot → токен.
2. Cloudflare → Workers → shenadji-com → Settings → Variables and Secrets, тип **Secret**:
   `BLOG_BOT_TOKEN` (токен), `BLOG_BOT_USERS` (Telegram id через кому; бот показує id у відповідь на будь-яке повідомлення),
   `GITHUB_TOKEN` (fine-grained token: лише репозиторій kamelchuk/shenadji-com, Contents: Read and write).
3. Відкрити https://shenadji.com/api/blogbot/setup — реєструє webhook і меню бота, показує, чого бракує.

### Статті в Telegram-канал Шени

Бот блогу публікує статті й у канал (worker/channel.ts). Налаштування:
1. Додати бота блогу адміністратором каналу з правом «Публікувати повідомлення».
2. Змінна `BLOG_CHANNEL` = @username каналу (у `wrangler.jsonc` → vars і previews.vars) і те саме в `src/site.ts` → `SOCIAL.telegramChannel` (повне посилання https://t.me/...).
3. У боті команда `/kanal`: «Показати наступну мені» (тест), «Опублікувати 1 зараз», «Залити всі тихо» (по 5 щохвилини без звуку, потім режим «Лише нові статті»), «Вимкнути».

Англійський канал (`BLOG_CHANNEL_EN`, `SOCIAL.telegramChannelEn`): статті з `/en/blog/telegram.json` (архів доливається сам по 5 на хвилину без звуку), а власні пости Шени з українського каналу бот перекладає й публікує туди (worker/mirror.ts). Після зміни webhook відкрити `/api/blogbot/setup` ще раз.

Стрічка статей для каналу: `/blog/telegram.json` (src/pages/blog/telegram.json.ts). Що вже в каналі, бот пам'ятає в D1 (`blog_channel`), дублів немає. Cron щохвилини (`triggers` у wrangler.jsonc). Під статтею на сайті посилання `/api/tg/<slug>` веде на її пост у каналі.
