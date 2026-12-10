// Юридичні сторінки: оферта, політика конфіденційності, етичний кодекс (тексти в src/content/legal/*.md).
// Тексти затвердив Юрій 10.12.2026. Англійська версія сторінок поки показує український текст з приміткою.
import type { Lang } from './utils';

export type LegalDoc = 'oferta' | 'privacy' | 'ethics';

export const legalText: Record<Lang, Record<LegalDoc, { title: string; eyebrow: string; lead: string }> & { note: string; footer: string }> = {
  uk: {
    oferta: { eyebrow: 'Документи', title: 'Публічна оферта', lead: 'Договір про надання послуг і продаж товарів ФОП Камельчук Шени Олександрівни.' },
    privacy: { eyebrow: 'Документи', title: 'Політика конфіденційності', lead: 'Які дані ми збираємо, навіщо, кому передаємо та які у вас права.' },
    ethics: { eyebrow: 'Документи', title: 'Етичний кодекс', lead: 'Як Шена працює з людьми: межі, конфіденційність, повага й безпека.' },
    note: '',
    footer: 'Документи',
  },
  en: {
    oferta: { eyebrow: 'Documents', title: 'Terms of service (public offer)', lead: 'Agreement for services and goods with sole proprietor Shena Kamelchuk.' },
    privacy: { eyebrow: 'Documents', title: 'Privacy policy', lead: 'What data we collect, why, who we share it with and your rights.' },
    ethics: { eyebrow: 'Documents', title: 'Code of ethics', lead: 'How Shena works with people: boundaries, confidentiality, respect and safety.' },
    note: 'The legally binding text is in Ukrainian and is shown below. An English translation is coming soon. If you have questions, write to shenakamelchuk@gmail.com.',
    footer: 'Documents',
  },
};
