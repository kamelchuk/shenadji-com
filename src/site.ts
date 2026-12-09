// Загальні налаштування сайту. Тут вмикаються й вимикаються блоки, поки немає даних.

/** true: просити пошуковики не індексувати (meta robots на всіх сторінках).
 *  З підключенням shenadji.com вимкнено, сайт відкритий для індексації. */
export const NOINDEX = false;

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
