import type { Lang } from './utils';

// Спільні підписи: меню, кнопки, футер. Тексти головної в home.ts.
export const ui = {
  uk: {
    'site.title': 'Шена Джи · Майстер Шена',
    'site.description':
      'Шена Джи, духовна наставниця. Медитація, дихальні практики, тілесна робота, розбір карти Бацзи й навчальні програми. Онлайн і офлайн.',
    'nav.label': 'Головне меню',
    'nav.programs': 'Програми',
    'nav.about': 'Про Шену',
    'nav.neurocompass': 'Нейрокомпас',
    'nav.blog': 'Блог',
    'nav.shop': 'Магазин',
    'nav.faq': 'Питання',
    'cta.book': 'Записатися на консультацію',
    'cta.bookShort': 'Записатися',
    'cta.bot': 'Написати Шені',
    'lang.switch': 'English',
    'lang.switchShort': 'EN',
    'footer.about':
      'Шена Джи, духовна наставниця, майстриня стану й практик усвідомленості. Онлайн і офлайн.',
    'footer.programs': 'Програми',
    'footer.shena': 'Шена',
    'footer.shop': 'Магазин',
    'footer.social': 'Соцмережі',
    'footer.ethics': 'Етика',
    'footer.legal': '© 2026 Shena Dji · shenadji.com',
    'soon': 'Скоро',
    'price.placeholder': '[ ціна ]',
    '404.title': 'Сторінку не знайдено',
    '404.text': 'Можливо, її перенесли під час оновлення сайту. Поверніться на головну.',
    '404.home': 'На головну',
  },
  en: {
    'site.title': 'Shena Dji · Master Shena',
    'site.description':
      'Shena Dji, spiritual mentor. Meditation, breathwork, body work, BaZi chart readings and learning programs. Online and in person.',
    'nav.label': 'Main menu',
    'nav.programs': 'Programs',
    'nav.about': 'About Shena',
    'nav.neurocompass': 'Neurocompass',
    'nav.blog': 'Blog',
    'nav.shop': 'Shop',
    'nav.faq': 'FAQ',
    'cta.book': 'Book a consultation',
    'cta.bookShort': 'Book',
    'cta.bot': 'Write to Shena',
    'lang.switch': 'Українська',
    'lang.switchShort': 'UA',
    'footer.about':
      'Shena Dji, spiritual mentor, master of inner state and mindfulness practitioner. Online and in person.',
    'footer.programs': 'Programs',
    'footer.shena': 'Shena',
    'footer.shop': 'Shop',
    'footer.social': 'Social',
    'footer.ethics': 'Ethics',
    'footer.legal': '© 2026 Shena Dji · shenadji.com',
    'soon': 'Coming soon',
    'price.placeholder': '[ price ]',
    '404.title': 'Page not found',
    '404.text': 'It may have moved while the site was being updated. Head back to the home page.',
    '404.home': 'Home page',
  },
} as const;

export type UiKey = keyof (typeof ui)['uk'];

export function t(lang: Lang) {
  return (key: UiKey): string => ui[lang][key] ?? ui.uk[key];
}
