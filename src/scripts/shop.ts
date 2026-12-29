// Магазин у браузері: живий каталог, вікно товару, форма замовлення з Новою Поштою й оплатою.
// Розмітка діалогів: src/components/ShopDialogs.astro. Сервер: worker/shop.ts.
import { relatedFor, canBuy, inCategory, isPainting, type Product, type ProductCategory } from '../data/shop';
import type { ShopText } from '../i18n/shop';
import { cardHTML, picHTML, esc, money, priceLabel, actionLabel } from './shop-render';

type Lang = 'uk' | 'en';
type Payments = { wayforpay: boolean; monobank: boolean; cod: boolean; iban?: boolean };
interface Line { id: string; qty: number; opt: number; on: boolean }

const $ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

export function initShop() {
  const dataEl = document.getElementById('shop-data');
  const pd = document.getElementById('product-dialog') as HTMLDialogElement | null;
  const co = document.getElementById('checkout-dialog') as HTMLDialogElement | null;
  if (!dataEl || !pd || !co) return;
  const data = JSON.parse(dataEl.textContent || '{}') as { lang: Lang; t: ShopText; products: Product[] };
  const lang = data.lang;
  const t = data.t;
  let products = data.products;
  let payments: Payments = { wayforpay: false, monobank: false, cod: true };
  const find = (id: string) => products.find((p) => p.id === id);

  // ---------- Живий каталог ----------
  const sig = (list: Product[]) => JSON.stringify(list.map((p) => [p.id, p.price, p.status, p.images[0], p.category, p.look, p[lang].title, p[lang].text, p[lang].badge, p.zsu]));
  const ready = fetch('/api/shop/products', { headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((out: { products?: Product[]; payments?: Payments } | null) => {
      if (!out?.products) return;
      const changed = sig(out.products) !== sig(products);
      products = out.products;
      if (out.payments) payments = out.payments;
      if (changed) document.querySelectorAll<HTMLElement>('[data-shop-grid]').forEach((grid) => {
        const limit = Number(grid.dataset.limit) || 999;
        grid.innerHTML = inCategory(products, (grid.dataset.category || 'goods') as ProductCategory).slice(0, limit).map((p) => cardHTML(p, lang)).join('');
      });
    })
    .catch(() => {});

  // ---------- Відкриття ----------
  const open = (d: HTMLDialogElement) => { if (!d.open) d.showModal(); };
  document.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    const view = el.closest<HTMLElement>('[data-product-open]');
    const buy = el.closest<HTMLElement>('[data-shop-buy]');
    if (!view && !buy) return;
    if (typeof pd.showModal !== 'function') return;
    e.preventDefault();
    if (buy) { void ready.then(() => startCheckout(buy.dataset.shopBuy!)); return; }
    showProduct(view!.dataset.productOpen!);
  });
  for (const d of [pd, co]) {
    d.addEventListener('click', (e) => {
      if (e.target === d || (e.target as HTMLElement).closest('[data-shop-close]')) d.close();
    });
  }

  // ---------- Вікно товару ----------
  const pdBody = $(pd, '[data-pd-body]');
  function showProduct(id: string) {
    const p = find(id);
    if (!p) return;
    const x = p[lang];
    const rel = relatedFor(p, products);
    const gallery = p.images.length > 1
      ? `<div class="pd-thumbs">${p.images.map((src, i) => `<button type="button" data-pd-img="${i}" class="${i ? '' : 'on'}"><img src="${esc(src)}" alt="" loading="lazy" /></button>`).join('')}</div>` : '';
    const opts = p.options.length ? `<p class="pd-opts"><b>${esc(t.option)}:</b> ${p.options.map((o) => esc(o[lang])).join(' · ')}</p>` : '';
    pdBody.innerHTML = `
      <div class="pd-grid${p.look === 'canvas' ? ' pd-canvas' : ''}">
        <div class="pd-media"><div class="prod-img-frame">${x.badge ? `<span class="badge">${esc(x.badge)}</span>` : ''}${picHTML(p, lang, '(max-width: 700px) 80vw, 360px')}</div>${gallery}</div>
        <div class="pd-info">
          <span class="eyebrow">${esc(t.eyebrow)}</span>
          <h2>${esc(x.title)}</h2>
          <p class="pd-price">${esc(priceLabel(p, lang))}</p>
          ${x.desc.split(/\n\s*\n/).map((para) => `<p>${esc(para)}</p>`).join('')}
          ${opts}
          ${p.zsu ? `<p class="zsu"><span class="flag" aria-hidden="true"></span>${esc(t.zsu)}</p>` : ''}
          <div class="pd-actions">
            <button class="btn btn-cta" type="button" data-shop-buy="${esc(p.id)}"${canBuy(p) ? '' : ' disabled'}>${esc(actionLabel(p, lang))}</button>
            ${p.link ? `<a class="btn btn-line" href="${esc(lang === 'en' ? `/en${p.link}` : p.link)}">${esc(t.landing)}</a>` : ''}
          </div>
        </div>
      </div>
      ${rel.length ? `<div class="pd-related"><p class="co-h">${esc(t.related)}</p><div class="pd-rel">${rel.map((r) => `
        <button type="button" class="pd-rel-item" data-pd-goto="${esc(r.id)}">
          <span class="thumb"><img src="${esc(r.images[0] || '')}" alt="" loading="lazy" /></span>
          <span><b>${esc(r[lang].title)}</b><small>${esc(priceLabel(r, lang))}</small></span>
        </button>`).join('')}</div></div>` : ''}`;
    pdBody.querySelectorAll<HTMLElement>('[data-pd-img]').forEach((b) => b.addEventListener('click', () => {
      const img = pdBody.querySelector<HTMLImageElement>('.pd-media .pic img');
      if (img) img.src = p.images[Number(b.dataset.pdImg)];
      pdBody.querySelectorAll('[data-pd-img]').forEach((o) => o.classList.toggle('on', o === b));
    }));
    pdBody.querySelectorAll<HTMLElement>('[data-pd-goto]').forEach((b) => b.addEventListener('click', () => { showProduct(b.dataset.pdGoto!); pd.scrollTop = 0; }));
    // Кнопка «Замовити» у вікні товару: закриваємо вікно, щоб форма не відкрилася під ним.
    pdBody.querySelector('[data-shop-buy]')?.addEventListener('click', () => pd.close());
    open(pd);
    pd.scrollTop = 0;
  }

  // ---------- Форма замовлення ----------
  const form = $<HTMLFormElement>(co, '[data-co-form]');
  const coBody = $(co, '[data-co-body]');
  const done = $(co, '[data-co-done]');
  const itemsEl = $(co, '[data-co-items]');
  const addonsWrap = $(co, '[data-co-addons-wrap]');
  const addonsEl = $(co, '[data-co-addons]');
  const delivery = $(co, '[data-co-delivery]');
  const payEl = $(co, '[data-co-pay]');
  const totals = $(co, '[data-co-totals]');
  const submit = $<HTMLButtonElement>(co, '[data-co-submit]');
  const err = $(co, '[data-co-error]');
  const phone = $<HTMLInputElement>(co, '#co-phone');
  const phoneOpt = $(co, '[data-co-phone-opt]');
  const ebookNote = $(co, '[data-co-ebook-note]');
  const codNote = $(co, '[data-co-cod-note]');
  let lines: Line[] = [];
  let source = 'shop';

  const optSelect = (p: Product, l: Line) => p.options.length
    ? `<select data-line-opt="${esc(p.id)}" aria-label="${esc(t.option)}">${p.options.map((o, i) => `<option value="${i}"${i === l.opt ? ' selected' : ''}>${esc(o[lang])}</option>`).join('')}</select>` : '';

  // Плашка «22% йде на підтримку ЗСУ», як на картках товарів.
  const zsuHTML = (on: boolean) => (on ? `<p class="zsu co-zsu"><span class="flag" aria-hidden="true"></span>${esc(t.zsu)}</p>` : '');

  function startCheckout(id: string) {
    const p = find(id);
    if (!p || !canBuy(p)) return;
    source = `${location.pathname.replace(/\/$/, '') || '/'}#${id}`;
    lines = [{ id, qty: 1, opt: 0, on: true }, ...relatedFor(p, products).filter(canBuy).map((r) => ({ id: r.id, qty: 1, opt: 0, on: false }))];
    coBody.hidden = false; done.hidden = true; err.hidden = true;
    renderLines();
    open(co);
    co.scrollTop = 0;
  }

  function renderLines() {
    const [main, ...adds] = lines;
    const mp = find(main.id)!;
    itemsEl.innerHTML = `<div class="co-line co-main">
      <span class="thumb"><img src="${esc(mp.images[0] || '')}" alt="" /></span>
      <div class="co-line-info"><b>${esc(mp[lang].title)}</b>${optSelect(mp, main)}${zsuHTML(mp.zsu)}</div>
      ${isPainting(mp) ? '' : `<div class="co-qty" role="group" aria-label="${esc(t.qty)}">
        <button type="button" data-qty="-1" aria-label="−">−</button><output>${main.qty}</output><button type="button" data-qty="1" aria-label="+">+</button>
      </div>`}
      <span class="co-sum">${money(mp.price * main.qty, lang)}</span>
    </div>`;
    addonsWrap.hidden = !adds.length;
    addonsEl.innerHTML = adds.map((l) => {
      const p = find(l.id)!;
      return `<div class="co-line co-add${l.on ? ' on' : ''}">
        <label class="co-check"><input type="checkbox" data-add="${esc(p.id)}"${l.on ? ' checked' : ''} />
          <span class="thumb"><img src="${esc(p.images[0] || '')}" alt="" loading="lazy" /></span>
          <span class="co-line-info"><b>${esc(p[lang].title)}</b></span></label>
        ${l.on ? optSelect(p, l) : ''}
        <span class="co-sum">${money(p.price, lang)}</span>
      </div>`;
    }).join('');
    refresh();
  }

  itemsEl.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-qty]');
    if (!b) return;
    lines[0].qty = Math.min(10, Math.max(1, lines[0].qty + Number(b.dataset.qty)));
    renderLines();
  });
  co.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.add) { const l = lines.find((x) => x.id === el.dataset.add); if (l) l.on = el.checked; renderLines(); }
    else if (el.dataset.lineOpt) { const l = lines.find((x) => x.id === el.dataset.lineOpt); if (l) l.opt = Number(el.value); }
    else if (el.name === 'pay') refresh();
  });

  function refresh() {
    const chosen = lines.filter((l) => l.on).map((l) => ({ l, p: find(l.id)! }));
    const physical = chosen.some((c) => c.p.kind === 'physical');
    const ebook = chosen.some((c) => c.p.kind === 'ebook');
    delivery.hidden = !physical;
    phone.required = physical;
    phoneOpt.hidden = physical;
    ebookNote.hidden = !ebook;
    // Способи оплати: онлайн ті, що налаштовані; при отриманні лише для фізичних товарів без е-книги.
    const methods: (keyof typeof t.pay)[] = [];
    if (payments.wayforpay) methods.push('wayforpay');
    if (payments.monobank) methods.push('monobank');
    if (physical && !ebook && payments.cod) methods.push('cod');
    if (payments.iban) methods.push('iban');
    if (!payments.wayforpay && !payments.monobank) methods.push('manual');
    codNote.hidden = !(physical && ebook && payments.cod);
    const cur = (form.querySelector<HTMLInputElement>('input[name="pay"]:checked')?.value ?? '') as keyof typeof t.pay;
    const sel = methods.includes(cur) ? cur : methods[0];
    payEl.innerHTML = methods.map((m) => `<label class="co-radio"><input type="radio" name="pay" value="${m}"${m === sel ? ' checked' : ''} required />
      <span><b>${esc(t.pay[m][0])}</b><small>${esc(t.pay[m][1])}</small></span></label>`).join('');
    // Знижки військовим у магазині немає (рішення Юрія 09.12.2026): вона діє лише на послуги.
    const total = chosen.reduce((s, c) => s + c.p.price * c.l.qty, 0);
    totals.innerHTML = `<p class="co-total"><span>${esc(t.total)}</span><b>${money(total, lang)}</b></p>${zsuHTML(chosen.some((c) => c.p.zsu))}`;
    submit.textContent = sel === 'wayforpay' || sel === 'monobank' ? t.submitPay : sel === 'iban' ? t.submitIban : t.submit;
  }

  // ---------- Нова Пошта ----------
  const npAuto = $(co, '[data-np-auto]');
  const npManual = $(co, '[data-np-manual]');
  const npText = $<HTMLInputElement>(co, '#co-np-text');
  const np = { city: '', cityRef: '', wh: '', whRef: '' };
  const goManual = () => { npAuto.hidden = true; npManual.hidden = false; npText.required = true; };

  function combo(input: HTMLInputElement, load: (q: string) => Promise<{ ref: string; name: string }[]>, pick: (it: { ref: string; name: string }) => void) {
    const list = document.getElementById(input.getAttribute('aria-controls')!) as HTMLUListElement;
    let timer = 0; let items: { ref: string; name: string }[] = []; let active = -1;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
    const paint = () => {
      list.innerHTML = items.length ? items.map((it, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}">${esc(it.name)}</li>`).join('') : `<li class="np-empty">${esc(t.nothing)}</li>`;
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
      if (active >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
    };
    const choose = (i: number) => { const it = items[i]; if (!it) return; input.value = it.name; close(); pick(it); };
    const run = () => {
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try { items = await load(input.value.trim()); active = -1; paint(); }
        catch { close(); goManual(); }
      }, 250);
    };
    input.addEventListener('input', run);
    input.addEventListener('focus', () => { if (!input.value || items.length) run(); });
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); paint(); e.preventDefault(); }
      else if (e.key === 'Enter' && active >= 0) { choose(active); e.preventDefault(); }
      else if (e.key === 'Escape') { close(); e.stopPropagation(); e.preventDefault(); }
    });
    list.addEventListener('mousedown', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (li) { e.preventDefault(); choose(Number(li.dataset.i)); } });
    input.addEventListener('blur', () => setTimeout(close, 150));
  }
  const npGet = async (path: string) => {
    const r = await fetch(path);
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error('np');
    return out.items as { ref: string; name: string }[];
  };
  const cityIn = $<HTMLInputElement>(co, '[data-np-city]');
  const whIn = $<HTMLInputElement>(co, '[data-np-wh]');
  combo(cityIn, (q) => (q.length < 2 ? Promise.resolve([]) : npGet(`/api/np/cities?q=${encodeURIComponent(q)}`)), (it) => {
    np.city = it.name; np.cityRef = it.ref; np.wh = ''; np.whRef = '';
    whIn.disabled = false; whIn.value = ''; whIn.placeholder = t.warehouseSearch; whIn.focus();
  });
  cityIn.addEventListener('input', () => { np.cityRef = ''; np.whRef = ''; whIn.disabled = true; whIn.value = ''; whIn.placeholder = t.warehousePh; });
  combo(whIn, (q) => npGet(`/api/np/warehouses?city=${encodeURIComponent(np.cityRef)}&q=${encodeURIComponent(q)}`), (it) => { np.wh = it.name; np.whRef = it.ref; });
  whIn.addEventListener('input', () => { np.whRef = ''; });

  // ---------- Відправка ----------
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const physical = lines.some((l) => l.on && find(l.id)?.kind === 'physical');
    cityIn.setCustomValidity(physical && !npAuto.hidden && !np.cityRef ? t.required : '');
    whIn.setCustomValidity(physical && !npAuto.hidden && np.cityRef && !np.whRef ? t.required : '');
    if (!form.reportValidity()) return;
    const fd = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body = {
      ...fd,
      items: lines.filter((l) => l.on).map((l) => ({ id: l.id, qty: l.qty, opt: l.opt })),
      np: physical ? (npAuto.hidden ? { text: npText.value } : { ...np }) : null,
      lang, source, page: location.pathname,
    };
    const label = submit.textContent;
    submit.disabled = true; submit.textContent = t.sending;
    try {
      const res = await fetch('/api/shop/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || String(res.status));
      if (out.pay?.url) {
        if (out.pay.method === 'POST') {
          const f = document.createElement('form');
          f.method = 'POST'; f.action = out.pay.url; f.acceptCharset = 'utf-8';
          for (const [k, v] of Object.entries(out.pay.fields as Record<string, string | string[]>)) {
            for (const val of Array.isArray(v) ? v : [v]) {
              const i = document.createElement('input'); i.type = 'hidden'; i.name = Array.isArray(v) ? `${k}[]` : k; i.value = String(val); f.append(i);
            }
          }
          document.body.append(f); f.submit();
        } else location.href = out.pay.url;
        return;
      }
      $(co, '[data-co-done-text]').textContent = (fd.pay === 'manual' ? t.doneManual : t.doneText).replace('{n}', out.number);
      form.reset();
      coBody.hidden = true; done.hidden = false;
      co.scrollTop = 0;
    } catch {
      err.hidden = false;
    } finally {
      submit.disabled = false; submit.textContent = label;
    }
  });
}
