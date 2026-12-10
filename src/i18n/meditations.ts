import type { Lang } from './utils';

// Безкоштовні медитації, що відкриваються після форми (блок «free» на головній).
// Відео від Юрія 09.12.2026. EN-версія має 4-ту практику англійською.
// Щоб додати чи замінити відео: змінити id (частина після youtu.be/) і тексти тут.

export interface Practice { id: string; title: string; dur: string; short: string; text: string }

const uk: Practice[] = [
  { id: 'CzEzgXrmFM0', title: 'Медитація Дух', dur: '9:43', short: 'Відновлення й наповнення за 10 хвилин', text: 'Швидка й дуже ефективна практика відновлення, наповнення та повернення до внутрішньої гармонії й балансу. Добре підходить на початок дня або коли бракує сил.' },
  { id: 'Q2l_YBwEWG4', title: 'Медитація Сили', dur: '15:00', short: '«Твоє місце сили»: опора всередині', text: 'Подорож до власного місця сили. Практика допомагає відчути внутрішню опору й повернутися до себе, коли навколо забагато шуму.' },
  { id: 'B6rhEYjl9i8', title: 'Практика Компас', dur: '12:55', short: 'Коли не знаєте, куди далі', text: 'Слухайте, коли розгублені, коли важко, коли застрягли в якихось станах, почуттях чи ситуаціях і не знаєте, куди рухатися далі.' },
];

const en: Practice[] = [
  { id: 'CzEzgXrmFM0', title: 'Spirit Meditation', dur: '9:43', short: 'Restore and refill in 10 minutes · in Ukrainian', text: 'A quick and very effective practice to restore your energy and return to inner harmony and balance. Good for the start of the day or whenever you feel drained. Guided in Ukrainian.' },
  { id: 'Q2l_YBwEWG4', title: 'Strength Meditation', dur: '15:00', short: '“Your place of power” · in Ukrainian', text: 'A journey to your own place of power. The practice helps you feel inner support and come back to yourself when there is too much noise around. Guided in Ukrainian.' },
  { id: 'B6rhEYjl9i8', title: 'Compass Practice', dur: '12:55', short: 'When you don’t know where to go next · in Ukrainian', text: 'Listen when you feel lost, when things are hard, or when you are stuck in a state, a feeling or a situation and don’t know which way to go. Guided in Ukrainian.' },
  { id: 'AzkXJECos3A', title: 'Quantum DAO Meditation', dur: '9:43', short: 'Healing and inner peace · in English', text: 'A meditation of healing and inner peace, guided by Shena in English.' },
];

export const practices: Record<Lang, Practice[]> = { uk, en };

export const meditationsText = {
  uk: {
    form: {
      eyebrow: 'Безкоштовно',
      title: 'Отримати практики',
      text: 'Медитація Дух, Медитація Сили і Практика Компас відкриються одразу після відправки.',
      name: 'Ім’я', namePh: 'Як до вас звертатися',
      email: 'Email', emailPh: 'name@example.com',
      telegram: 'Telegram', telegramPh: '@username',
      phone: 'Телефон', phonePh: '+380',
      optional: 'за бажанням',
      consent: 'Погоджуюся отримувати листи від Шени. Відписатися можна будь-коли. <a href="/privacy" target="_blank" rel="noopener">Політика конфіденційності</a>.',
      veteran: 'Я військовослужбовець чи ветеран',
      veteranNote: 'Знижка 50%',
      submit: 'Відкрити медитації',
      sending: 'Надсилаємо…',
      error: 'Не вдалося надіслати. Перевірте з’єднання і спробуйте ще раз.',
      close: 'Закрити',
    },
    page: {
      title: 'Медитації',
      eyebrow: 'Ваші практики відкрито',
      h1: 'Три практики повернення до тиші',
      hello: 'Дякую, {name}.',
      lead: 'Оберіть практику під свій стан зараз. Збережіть цю сторінку в закладках, щоб повертатися будь-коли.',
      list: 'Практики',
      play: 'Відтворити',
      howTitle: 'Як практикувати',
      how: [
        { b: 'Тихе місце', t: 'Сядьте чи ляжте зручно там, де вас не потурбують ці 10–15 хвилин.' },
        { b: 'Навушники', t: 'Голос і звук глибше ведуть у стан, коли нічого не відволікає.' },
        { b: 'Після практики', t: 'Побудьте кілька хвилин у тиші й запишіть, що відчули.' },
      ],
      deeperTitle: 'Хочете піти глибше?',
      deeperText: 'Індивідуальна сесія з Шеною: розберемо ваш запит і підберемо практику саме для вас.',
      deeperAction: 'Записатися на сесію',
      lockedTitle: 'Залиште ім’я та email, щоб відкрити практики',
    },
  },
  en: {
    form: {
      eyebrow: 'Free',
      title: 'Get the practices',
      text: 'Spirit Meditation, Strength Meditation, Compass Practice and an English meditation open right after you send the form.',
      name: 'Name', namePh: 'What should we call you',
      email: 'Email', emailPh: 'name@example.com',
      telegram: 'Telegram', telegramPh: '@username',
      phone: 'Phone', phonePh: '+44',
      optional: 'optional',
      consent: 'I agree to receive emails from Shena. You can unsubscribe at any time. <a href="/en/privacy" target="_blank" rel="noopener">Privacy policy</a>.',
      veteran: 'I am a serviceman or veteran',
      veteranNote: '50% discount',
      submit: 'Open the meditations',
      sending: 'Sending…',
      error: 'Could not send. Check your connection and try again.',
      close: 'Close',
    },
    page: {
      title: 'Meditations',
      eyebrow: 'Your practices are open',
      h1: 'Practices for returning to stillness',
      hello: 'Thank you, {name}.',
      lead: 'Choose the practice that fits how you feel right now. Bookmark this page to come back any time. Three practices are guided in Ukrainian, one in English.',
      list: 'Practices',
      play: 'Play',
      howTitle: 'How to practise',
      how: [
        { b: 'A quiet place', t: 'Sit or lie down comfortably where nobody will disturb you for 10–15 minutes.' },
        { b: 'Headphones', t: 'Voice and sound guide you deeper when nothing distracts you.' },
        { b: 'Afterwards', t: 'Stay in silence for a few minutes and write down what you felt.' },
      ],
      deeperTitle: 'Want to go deeper?',
      deeperText: 'A one-to-one session with Shena: we look at your request and choose the practice that fits you.',
      deeperAction: 'Book a session',
      lockedTitle: 'Leave your name and email to open the practices',
    },
  },
} as const;
