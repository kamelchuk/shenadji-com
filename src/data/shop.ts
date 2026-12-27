// Магазин: тип товару, стартовий каталог і правила цін. Цей файл імпортує і сайт, і Worker (worker/shop.ts),
// тож тут лише прості дані й чисті функції без залежностей.
//
// Живий каталог зберігається в Cloudflare D1 і редагується в адмінці (/admin). SEED нижче:
//   1) потрапляє в базу під час першого запуску (коли база ще порожня);
//   2) рендериться в статичний HTML сайту, поки браузер не підтягне живий каталог з /api/shop/products.

export type ProductStatus = 'active' | 'preorder' | 'soldout' | 'hidden';
export type ProductKind = 'physical' | 'ebook' | 'course';
export type ProductLook = 'book' | 'box' | 'photo';

export interface ProductText {
  title: string;
  /** Коротко, для картки в сітці. */
  text: string;
  /** Опис у вікні товару. Абзаци розділяються порожнім рядком. */
  desc: string;
  /** Плашка в куті картки (напр. «№ 01–50»), можна порожньо. */
  badge: string;
}

export interface ProductOption { uk: string; en: string }

export interface Product {
  id: string;
  sort: number;
  status: ProductStatus;
  kind: ProductKind;
  /** Ціна в гривнях, ціле число. */
  price: number;
  /** Як показувати фото в картці: книга (тінь), коробка (контур), звичайне фото (на всю площу). */
  look: ProductLook;
  /** Фото: перше — обкладинка. Шляхи /shop/... (статичні) або /api/shop/img/... (завантажені в адмінці). */
  images: string[];
  /** Плашка «22% йде на підтримку ЗСУ». */
  zsu: boolean;
  /** До 3 товарів, які пропонуємо додати до замовлення. Порожньо: наступні 3 «по колу». */
  related: string[];
  /** Варіанти на вибір (напр. сорт чаю). Порожньо: без вибору. */
  options: ProductOption[];
  /** Окрема сторінка товару, якщо є (напр. /neurocompass). */
  link: string;
  /** Для kind = course: id курсу з src/data/courses.ts; після оплати покупниці відкривається кабінет з логіном і паролем. */
  course?: string;
  /** Файл е-книги в R2 (лише для kind = ebook): надсилається покупцю після оплати. */
  file?: { key: string; name: string; size: number } | null;
  uk: ProductText;
  en: ProductText;
}

