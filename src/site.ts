// Загальні налаштування сайту. Тут вмикаються й вимикаються блоки, поки немає даних.

/** true: просити пошуковики не індексувати (meta robots на всіх сторінках).
 *  З підключенням shenadji.com вимкнено, сайт відкритий для індексації. */
export const NOINDEX = false;

/** Telegram-боти (рішення Юрія 09.12.2026): окремий бот для кожного типу замовлень.
 *  bazi — розбір карти Бацзи; tea — чай і чайні церемонії; leads — усі інші заявки (приходять Шені в особисті).
 *  Ботів для чаю й заявок ще немає: поки вони ведуть на бот Бацзи. Коли з'являться, змінити тут один рядок. */
export const BOTS = {
  bazi: 'https://t.me/shenateabadzibot',
  tea: 'https://t.me/shenateabadzibot', // TODO: окремий бот для чаю
  leads: 'https://t.me/shenateabadzibot', // TODO: новий бот заявок (підтримка ?start=тема)
};

/** Посилання в бот з міткою, звідки прийшла людина і з якою темою: ?start=site_<блок>_<тема>.
 *  Бот (і далі Крістофер) розбирає мітку й передає Шені позначку джерела. Telegram дозволяє до 64 символів [A-Za-z0-9_-].
 *  Приклади: site_hero, site_prog_individual, site_req_anxiety, site_shop_tea. Повний список міток: README.md. */
export function botLink(bot: keyof typeof BOTS, ...parts: string[]): string {
  const payload = ['site', ...parts].join('_').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return `${BOTS[bot]}?start=${payload}`;
}

/** Основна кнопка «Записатися» на сайті веде в бот заявок. */
export const BOT_URL = BOTS.leads;
export const BOT_HANDLE = '@shenateabadzibot';

export const SOCIAL = {
  instagram: 'https://www.instagram.com/master.shena/',
  tiktok: 'https://www.tiktok.com/@master.shena',
  youtube: 'https://www.youtube.com/channel/UCvNntb0ws3ThWPnylXzE8yQ',
  telegramBot: BOT_URL,
  /** Telegram-канал Шени (той самий @username, що й змінна BLOG_CHANNEL у Cloudflare). Порожньо: канал не показуємо. */
  telegramChannel: 'https://t.me/mastershenachannel',
  /** Англійський канал (змінна BLOG_CHANNEL_EN у Cloudflare). Порожньо: англійська версія сайту веде на український. */
  telegramChannelEn: 'https://t.me/mastershenaenglish',
};

/** Telegram-канал Шени мовою сторінки. */
export const channelFor = (lang: string) => (lang === 'en' && SOCIAL.telegramChannelEn) || SOCIAL.telegramChannel;

/** Блоки, для яких ще немає рішень чи даних. Увімкнути, коли Юрій погодить. */
export const FEATURES = {
  /** Смуга-оголошення про набір на ретрит (потрібні дата й кількість місць). */
  announce: false,
  /** Членство «Коло Шени» (рішення ще не прийняте). */
  membership: false,
  /** Календар подій (потрібні дати). */
  events: false,
};

/** Майбутні розділи. Шляхи зарезервовані, щоб не зайняти їх іншим. */
export const RESERVED_PATHS = {
  lms: '/learn', // кабінет навчання (LMS), worker/learn.ts
};
