// Магазин: тип товару, стартовий каталог і правила цін. Цей файл імпортує і сайт, і Worker (worker/shop.ts),
// тож тут лише прості дані й чисті функції без залежностей.
//
// Живий каталог зберігається в Cloudflare D1 і редагується в адмінці (/admin). SEED нижче:
//   1) потрапляє в базу під час першого запуску (коли база ще порожня);
//   2) рендериться в статичний HTML сайту, поки браузер не підтягне живий каталог з /api/shop/products.

export type ProductStatus = 'active' | 'preorder' | 'soldout' | 'hidden';
export type ProductKind = 'physical' | 'ebook' | 'course';
export type ProductLook = 'book' | 'box' | 'photo' | 'canvas';
/** Розділ магазину. Картини (painting) мають окрему сторінку /shop/paintings; кожна існує в одному примірнику. */
export type ProductCategory = 'goods' | 'painting';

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
  /** Розділ; порожньо = goods. */
  category?: ProductCategory;
  /** Ціна в гривнях, ціле число. 0: ціну ще не визначено, купити не можна. */
  price: number;
  /** Як показувати фото в картці: книга (тінь), коробка (контур), звичайне фото (на всю площу), картина (ціла, без обрізки). */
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
  {
    id: 'three-birds-theravada', sort: 100, status: 'active', kind: 'physical', category: 'painting', price: 12000, look: 'canvas',
    images: ['/shop/paintings/three-birds-theravada.webp', '/shop/paintings/three-birds-theravada-birds.webp', '/shop/paintings/three-birds-theravada-signature.webp'],
    zsu: false, related: [], options: [], link: '', file: null,
    uk: { title: '«Три птахи Тхеравади»', text: 'Золоте рельєфне тло, синя лінія і три червоні птахи. 80 × 40 см.', badge: 'Оригінал',
      desc: 'Золоте тло з живим рельєфом, одна синя лінія і три червоні птахи над нею.\n\nТхеравада, «вчення старійшин», є найдавнішою зі шкіл буддизму, що збереглися до сьогодні. Вона вчить бачити три властивості всього сущого: непостійність, незадоволеність і відсутність незмінного «я». Три птахи нагадують про них легко, без слів: вони вже в польоті, і їх не втримати.\n\nСиня лінія йде через усе полотно, як подих або обрій. Золото змінюється разом зі світлом у кімнаті, тому вранці й увечері картина виглядає по-різному.\n\nАвторська робота Шени в одному примірнику, з підписом на полотні. Розмір 80 × 40 см.' },
    en: { title: '“Three Birds of Theravada”', text: 'A textured gold ground, a blue line and three red birds. 80 × 40 cm.', badge: 'Original',
      desc: 'A gold ground with a living texture, a single blue line and three red birds above it.\n\nTheravada, “the teaching of the elders”, is the oldest surviving school of Buddhism. It teaches us to see three marks of all existence: impermanence, unsatisfactoriness and the absence of a fixed self. The three birds recall them lightly, without words: they are already in flight and cannot be held.\n\nThe blue line crosses the canvas like a breath or a horizon. The gold shifts with the light in the room, so the painting looks different in the morning and in the evening.\n\nAn original work by Shena, one of a kind, signed on the canvas. Size 80 × 40 cm.' },
  },
];

export const isPainting = (p: Pick<Product, 'category'>) => p.category === 'painting';

/** Товари одного розділу. */
export const inCategory = (all: Product[], cat: ProductCategory) => all.filter((p) => (p.category ?? 'goods') === cat);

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
    // Картину автоматично пропонуємо лише поруч з іншою картиною; до решти товарів її можна додати вручну в адмінці.
    if (r.id !== p.id && !out.includes(r) && (!isPainting(r) || isPainting(p))) out.push(r);
  }
  return out.filter((r) => r.status !== 'soldout').slice(0, 3);
}

/** Ціна одиниці. Знижка 50% військовим і ветеранам діє лише на послуги, не на товари магазину (Юрій, 09.12.2026),
 *  тож сервер завжди передає veteran = false; функцію лишено для старих замовлень і можливих акцій. */
export const unitPrice = (price: number, veteran: boolean) => (veteran ? Math.round(price / 2) : price);

export const canBuy = (p: Product) => p.price > 0 && (p.status === 'active' || p.status === 'preorder');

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

export type PaymentMethod = 'wayforpay' | 'monobank' | 'cod' | 'iban' | 'manual';
export const PAYMENT_UK: Record<PaymentMethod, string> = {
  wayforpay: 'WayForPay (картка)',
  monobank: 'Monobank (картка)',
  cod: 'Накладений платіж Нової Пошти',
  iban: 'Переказ на IBAN',
  manual: 'Посилання на оплату від Шени',
};
