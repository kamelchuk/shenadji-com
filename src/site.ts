// Загальні налаштування сайту. Тут вмикаються й вимикаються блоки, поки немає даних.

/** Поки сайт на прев'ю *.workers.dev: true. Перед підключенням shenadji.com поставити false
 *  і прибрати public/_headers та Disallow у public/robots.txt. */
export const NOINDEX = true;

export const BOT_URL = 'https://t.me/shenateabadzibot';
export const BOT_HANDLE = '@shenateabadzibot';

export const SOCIAL = {
  instagram: 'https://www.instagram.com/master.shena/',
  tiktok: 'https://www.tiktok.com/@master.shena',
  youtube: 'https://www.youtube.com/channel/UCvNntb0ws3ThWPnylXzE8yQ',
  telegramBot: BOT_URL,
};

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
  lms: '/learn', // власна LMS, зараз не будуємо
};