export const SEED: Product[] = [
  {
    id: 'kintsugi-e', sort: 10, status: 'active', kind: 'ebook', price: 444, look: 'book',
    images: ['/shop/kintsugi-cover.webp'], zsu: true, related: ['kintsugi-p', 'tea', 'neurocompass'], options: [], link: '', file: null,
    uk: { title: '«Кінцугі», електронна', text: 'Книга Шени у форматах PDF і EPUB.', badge: 'Готова',
      desc: 'Електронна версія книги Шени «Кінцугі» у форматах PDF і EPUB.\n\nПісля оплати файл автоматично приходить на вашу пошту.' },
    en: { title: '“Kintsugi”, e-book', text: 'Shena’s book in PDF and EPUB.', badge: 'Available',
      desc: 'The e-book edition of Shena’s book “Kintsugi” in PDF and EPUB.\n\nAfter payment the file is sent to your email automatically.' },
  },
  {
    id: 'kintsugi-p', sort: 20, status: 'preorder', kind: 'physical', price: 888, look: 'book',
    images: ['/shop/kintsugi-cover.webp'], zsu: true, related: ['kintsugi-e', 'tea', 'neurocompass'], options: [], link: '', file: null,
    uk: { title: '«Кінцугі», паперова', text: 'З автографом. Відправка після друку.', badge: 'Передзамовлення',
      desc: 'Паперова книга Шени «Кінцугі» з автографом.\n\nЦе передзамовлення: відправимо Новою Поштою, щойно наклад вийде з друку.' },
    en: { title: '“Kintsugi”, paperback', text: 'Signed copy. Ships after printing.', badge: 'Pre-order',
      desc: 'Shena’s book “Kintsugi” in print, signed by the author.\n\nThis is a pre-order: we ship by Nova Poshta as soon as the print run is ready.' },
  },
  {
    id: 'neurocompass', sort: 30, status: 'active', kind: 'physical', price: 1369, look: 'box',
    images: ['/shop/neurocompass-box.webp'], zsu: true, related: ['tea', 'kintsugi-p', 'kintsugi-e'], options: [], link: '/neurocompass', file: null,
    uk: { title: 'Карти «Нейрокомпас»', text: 'Авторська МАК-колода з інструкцією.', badge: '',
      desc: 'Авторська колода метафоричних карт Шени: 72 картки та інструкція.\n\nВитягніть картку, прочитайте її й зробіть практику.' },
    en: { title: 'Neurocompass cards', text: 'Shena’s metaphor card deck with a guide.', badge: '',
      desc: 'Shena’s deck of metaphor cards: 72 cards and a guide.\n\nDraw a card, read it and do the practice.' },
  },
  {
    id: 'tea', sort: 40, status: 'active', kind: 'physical', price: 1111, look: 'photo',
    images: ['/shop/shena-tea.webp'], zsu: true, related: ['neurocompass', 'kintsugi-p', 'kintsugi-e'],
    options: [{ uk: 'Шу Пуер', en: 'Shu Puer' }, { uk: 'Білий чай', en: 'White tea' }], link: '', file: null,
    uk: { title: 'Shena Tea, 100 г', text: 'Нумерована авторська упаковка. Два сорти.', badge: '№ 001–100',
      desc: 'Пресований чай, 100 г, у нумерованій упаковці з картиною Шени.\n\nДва сорти на вибір: Шу Пуер і Білий чай.' },
    en: { title: 'Shena Tea, 100 g', text: 'Numbered hand-painted pack. Two kinds.', badge: 'No. 001–100',
      desc: 'Pressed tea cake, 100 g, in a numbered pack with Shena’s painting.\n\nTwo kinds to choose from: Shu Puer and White tea.' },
  },
];

/** Видимі на сайті товари, за порядком. */
export const visible = (all: Product[]) => all.filter((p) => p.status !== 'hidden').sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));

/** 3 супутні товари: обрані вручну (якщо видимі), а решту добираємо наступними «по колу». */
export function relatedFor(p: Product, all: Product[]): Product[] {
  const list = visible(all);
  const out: Product[] = [];
  for (const id of p.related) {
    const r = list.find((x) => x.id === id);
    if (r && r.id !== p.id && !out.includes(r)) out.push(r);
  }
  const start = Math.max(0, list.findIndex((x) => x.id === p.id));
  for (let i = 1; i < list.length && out.length < 3; i++) {
    const r = list[(start + i) % list.length];
    if (r.id !== p.id && !out.includes(r)) out.push(r);
  }
  return out.filter((r) => r.status !== 'soldout').slice(0, 3);
}

/** Ціна одиниці. Знижка 50% військовим і ветеранам діє лише на послуги, не на товари магазину (Юрій, 09.12.2026),
 *  тож сервер завжди передає veteran = false; функцію лишено для старих замовлень і можливих акцій. */
export const unitPrice = (price: number, veteran: boolean) => (veteran ? Math.round(price / 2) : price);

export const canBuy = (p: Product) => p.status === 'active' || p.status === 'preorder';

export const ORDER_STATUSES = ['new', 'pending', 'paid', 'shipped', 'done', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_UK: Record<OrderStatus, string> = {
  new: 'Нове (оплата при отриманні)',
  pending: 'Чекає оплату',
  paid: 'Оплачено',
  shipped: 'Відправлено',
  done: 'Виконано',
  cancelled: 'Скасовано',
};

export type PaymentMethod = 'wayforpay' | 'monobank' | 'liqpay' | 'cod' | 'manual';
export const PAYMENT_UK: Record<PaymentMethod, string> = {
  wayforpay: 'WayForPay (картка)',
  monobank: 'Monobank (картка)',
  liqpay: 'LiqPay (картка)',
  cod: 'Накладений платіж Нової Пошти',
  manual: 'Посилання на оплату від Шени',
};
