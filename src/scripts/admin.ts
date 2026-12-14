// Адмінка магазину в браузері (src/pages/admin.astro). Сервер: worker/admin.ts.
import { ORDER_STATUSES, ORDER_STATUS_UK, PAYMENT_UK, type Product, type OrderStatus, type PaymentMethod } from '../data/shop';
import { esc } from './shop-render';
import { COURSES } from '../data/courses';

const LMS_COURSES: Record<string, string> = Object.fromEntries(Object.values(COURSES).map((c) => [c.id, c.title]));

interface Order {
  id: number; number: string; created_at: string; status: OrderStatus; payment: PaymentMethod; total: number; email: string;
  paid_at: string | null; ebook_sent_at: string | null; note: string;
  data: {
    name: string; email: string; phone: string; telegram: string; comment: string; veteran: boolean; subtotal: number;
    lines: { id: string; title: string; option: string; qty: number; unit: number; kind: string }[];
    np: { city: string; wh: string; text: string } | null; lang: string; source: string;
  };
}

const STATUS_P: Record<Product['status'], string> = { active: 'В наявності', preorder: 'Передзамовлення', soldout: 'Немає в наявності', hidden: 'Приховано' };
const KIND: Record<Product['kind'], string> = { physical: 'Фізичний товар (доставка НП)', ebook: 'Е-книга (файл на пошту)', course: 'Онлайн-курс (доступ у кабінет)' };
const LOOK: Record<Product['look'], string> = { box: 'Коробка / предмет (з тінню)', book: 'Книга (обкладинка з тінню)', photo: 'Фото на всю картку' };

