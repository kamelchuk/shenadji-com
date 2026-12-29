// HTML картки товару. Одна функція і для статичної збірки (Astro, set:html), і для браузера (живий каталог),
// щоб розмітка не розходилася.
import { canBuy, type Product } from '../data/shop';
import { shopText } from '../i18n/shop';

type Lang = 'uk' | 'en';

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const money = (n: number, lang: Lang) =>
  `${n.toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-US').replace(/,/g, ' ')} ${shopText[lang].currency}`;

export const actionLabel = (p: Product, lang: Lang) =>
  p.status === 'soldout' ? (p.category === 'painting' ? shopText[lang].sold : shopText[lang].soldout) : !p.price ? shopText[lang].soon : p.status === 'preorder' ? shopText[lang].preorder : shopText[lang].buy;

/** Ціна товару або позначка, що її ще немає. */
export const priceLabel = (p: Product, lang: Lang) => (p.price ? money(p.price, lang) : shopText[lang].priceSoon);

/** Картинка товару в рамці потрібного виду (книга, коробка, фото, картина). */
export function picHTML(p: Product, lang: Lang, sizes = '(max-width: 420px) 80vw, (max-width: 900px) 40vw, 260px') {
  const t = shopText[lang];
  const img = p.images[0];
  if (!img) return `<svg viewBox="0 0 100 130" aria-hidden="true"><rect x="16" y="10" width="68" height="110" rx="4" fill="#102A5C" /><path d="M30 60 L45 70 L40 85 L55 100" stroke="#E59AB5" stroke-width="2" fill="none" /></svg>`;
  return `<div class="pic pic-${p.look}"><img src="${esc(img)}" alt="${esc(p[lang].title)}" loading="lazy" decoding="async" sizes="${sizes}" />${
    p.kind === 'ebook' ? `<span class="ebook">${esc(t.ebookLabel)}</span>` : ''}</div>`;
}

export function cardHTML(p: Product, lang: Lang) {
  const t = shopText[lang];
  const x = p[lang];
  const off = !canBuy(p);
  return `<article class="prod${p.look === 'canvas' ? ' prod-canvas' : ''}" data-product="${esc(p.id)}">
  <button class="img" type="button" data-product-open="${esc(p.id)}" aria-label="${esc(`${t.more}: ${x.title}`)}">
    ${x.badge ? `<span class="badge">${esc(x.badge)}</span>` : ''}${picHTML(p, lang)}
  </button>
  <div class="body">
    <h3><button type="button" class="prod-title" data-product-open="${esc(p.id)}">${esc(x.title)}</button></h3>
    <p>${esc(x.text)}</p>
    ${p.zsu ? `<p class="zsu"><span class="flag" aria-hidden="true"></span>${esc(t.zsu)}</p>` : ''}
    <div class="row">
      <span>${esc(priceLabel(p, lang))}</span>
      <button class="btn btn-cta" type="button" data-shop-buy="${esc(p.id)}"${off ? ' disabled' : ''}>${esc(actionLabel(p, lang))}</button>
    </div>
  </div>
</article>`;
}
