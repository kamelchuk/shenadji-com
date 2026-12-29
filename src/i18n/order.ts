// Форма замовлення (OrderForm.astro): формати послуг і продуктів і тексти форми.
// id формату передається кнопкою (data-order-format) і на сервер; у таблицю йде українська назва.
// Цей файл імпортує і сайт, і Worker (worker/index.ts), тож тут лише прості дані без залежностей.

export const ORDER_FORMATS = [
  { id: 'session', uk: 'Індивідуальна сесія', en: 'Individual session' },
  { id: 'mentoring', uk: 'Менторство від 3 місяців', en: 'Mentoring (from 3 months)' },
  { id: 'bazi', uk: 'Розбір карти Бацзи', en: 'Bazi chart reading' },
  { id: 'groups', uk: 'Групові практики', en: 'Group practice' },
  { id: 'retreat', uk: 'Ретрит', en: 'Retreat' },
  { id: 'runes', uk: 'Курс «Шлях 24 РУН»', en: 'Course “The Path of 24 RUNES”' },
  { id: 'neurocompass', uk: 'Колода «Нейрокомпас»', en: 'Neurocompass card deck' },
  { id: 'tea', uk: 'Чайна церемонія', en: 'Tea ceremony' },
  { id: 'painting', uk: 'Картина під ваш запит', en: 'A painting made for you' },
  { id: 'kintsugi', uk: 'Книга «Кінцугі»', en: 'Book “Kintsugi”' },
  { id: 'club', uk: 'Коло Шени (підписка)', en: 'Shena’s Circle (membership)' },
  { id: 'event', uk: 'Подія чи зустріч', en: 'Event or meeting' },
  { id: 'meditation', uk: 'Безкоштовні медитації', en: 'Free meditations' },
  { id: 'other', uk: 'Інше / ще не знаю, порадьте', en: 'Something else / not sure yet' },
] as const;

/** Знижка 50% військовим і ветеранам діє лише на ці послуги (Юрій, 09.12.2026); на товари її немає. */
export const VETERAN_FORMATS: readonly string[] = ['session', 'bazi', 'mentoring', 'groups', 'retreat', 'tea'];

export type OrderFormatId = (typeof ORDER_FORMATS)[number]['id'];

export const orderText = {
  uk: {
    eyebrow: 'Заявка',
    title: 'Написати Шені',
    text: 'Залиште контакти й оберіть формат. Шена або її помічник зв’яжеться з вами особисто.',
    topic: 'Тема',
    format: 'Що вас цікавить',
    formatPh: 'Оберіть формат',
    consent: 'Погоджуюся з <a href="/oferta" target="_blank" rel="noopener">умовами оферти</a> і з тим, щоб мої дані використали для зв’язку щодо цієї заявки відповідно до <a href="/privacy" target="_blank" rel="noopener">політики конфіденційності</a>.',
    submit: 'Надіслати заявку',
    doneTitle: 'Дякуємо, заявку отримано',
    doneText: 'Шена зв’яжеться з вами найближчим часом: на email або в Telegram, якщо ви його вказали.',
    doneClose: 'Добре',
  },
  en: {
    eyebrow: 'Request',
    title: 'Write to Shena',
    text: 'Leave your contacts and choose a format. Shena or her assistant will get in touch with you personally.',
    topic: 'Topic',
    format: 'What are you interested in',
    formatPh: 'Choose a format',
    consent: 'I accept the <a href="/en/oferta" target="_blank" rel="noopener">terms</a> and agree that my data may be used to contact me about this request under the <a href="/en/privacy" target="_blank" rel="noopener">privacy policy</a>.',
    submit: 'Send request',
    doneTitle: 'Thank you, we got your request',
    doneText: 'Shena will contact you soon by email, or in Telegram if you left it.',
    doneClose: 'OK',
  },
} as const;