export function initAdmin() {
  const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const msg = q('[data-msg]');
  const say = (t: string, err = false) => { msg.textContent = t; msg.classList.toggle('err', err); };
  let pw = localStorage.getItem('shop_admin_pw') || '';
  let products: Product[] = [];
  let canFiles = false;

  async function api(path: string, opts: RequestInit = {}) {
    const headers = new Headers(opts.headers);
    if (pw) headers.set('x-admin-password', pw);
    if (opts.body && typeof opts.body === 'string') headers.set('content-type', 'application/json');
    const r = await fetch(`/api/admin${path}`, { ...opts, headers });
    const out = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (r.status === 401) { showLogin(out.password); throw new Error('auth'); }
    if (r.status === 429 && out.error === 'locked') {
      // Забагато невірних паролів з цієї адреси: сервер не приймає вхід 15 хвилин.
      pw = ''; localStorage.removeItem('shop_admin_pw');
      hideAll(); q('[data-login]').hidden = false;
      say(`Забагато невірних спроб. Вхід за паролем заблоковано до ${new Date(out.until).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}.`, true);
      throw new Error('locked');
    }
    if (!r.ok || !out.ok) throw new Error(out.error || `HTTP ${r.status}`);
    return out;
  }

  function showLogin(password: boolean) {
    hideAll();
    if (password) {
      q('[data-login]').hidden = false; say(pw ? 'Невірний пароль.' : '', !!pw);
      // Невірний пароль не зберігаємо: інакше кожне оновлення сторінки рахувалося б як нова помилка.
      if (pw) { pw = ''; localStorage.removeItem('shop_admin_pw'); }
    }
    else say('Немає доступу. Увійдіть через Cloudflare Access зі своєю поштою (оновіть сторінку).', true);
  }
  q<HTMLFormElement>('[data-login]').addEventListener('submit', (e) => {
    e.preventDefault();
    pw = (q<HTMLInputElement>('[data-login] input').value || '').trim();
    localStorage.setItem('shop_admin_pw', pw);
    void start();
  });

  const hideAll = () => document.querySelectorAll<HTMLElement>('[data-view], [data-login]').forEach((v) => (v.hidden = true));
  const show = (name: string) => {
    hideAll();
    q(`[data-view="${name}"]`).hidden = false;
    document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name || (name === 'edit' && b.dataset.tab === 'products')));
    window.scrollTo(0, 0);
  };
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.tab === 'orders') void loadOrders(); else if (b.dataset.tab === 'students') void loadStudents(); else void loadProducts();
  }));

  q('[data-blogbot]').addEventListener('click', async () => {
    try {
      say('Налаштовую бота блогу…');
      const out = await api('/blogbot-setup', { method: 'POST' });
      say(`Бот блогу: ${out.bot ?? ''} · webhook ${out.webhook ? 'ок' : '—'} · GitHub: ${out.github ?? '—'}`);
    } catch (e) { say(`Бот блогу: ${String((e as Error).message)}`, true); }
  });

  async function start() {
    try {
      say('Завантаження…');
      const me = await api('/me');
      say('');
      q('[data-tabs]').hidden = false;
      q('[data-user]').textContent = me.user === 'password' ? 'Вхід за паролем' : me.user;
      canFiles = me.files;
      const flags = [
        me.db ? '✓ база товарів' : '✗ база D1 не підключена (зміни не збережуться)',
        me.files ? '✓ сховище фото й файлів' : '✗ сховище R2 не підключене (завантаження фото не працює)',
        me.payments.wayforpay ? '✓ WayForPay' : '○ WayForPay не налаштовано',
        me.payments.monobank ? '✓ monobank' : '○ monobank не налаштовано',
        me.email ? '✓ пошта' : '○ пошта сайту',
      ];
      const st = q('[data-status]'); st.hidden = false; st.textContent = flags.join(' · ');
      await loadProducts();
    } catch (e) {
      if ((e as Error).message === 'not configured') say('Адмінку ще не налаштовано: додайте в Cloudflare секрет ADMIN_PASSWORD або налаштуйте Cloudflare Access (див. README).', true);
      else if ((e as Error).message !== 'auth') say(`Помилка: ${(e as Error).message}`, true);
    }
  }

  // ---------- Товари ----------
  async function loadProducts() {
    products = (await api('/products')).products;
    q('[data-products]').innerHTML = products.map((p) => `
      <button type="button" class="adm-item" data-edit-id="${esc(p.id)}">
        <img src="${esc(p.images[0] || '/favicon.svg')}" alt="" />
        <span class="t"><b>${esc(p.uk.title)}</b><small>${esc(p.id)} · ${p.price} грн · порядок ${p.sort}${p.kind === 'ebook' ? ` · е-книга${p.file ? ` (${esc(p.file.name)})` : ' (файл не завантажено!)'}` : ''}</small></span>
        <span class="pill ${p.status}">${STATUS_P[p.status]}</span>
      </button>`).join('') || '<p class="adm-empty">Товарів ще немає.</p>';
    show('products');
  }
  q('[data-products]').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-edit-id]');
    if (b) edit(products.find((p) => p.id === b.dataset.editId)!);
  });
  q('[data-new]').addEventListener('click', () => edit(null));
  q('[data-back]').addEventListener('click', () => void loadProducts());

  function edit(p: Product | null) {
    const isNew = !p;
    const d: Product = p ?? {
      id: '', sort: (products.at(-1)?.sort ?? 0) + 10, status: 'hidden', kind: 'physical', price: 0, look: 'box', images: [], zsu: true,
      related: [], options: [], link: '', file: null,
      uk: { title: '', text: '', desc: '', badge: '' }, en: { title: '', text: '', desc: '', badge: '' },
    };
    let images = [...d.images];
    let file = d.file ?? null;
    q('[data-edit-title]').textContent = isNew ? 'Новий товар' : d.uk.title;
    const sel = (name: string, map: Record<string, string>, v: string) => `<select name="${name}">${Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const others = products.filter((x) => x.id !== d.id);
    const relSel = (i: number) => `<select name="rel${i}"><option value="">Авто (по колу)</option>${others.map((x) => `<option value="${esc(x.id)}"${d.related[i] === x.id ? ' selected' : ''}>${esc(x.uk.title)}</option>`).join('')}</select>`;
    const lang = (l: 'uk' | 'en', name: string) => `<fieldset><legend>${name}</legend>
      <label>Назва <input name="${l}.title" value="${esc(d[l].title)}" maxlength="120" ${l === 'uk' ? 'required' : ''} /></label>
      <label>Коротко для картки <input name="${l}.text" value="${esc(d[l].text)}" maxlength="200" /></label>
      <label>Плашка <small>напр. «Новинка», «№ 01–50»; можна порожньо</small><input name="${l}.badge" value="${esc(d[l].badge)}" maxlength="40" /></label>
      <label>Опис у вікні товару <small>абзаци через порожній рядок</small><textarea name="${l}.desc" maxlength="4000">${esc(d[l].desc)}</textarea></label>
    </fieldset>`;
    const form = q<HTMLFormElement>('[data-edit]');
    form.innerHTML = `
      <fieldset><legend>Основне</legend><div class="adm-grid">
        <label>Код (латиницею) <small>у посиланнях, не змінюється</small><input name="id" value="${esc(d.id)}" ${isNew ? 'required pattern="[a-z0-9-]{2,40}" placeholder="shena-tea-white"' : 'disabled'} /></label>
        <label>Ціна, грн <input name="price" type="number" min="1" step="1" value="${d.price || ''}" required /></label>
        <label>Статус ${sel('status', STATUS_P, d.status)}</label>
        <label>Порядок <input name="sort" type="number" step="1" value="${d.sort}" /></label>
        <label>Тип ${sel('kind', KIND, d.kind)}</label>
        <label data-course-box>Курс <small>після оплати відкривається кабінет, пароль іде листом</small>${sel('course', LMS_COURSES, d.course ?? Object.keys(LMS_COURSES)[0])}</label>
        <label>Вигляд фото ${sel('look', LOOK, d.look)}</label>
        <label>Сторінка товару <small>напр. /neurocompass; можна порожньо</small><input name="link" value="${esc(d.link)}" /></label>
      </div>
      <label class="inline"><input type="checkbox" name="zsu" ${d.zsu ? 'checked' : ''} /> Плашка «22% йде на підтримку ЗСУ»</label></fieldset>

      <fieldset><legend>Фото</legend>
        <div class="adm-imgs" data-imgs></div>
        <label>Додати фото <small>JPG, PNG або WebP; перше фото — обкладинка${canFiles ? '' : ' (сховище R2 не підключене)'}</small><input type="file" accept="image/jpeg,image/png,image/webp" multiple data-up-img ${canFiles ? '' : 'disabled'} /></label>
      </fieldset>

      <fieldset data-ebook-box><legend>Файл е-книги</legend>
        <p data-file-info></p>
        <label>Завантажити файл <small>PDF, EPUB або ZIP з обома. До 3,5 МБ іде вкладенням у лист, більший — посиланням</small><input type="file" accept=".pdf,.epub,.zip" data-up-file ${canFiles ? '' : 'disabled'} /></label>
      </fieldset>

      <fieldset><legend>Варіанти на вибір</legend>
        <label>По одному на рядок: українською | англійською <small>напр. «Шу Пуер | Shu Puer». Порожньо — без вибору</small>
        <textarea name="options" style="min-height:80px">${esc(d.options.map((o) => `${o.uk} | ${o.en}`).join('\n'))}</textarea></label>
      </fieldset>

      <fieldset><legend>3 товари, які пропонуємо додати до замовлення</legend><div class="adm-grid">${relSel(0)}${relSel(1)}${relSel(2)}</div></fieldset>

      ${lang('uk', 'Українською')}
      ${lang('en', 'English')}
      <p class="adm-msg" data-edit-msg></p>
      <div class="adm-actions">
        <button class="btn btn-cta" type="submit">Зберегти</button>
        <button class="btn btn-line" type="button" data-cancel>Скасувати</button>
        ${isNew ? '' : '<button class="del" type="button" data-del>Видалити товар</button>'}
      </div>`;
    const imgsEl = form.querySelector<HTMLElement>('[data-imgs]')!;
    const paintImgs = () => {
      imgsEl.innerHTML = images.map((src, i) => `<div class="adm-img"><img src="${esc(src)}" alt="" />
        <div class="x">${i ? `<button type="button" data-img-up="${i}" title="Зробити раніше">←</button>` : ''}<button type="button" data-img-del="${i}" title="Прибрати">✕</button></div></div>`).join('') || '<p class="adm-hint">Фото ще немає.</p>';
    };
    const paintFile = () => {
      form.querySelector<HTMLElement>('[data-ebook-box]')!.hidden = form.querySelector<HTMLSelectElement>('[name="kind"]')!.value !== 'ebook';
      form.querySelector<HTMLElement>('[data-course-box]')!.hidden = form.querySelector<HTMLSelectElement>('[name="kind"]')!.value !== 'course';
      form.querySelector<HTMLElement>('[data-file-info]')!.textContent = file ? `Поточний файл: ${file.name} (${(file.size / 1048576).toFixed(1)} МБ)` : 'Файл ще не завантажено: без нього е-книга не надішлеться покупцю автоматично.';
    };
    paintImgs(); paintFile();
    form.querySelector('[name="kind"]')!.addEventListener('change', paintFile);
    imgsEl.addEventListener('click', (e) => {
      const b = e.target as HTMLElement;
      if (b.dataset.imgDel) images.splice(Number(b.dataset.imgDel), 1);
      else if (b.dataset.imgUp) { const i = Number(b.dataset.imgUp); [images[i - 1], images[i]] = [images[i], images[i - 1]]; }
      paintImgs();
    });
    const editMsg = form.querySelector<HTMLElement>('[data-edit-msg]')!;
    const upload = async (f: File, kind: 'img' | 'ebook') => {
      const out = await api(`/upload?kind=${kind}`, { method: 'POST', body: f, headers: { 'content-type': f.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(f.name) } });
      return out;
    };
    form.querySelector<HTMLInputElement>('[data-up-img]')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      for (const f of [...(input.files ?? [])]) {
        editMsg.textContent = `Завантажуємо ${f.name}…`;
        try { images.push((await upload(f, 'img')).url); paintImgs(); editMsg.textContent = ''; }
        catch (err) { editMsg.textContent = `Не вдалося завантажити ${f.name}: ${(err as Error).message}`; }
      }
      input.value = '';
    });
    form.querySelector<HTMLInputElement>('[data-up-file]')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const f = input.files?.[0];
      if (!f) return;
      editMsg.textContent = `Завантажуємо ${f.name}…`;
      try { file = (await upload(f, 'ebook')).file; paintFile(); editMsg.textContent = 'Файл завантажено. Не забудьте зберегти товар.'; }
      catch (err) { editMsg.textContent = `Не вдалося завантажити файл: ${(err as Error).message}`; }
      input.value = '';
    });
    form.querySelector('[data-cancel]')!.addEventListener('click', () => void loadProducts());
    form.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!confirm(`Видалити «${d.uk.title}» з магазину? Замовлення з ним лишаться.`)) return;
      await api(`/products/${d.id}`, { method: 'DELETE' });
      await loadProducts();
    });
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const v = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value;
      const id = isNew ? v('id').trim().toLowerCase() : d.id;
      if (isNew && products.some((x) => x.id === id)) { editMsg.textContent = 'Товар з таким кодом уже є.'; return; }
      const body = {
        sort: Number(v('sort')), status: v('status'), kind: v('kind'), course: v('course'), price: Number(v('price')), look: v('look'),
        images, zsu: (form.elements.namedItem('zsu') as HTMLInputElement).checked, link: v('link').trim(), file,
        related: [v('rel0'), v('rel1'), v('rel2')].filter(Boolean),
        options: v('options').split('\n').map((s) => s.split('|').map((x) => x.trim())).filter((a) => a[0]).map(([uk, en]) => ({ uk, en: en || uk })),
        uk: { title: v('uk.title'), text: v('uk.text'), desc: v('uk.desc'), badge: v('uk.badge') },
        en: { title: v('en.title'), text: v('en.text'), desc: v('en.desc'), badge: v('en.badge') },
      };
      try {
        await api(`/products/${id}`, { method: 'PUT', body: JSON.stringify(body) });
        await loadProducts();
        say('Збережено. На сайті зміни з’являться протягом хвилини.');
        setTimeout(() => say(''), 4000);
      } catch (err) { editMsg.textContent = `Не вдалося зберегти: ${(err as Error).message}`; }
    };
    show('edit');
  }

  // ---------- Замовлення ----------
  const filter = q<HTMLSelectElement>('[data-order-filter]');
  filter.insertAdjacentHTML('beforeend', ORDER_STATUSES.map((s) => `<option value="${s}">${ORDER_STATUS_UK[s]}</option>`).join(''));
  filter.addEventListener('change', () => void loadOrders());
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' }) : '—');

  async function loadOrders() {
    const { orders } = await api(`/orders${filter.value ? `?status=${filter.value}` : ''}`) as { orders: Order[] };
    q('[data-orders]').innerHTML = orders.map((o) => {
      const d = o.data;
      const np = d.np ? (d.np.text || [d.np.city, d.np.wh].filter(Boolean).join(', ')) : '';
      const hasEbook = d.lines.some((l) => l.kind === 'ebook');
      return `<details class="adm-order" data-order="${o.id}">
        <summary><b>${esc(o.number)}</b><span>${dt(o.created_at)}</span><span>${esc(d.name)}</span><span class="pill ${o.status}">${ORDER_STATUS_UK[o.status]}</span><span class="sum">${o.total} грн</span></summary>
        <div class="in">
          <dl>
            <dt>Товари</dt><dd>${esc(d.lines.map((l) => `${l.title}${l.option ? ` (${l.option})` : ''} × ${l.qty} = ${l.unit * l.qty} грн`).join('\n'))}</dd>
            ${d.veteran ? `<dt>Знижка</dt><dd>🎖 Військовий/ветеран, 50% (без знижки ${d.subtotal} грн)</dd>` : ''}
            <dt>Оплата</dt><dd>${esc(PAYMENT_UK[o.payment])}${o.paid_at ? ` · оплачено ${dt(o.paid_at)}` : ''}</dd>
            <dt>Телефон</dt><dd>${esc(d.phone || '—')}</dd>
            <dt>Email</dt><dd><a href="mailto:${esc(d.email)}">${esc(d.email)}</a></dd>
            <dt>Telegram</dt><dd>${esc(d.telegram || '—')}</dd>
            ${np ? `<dt>Нова Пошта</dt><dd>${esc(np)}</dd>` : ''}
            ${d.comment ? `<dt>Коментар</dt><dd>${esc(d.comment)}</dd>` : ''}
            ${hasEbook ? `<dt>Е-книга</dt><dd>${o.ebook_sent_at ? `надіслано ${dt(o.ebook_sent_at)}` : 'ще не надіслано'}</dd>` : ''}
            <dt>Джерело</dt><dd>${esc(d.source)} · ${esc(d.lang.toUpperCase())}</dd>
          </dl>
          <div class="row">
            <label>Статус <select data-o-status>${ORDER_STATUSES.map((s) => `<option value="${s}"${s === o.status ? ' selected' : ''}>${ORDER_STATUS_UK[s]}</option>`).join('')}</select></label>
            <label>Нотатки (ТТН, домовленості) <input data-o-note value="${esc(o.note || '')}" /></label>
            <button class="btn btn-cta" type="button" data-o-save>Зберегти</button>
            ${hasEbook ? '<button class="btn btn-line" type="button" data-o-ebook>Надіслати е-книгу ще раз</button>' : ''}
          </div>
          <p class="adm-hint" data-o-msg></p>
        </div>
      </details>`;
    }).join('') || '<p class="adm-empty">Замовлень поки немає.</p>';
    show('orders');
  }
  q('[data-orders]').addEventListener('click', async (e) => {
    const b = e.target as HTMLElement;
    const box = b.closest<HTMLElement>('[data-order]');
    if (!box) return;
    const id = box.dataset.order;
    const m = box.querySelector<HTMLElement>('[data-o-msg]')!;
    try {
      if (b.matches('[data-o-save]')) {
        const r = await api(`/orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status: box.querySelector<HTMLSelectElement>('[data-o-status]')!.value, note: box.querySelector<HTMLInputElement>('[data-o-note]')!.value }) });
        m.textContent = r.lms ? `Збережено. ${r.lms}` : 'Збережено.';
        const st = box.querySelector<HTMLSelectElement>('[data-o-status]')!.value as OrderStatus;
        const pill = box.querySelector('.pill')!; pill.className = `pill ${st}`; pill.textContent = ORDER_STATUS_UK[st];
      } else if (b.matches('[data-o-ebook]')) {
        m.textContent = 'Надсилаємо…';
        m.textContent = (await api(`/orders/${id}/ebook`, { method: 'POST' })).note || 'Готово.';
      }
    } catch (err) { m.textContent = `Помилка: ${(err as Error).message}`; }
  });

  void start();

  // ---------- Учні (LMS, worker/learn.ts) ----------
  interface Student { email: string; name: string; course: string; created_at: string; started_at: string | null; source: string; note: string; done: number; last_at: string | null }
  type LessonQ = { slug: string; title: string; glyph: string; days: string[]; questions: string[] };
  const LESSONS: Record<string, LessonQ[]> = JSON.parse(document.getElementById('lms-lessons')?.textContent || '{}');
  let courses: { id: string; title: string; lessons: number }[] = [];
  let mailOn = false;
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
  const showCreds = (email: string, password: string | null, mailed: boolean, course: string) => {
    const box = q('[data-grant-link]');
    box.hidden = false;
    if (!password) { box.innerHTML = `Курс відкрито для ${esc(email)}. У неї вже є пароль від кабінету: вхід тим самим логіном. Якщо вона його забула, натисніть «Новий пароль» у списку.`; box.scrollIntoView({ block: 'center' }); return; }
    const title = courses.find((c) => c.id === course)?.title ?? '';
    const msgText = `Вітаю! Ваш доступ до курсу «${title}» відкрито.\nКабінет: ${location.origin}/learn\nЛогін: ${email}\nПароль: ${password}\nПароль можна змінити в кабінеті.`;
    box.innerHTML = `<b>Логін:</b> ${esc(email)}<br><b>Пароль:</b> <code class="adm-pw">${esc(password)}</code><br>
      <small>${mailed ? 'Лист з логіном і паролем надіслано учениці.' : 'Лист не надіслано (пошта сайту не увімкнена): перешліть дані учениці самі.'} Пароль показується лише зараз.</small><br>
      <button type="button" class="btn btn-line" data-copy>Скопіювати повідомлення для учениці</button>`;
    box.querySelector('[data-copy]')!.addEventListener('click', () => { void navigator.clipboard.writeText(msgText); box.querySelector('[data-copy]')!.textContent = 'Скопійовано ✓'; });
    box.scrollIntoView({ block: 'center' });
  };
  async function loadStudents() {
    const out = await api('/learn/students');
    courses = out.courses;
    mailOn = out.email;
    q('[data-course-sel]').innerHTML = courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');
    q('[data-mail-note]').textContent = mailOn ? 'Логін і пароль також підуть учениці листом.' : 'Пошта сайту ще не увімкнена: пароль покажемо тут, передайте його учениці самі.';
    const list: Student[] = out.students;
    const total = (id: string) => courses.find((c) => c.id === id)?.lessons ?? 1;
    q('[data-students]').innerHTML = list.map((s) => `
      <div class="adm-item adm-student">
        <span class="t"><b>${esc(s.name || s.email)}</b><small>${esc(s.email)} · ${esc(courses.find((c) => c.id === s.course)?.title ?? s.course)} · з ${day(s.created_at)} · старт темпу ${day(s.started_at)} · ${s.source === 'admin' ? 'вручну' : esc(s.source)}${s.note ? ` · ${esc(s.note)}` : ''}</small>
          <span class="adm-prog"><i style="width:${Math.round((s.done / total(s.course)) * 100)}%"></i></span>
          <small>Пройдено ${s.done} з ${total(s.course)} · остання активність ${day(s.last_at)}</small></span>
        <span class="adm-st-a">
          <button type="button" class="btn btn-line" data-journal="${esc(s.email)}" data-course="${esc(s.course)}" data-name="${esc(s.name || s.email)}">Щоденник</button>
          <button type="button" class="btn btn-line" data-pw="${esc(s.email)}" data-course="${esc(s.course)}">Новий пароль</button>
          <button type="button" class="del" data-revoke="${esc(s.email)}" data-course="${esc(s.course)}">Закрити доступ</button>
        </span>
        <div class="adm-journal" data-journal-box="${esc(s.email)}|${esc(s.course)}" hidden></div>
      </div>`).join('') || '<p class="adm-empty">Учнів ще немає. Відкрийте доступ першій учениці формою вище.</p>';
    show('students');
  }
  async function showJournal(btn: HTMLElement) {
    const box = q(`[data-journal-box="${CSS.escape(`${btn.dataset.journal}|${btn.dataset.course}`)}"]`);
    if (!box.hidden) { box.hidden = true; return; }
    const out = await api(`/learn/journal?email=${encodeURIComponent(btn.dataset.journal!)}&course=${encodeURIComponent(btn.dataset.course!)}`);
    const data = out.lessons as Record<string, { done_at: string | null; updated_at: string; days?: boolean[]; answers?: Record<string, string> }>;
    const lessons = LESSONS[btn.dataset.course!] ?? [];
    const parts = lessons.filter((l) => data[l.slug]).map((l) => {
      const st = data[l.slug];
      const days = st.days ? st.days.filter(Boolean).length : 0;
      const answers = l.questions.map((qq, i) => st.answers?.[String(i)]?.trim() ? `<p class="q">${esc(qq)}</p><p class="a">${esc(st.answers[String(i)])}</p>` : '').join('');
      return `<div class="adm-jl"><h3>${esc(l.glyph)} ${esc(l.title)} <small>${st.done_at ? `пройдено ${day(st.done_at)}` : 'в процесі'}${l.days.length ? ` · практика ${days} з ${l.days.length} днів` : ''} · оновлено ${day(st.updated_at)}</small></h3>${answers || '<p class="adm-hint">Відповідей у щоденнику ще немає.</p>'}</div>`;
    });
    box.innerHTML = parts.join('') || '<p class="adm-hint">Учениця ще не почала записувати.</p>';
    box.hidden = false;
  }
  q<HTMLFormElement>('[data-grant]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    const body = Object.fromEntries(f.entries());
    try {
      const out = await api('/learn/students', { method: 'POST', body: JSON.stringify(body) });
      (e.target as HTMLFormElement).reset();
      await loadStudents();
      showCreds(out.email, out.password, out.mailed, String(body.course));
      say('');
    } catch (err) { say(`Не вдалося: ${(err as Error).message === 'email' ? 'перевірте email' : (err as Error).message}`, true); }
  });
  q('[data-students]').addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const pw = t.closest<HTMLElement>('[data-pw]');
    const jr = t.closest<HTMLElement>('[data-journal]');
    const rev = t.closest<HTMLElement>('[data-revoke]');
    try {
      if (jr) await showJournal(jr);
      if (pw && confirm(`Створити новий пароль для ${pw.dataset.pw}? Старий перестане працювати.${mailOn ? ' Новий піде учениці листом.' : ''}`)) {
        const out = await api('/learn/password', { method: 'POST', body: JSON.stringify({ email: pw.dataset.pw, course: pw.dataset.course, mail: true }) });
        showCreds(pw.dataset.pw!, out.password, out.mailed, pw.dataset.course!);
      }
      if (rev && confirm(`Закрити доступ до курсу для ${rev.dataset.revoke}? Прогрес і щоденник учениці збережуться, доступ можна відкрити знову.`)) {
        await api(`/learn/students?email=${encodeURIComponent(rev.dataset.revoke!)}&course=${encodeURIComponent(rev.dataset.course!)}`, { method: 'DELETE' });
        await loadStudents();
      }
    } catch (err) { say(`Помилка: ${(err as Error).message}`, true); }
  });
}
