// Курси LMS (/learn). Тексти уроків лежать у src/content/learn/<курс>/NN-<slug>.md,
// тут лише опис курсу, модулів і рекомендований темп. Цей файл читають і сторінки, і Worker (worker/learn.ts).

export interface CourseModule {
  n: number;
  title: string;
  short: string;
  desc: string;
  note?: string;
  glyphs?: string;
  /** Скільки тижнів займає модуль у темпі «РУНА на тиждень». */
  weeks: string;
}

export interface Course {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  /** Лендінг курсу, куди ведемо тих, хто ще не купив. */
  landing: string;
  modules: CourseModule[];
  /** Уроки, відкриті без покупки (slug). Решта лише для учасниць. */
  free: string[];
  /** Рекомендований темп: які уроки на який тиждень від старту (індекс = тиждень). */
  pace: string[][];
}

const RUNE_SLUGS = [
  'fehu', 'uruz', 'turysaz', 'ansuz', 'raido', 'kano', 'hebo', 'vunio',
  'hahalaz', 'nautyz', 'isa', 'yera', 'eivaz', 'pert', 'alhiz', 'soulu',
  'teivaz', 'berkana', 'evaz', 'mannaz', 'lahuz', 'inhuz', 'otala', 'dahaz',
];

export const COURSES: Record<string, Course> = {
  '24-runy': {
    id: '24-runy',
    title: 'Шлях 24 РУН',
    subtitle: 'Дослідження, проживання та зцілення життя',
    author: 'Шена Джи',
    landing: '/programs/24-runy',
    free: ['pryntsypy', 'shcho-take-runa'],
    modules: [
      {
        n: 0, title: 'Вступний модуль', short: 'Вступ', weeks: '2–3 тижні',
        desc: 'Що таке РУНИ, історія, космогонія, РУНИ в людині, паралелі з іншими традиціями і метод проживання.',
      },
      {
        n: 1, title: 'Перший аетт: народження буття', short: 'Перший аетт', weeks: '8 тижнів + тиждень інтеграції', glyphs: 'ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ',
        desc: 'Перший аетт називають аеттом Фрейра і Фрейї. Він описує, як народжується життя: від першої сили (Феху) через тіло (Уруз), межу (Турисаз), слово (Ансуз), шлях (Райдо), вогонь пізнання (Кано), обмін (Гебо) і до радості (Вуньо). Це вісім кроків від «я є» до «мені добре бути серед людей».',
      },
      {
        n: 2, title: 'Другий аетт: закони буття', short: 'Другий аетт', weeks: '8 тижнів + тиждень інтеграції', glyphs: 'ᚺ ᚾ ᛁ ᛃ ᛇ ᛈ ᛉ ᛊ',
        desc: 'Другий аетт називають аеттом Хагалаз (або Хеймдалля). Якщо перший аетт народжував життя, то другий вчить, за якими законами воно існує: криза (Хагалаз), необхідність (Наутиз), зупинка (Іса), цикл (Йера), вісь між світами (Ейваз), доля (Перт), захист (Альгіз) і, нарешті, сонце цілісного «Я» (Соулу). Це аетт випробувань, і саме тому він найглибше зцілює.',
        note: 'РУНИ цього аетту часто називають «важкими». У курсі ми не боїмося їх: це ті самі сили життя, лише вони працюють через межу, паузу і зміну. Якщо під час практики стає важко, зменш її тривалість, більше гуляй, спирайся на близьких. Курс не замінює лікаря і психотерапевта.',
      },
      {
        n: 3, title: 'Третій аетт: форми буття', short: 'Третій аетт', weeks: '8 тижнів + тиждень інтеграції', glyphs: 'ᛏ ᛒ ᛖ ᛗ ᛚ ᛜ ᛟ ᛞ',
        desc: 'Третій аетт називають аеттом Тюра. Сила народилася (перший аетт), пройшла закони й випробування (другий аетт) і тепер втілюється у форми людського життя: честь (Тейваз), материнство (Беркана), партнерство (Еваз), людина і спільнота (Манназ), почуття (Лагуз), зерно (Інгуз), рід (Отала) і світанок нового кола (Дагаз).',
        note: 'У найдавніших написах Отала і Дагаз стоять у різному порядку. У курсі ми йдемо так: Інгуз, Отала, Дагаз. Світанок завершує шлях і відкриває нове коло, яке знову починається з Феху.',
      },
      {
        n: 4, title: 'Завершальний модуль', short: 'Завершення', weeks: '1–2 тижні',
        desc: 'РУНА народження, енергетичний паспорт за датою народження і твоє особисте коло Футарку.',
      },
    ],
    pace: [
      ['pryntsypy', 'shcho-take-runa', 'istoriia-i-kultura', 'tvorennia-svitu'],
      ['runy-v-liudyni', 'sakralni-tradytsii', 'yak-my-pratsiuiemo', 'yak-pratsiuvaty-z-urokamy'],
      ...RUNE_SLUGS.slice(0, 8).map((s) => [s]), ['intehratsiia-1'],
      ...RUNE_SLUGS.slice(8, 16).map((s) => [s]), ['intehratsiia-2'],
      ...RUNE_SLUGS.slice(16, 24).map((s) => [s]), ['zavershennia-shliakhu'],
      ['runa-narodzhennia'],
    ],
  },
};

/** Номер тижня від старту (0 — перший тиждень). */
export function weekIndex(startedAt: string | null | undefined, now = Date.now()): number {
  if (!startedAt) return 0;
  const t = Date.parse(startedAt);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / (7 * 24 * 3600 * 1000)));
}

/** Уроки рекомендованого тижня (на останньому тижні лишається фінал). */
export function paceFor(course: Course, startedAt: string | null | undefined): { week: number; total: number; lessons: string[] } {
  const w = Math.min(weekIndex(startedAt), course.pace.length - 1);
  return { week: w + 1, total: course.pace.length, lessons: course.pace[w] };
}
