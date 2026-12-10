// Кабінет навчання в браузері: вхід, прогрес, практика «Сім днів», щоденник. Сервер: worker/learn.ts.
// Де зберігається прогрес:
//   учасниця увійшла → на сервері (D1), видно з будь-якого пристрою;
//   демо-прев'ю або безкоштовний урок без входу → localStorage цього браузера.

interface LessonState { done?: boolean; days?: boolean[]; answers?: Record<string, string> }
interface Me {
  ok: boolean; demo?: boolean; login?: boolean;
  user: { email: string; name: string } | null;
  courses?: { id: string; started_at: string | null; pace: { week: number; total: number; lessons: string[] } }[];
}

const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s);
const $$ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)];
const readJSON = <T>(id: string): T => JSON.parse(document.getElementById(id)!.textContent || '{}');

let mePromise: Promise<Me> | null = null;
function getMe(): Promise<Me> {
  mePromise ??= fetch('/api/learn/me', { credentials: 'same-origin' })
    .then((r) => r.json() as Promise<Me>)
    .catch(() => ({ ok: false, user: null, demo: false }) as Me);
  return mePromise;
}

class Store {
  mode: 'server' | 'local' = 'local';
  data: Record<string, LessonState> = {};
  private key: string;
  private timers = new Map<string, number>();
  private pending = new Map<string, Record<string, unknown>>();
  onStatus: (s: 'saving' | 'saved' | 'error') => void = () => {};

  constructor(public course: string) { this.key = `lms:${course}`; }

  async load(me: Me) {
    const enrolled = !!me.user && !!me.courses?.some((c) => c.id === this.course);
    if (enrolled) {
      try {
        const r = await fetch(`/api/learn/progress?course=${encodeURIComponent(this.course)}`, { credentials: 'same-origin' });
        const out = await r.json();
        if (out.ok) { this.mode = 'server'; this.data = out.lessons; return this; }
      } catch { /* падаємо в localStorage */ }
    }
    this.mode = 'local';
    try { this.data = JSON.parse(localStorage.getItem(this.key) || '{}'); } catch { this.data = {}; }
    return this;
  }

  get(lesson: string): LessonState { return this.data[lesson] ?? {}; }
  doneCount() { return Object.values(this.data).filter((l) => l.done).length; }

  save(lesson: string, patch: { done?: boolean; days?: boolean[]; answers?: Record<string, string> }, delay = 0) {
    const cur = { ...this.get(lesson) };
    if (patch.done !== undefined) cur.done = patch.done;
    if (patch.days) cur.days = patch.days;
    if (patch.answers) cur.answers = { ...(cur.answers ?? {}), ...patch.answers };
    this.data[lesson] = cur;
    if (this.mode === 'local') {
      try { localStorage.setItem(this.key, JSON.stringify(this.data)); this.onStatus('saved'); } catch { this.onStatus('error'); }
      return;
    }
    const merged = { ...(this.pending.get(lesson) ?? {}), ...patch };
    if (patch.answers) merged.answers = { ...((this.pending.get(lesson)?.answers as Record<string, string>) ?? {}), ...patch.answers };
    this.pending.set(lesson, merged);
    clearTimeout(this.timers.get(lesson));
    this.onStatus('saving');
    this.timers.set(lesson, window.setTimeout(() => void this.flush(lesson), delay));
  }

  async flush(lesson: string) {
    const body = this.pending.get(lesson);
    if (!body) return;
    this.pending.delete(lesson);
    try {
      const r = await fetch('/api/learn/progress', {
        method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ course: this.course, lesson, ...body }),
      });
      if (!r.ok) throw new Error(String(r.status));
      this.onStatus('saved');
    } catch {
      // Не загубити написане: повертаємо в чергу і пробуємо ще раз пізніше.
      this.pending.set(lesson, { ...body, ...(this.pending.get(lesson) ?? {}) });
      this.onStatus('error');
      this.timers.set(lesson, window.setTimeout(() => void this.flush(lesson), 5000));
    }
  }

  flushAll() { for (const l of [...this.pending.keys()]) void this.flush(l); }
}

/** Позначки «пройдено» в змісті курсу. */
function markOutline(store: Store) {
  for (const a of $$('[data-lesson]')) a.classList.toggle('is-done', !!store.get(a.dataset.lesson!).done);
  for (const el of $$('[data-done]')) el.textContent = String(store.doneCount());
}

function showBanners(me: Me, enrolled: boolean, freeHere = false) {
  const demo = $('[data-banner="demo"]');
  if (demo) demo.hidden = !me.demo;
  const locked = $('[data-banner="locked"]');
  if (locked) locked.hidden = !!me.demo || enrolled || freeHere;
}

// ---------- Сторінка курсу ----------
export async function initCourse() {
  const meta = readJSON<{ course: string; lessons: { slug: string; title: string; glyph: string; module: number; kind: string }[]; pace: string[][]; free: string[] }>('ln-meta');
  const me = await getMe();
  const store = await new Store(meta.course).load(me);
  const mine = me.courses?.find((c) => c.id === meta.course);
  const enrolled = !!mine || !!me.demo;
  showBanners(me, !!mine);
  const params = new URLSearchParams(location.search);
  const locked = params.get('locked');
  if (locked && !enrolled) {
    const b = $('[data-banner="locked"] b');
    const l = meta.lessons.find((x) => x.slug === locked);
    if (b && l) b.textContent = `Урок «${l.title}» відкривається після запису на курс.`;
    $('[data-banner="locked"]')?.scrollIntoView({ block: 'center' });
  }
  const login = $<HTMLAnchorElement>('[data-login-link]');
  if (login) { login.hidden = !!me.user; login.href = `/learn?next=${encodeURIComponent(location.pathname)}`; }

  // Замки на закритих уроках для тих, хто не записаний.
  if (!enrolled) for (const a of $$('[data-lesson]')) if (!meta.free.includes(a.dataset.lesson!)) a.classList.add('is-locked');

  markOutline(store);
  const total = meta.lessons.length;
  const done = store.doneCount();
  const pct = Math.round((done / total) * 100);
  $('[data-ring]')?.style.setProperty('--p', String(pct));
  const pctEl = $('[data-pct]'); if (pctEl) pctEl.textContent = `${pct}%`;

  // «Продовжити»: перший непройдений урок після останнього пройденого (пропущені раніше не тягнуть назад).
  let lastDone = -1;
  meta.lessons.forEach((l, i) => { if (store.get(l.slug).done) lastDone = i; });
  const nextL = meta.lessons.slice(lastDone + 1).find((l) => !store.get(l.slug).done)
    ?? meta.lessons.find((l) => !store.get(l.slug).done) ?? meta.lessons[meta.lessons.length - 1];
  const cont = $<HTMLAnchorElement>('[data-continue]');
  if (cont && done > 0) { cont.href = `/learn/${meta.course}/${nextL.slug}`; cont.textContent = `Продовжити: ${nextL.glyph ? nextL.glyph + ' ' : ''}${nextL.title}`; }
  if (cont && !enrolled) { cont.href = `/learn/${meta.course}/${meta.free[0]}`; cont.textContent = 'Відкрити перший урок'; }

  const who = $('[data-who]');
  if (who && me.user) { who.hidden = false; who.textContent = `Ви увійшли як ${me.user.email}`; }

  // Тиждень за темпом: від дати старту (учасниця) або від першого непройденого уроку (демо).
  const weekBox = $('[data-week]');
  if (weekBox && enrolled) {
    let week = mine?.pace.week ?? 1;
    let slugs = mine?.pace.lessons ?? [];
    if (!mine) {
      const wi = meta.pace.findIndex((w) => w.some((s) => !store.get(s).done));
      week = (wi < 0 ? meta.pace.length - 1 : wi) + 1;
      slugs = meta.pace[week - 1];
    }
    $('[data-week-n]')!.textContent = String(week);
    $('[data-week-cards]')!.innerHTML = slugs.map((s) => {
      const l = meta.lessons.find((x) => x.slug === s)!;
      const st = store.get(s);
      const days = st.days?.filter(Boolean).length ?? 0;
      return `<a class="ln-wcard${st.done ? ' is-done' : ''}" href="/learn/${meta.course}/${s}">
        <span class="g">${l.glyph || '✦'}</span><span><b>${l.title}</b><small>${st.done ? 'Пройдено ✓' : l.kind === 'rune' ? `Практика: ${days} з 7 днів` : 'Читати урок'}</small></span></a>`;
    }).join('');
    weekBox.hidden = false;
  }
}

// ---------- Урок ----------
export async function initLesson() {
  const L = readJSON<{ course: string; slug: string; title: string; days: string[]; questions: string[]; total: number; free: boolean; lessons: string[] }>('ln-lesson');
  const me = await getMe();
  const store = await new Store(L.course).load(me);
  showBanners(me, true, L.free);
  markOutline(store);
  const bar = $('[data-bar]');
  const setBar = () => { if (bar) bar.style.width = `${Math.round((store.doneCount() / L.total) * 100)}%`; markOutline(store); };
  setBar();
  const st = store.get(L.slug);

  // Позначка збереження біля полів.
  const status = document.createElement('p');
  status.className = 'ln-save'; status.setAttribute('aria-live', 'polite');
  store.onStatus = (s) => {
    status.textContent = s === 'saving' ? 'Зберігаю…' : s === 'saved' ? (store.mode === 'server' ? 'Збережено в кабінеті' : 'Збережено в цьому браузері') : 'Немає зв’язку, збережу, щойно з’явиться';
    status.classList.toggle('err', s === 'error');
  };

  // Сім днів практики.
  const daysBox = $('[data-days]');
  if (daysBox && L.days.length) {
    const days = L.days.map((_, i) => !!st.days?.[i]);
    daysBox.className = 'ln-days';
    daysBox.innerHTML = `<div class="ln-days-h"><h3>Сім днів практики</h3><span class="ln-days-n"><b data-days-n>${days.filter(Boolean).length}</b> з ${L.days.length}</span></div>
      <ol>${L.days.map((t, i) => `<li><label class="ln-day${days[i] ? ' on' : ''}"><input type="checkbox" ${days[i] ? 'checked' : ''} data-day="${i}" />
        <span class="ln-day-k">День ${i + 1}</span><span class="ln-day-t">${escapeHtml(t)}</span><span class="ln-check" aria-hidden="true"></span></label></li>`).join('')}</ol>`;
    daysBox.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.matches('[data-day]')) return;
      days[Number(t.dataset.day)] = t.checked;
      t.closest('.ln-day')!.classList.toggle('on', t.checked);
      $('[data-days-n]')!.textContent = String(days.filter(Boolean).length);
      store.save(L.slug, { days: [...days] });
    });
  }

  // Щоденник: питання уроку з полями, автозбереження.
  const jBox = $('[data-journal]');
  if (jBox && L.questions.length) {
    const answers = st.answers ?? {};
    jBox.className = 'ln-journal';
    jBox.innerHTML = `<p class="ln-journal-i">Ваші відповіді бачите лише ви. Пишіть чесно і коротко, можна повертатися й дописувати протягом тижня.</p>
      ${L.questions.map((q, i) => `<label class="ln-q"><span><b>${i + 1}.</b> ${escapeHtml(q)}</span>
        <textarea rows="3" data-q="${i}" placeholder="Мої думки…">${escapeHtml(answers[String(i)] ?? '')}</textarea></label>`).join('')}`;
    jBox.appendChild(status);
    const grow = (ta: HTMLTextAreaElement) => { ta.style.height = 'auto'; ta.style.height = `${Math.max(ta.scrollHeight, 84)}px`; };
    for (const ta of $$<HTMLTextAreaElement>('textarea', jBox)) grow(ta);
    jBox.addEventListener('input', (e) => {
      const ta = e.target as HTMLTextAreaElement;
      if (!ta.matches('[data-q]')) return;
      grow(ta);
      store.save(L.slug, { answers: { [ta.dataset.q!]: ta.value } }, 1200);
    });
  } else if (daysBox) daysBox.appendChild(status);

  // Урок пройдено.
  const btn = $<HTMLButtonElement>('[data-done-btn]');
  const finish = $('[data-finish]');
  const paint = (done: boolean) => {
    if (!btn || !finish) return;
    finish.classList.toggle('is-done', done);
    btn.textContent = done ? 'Пройдено ✓ (зняти позначку)' : 'Урок пройдено';
    btn.classList.toggle('btn-cta', !done); btn.classList.toggle('btn-line', done);
    $('[data-finish-t]')!.textContent = done ? 'Урок пройдено. Дякуємо собі за цей крок.' : 'Прожили цей урок?';
  };
  paint(!!st.done);
  btn?.addEventListener('click', () => {
    const done = !store.get(L.slug).done;
    store.save(L.slug, { done });
    paint(done);
    setBar();
    if (done) $('[data-next]')?.classList.add('pulse');
  });
  addEventListener('pagehide', () => store.flushAll());

  // Зміст на телефоні: висувна панель.
  const side = $('[data-side]');
  const scrim = $('.ln-scrim');
  const openBtn = $('[data-toc-open]');
  const toggle = (open: boolean) => {
    side?.classList.toggle('open', open);
    if (scrim) scrim.hidden = !open;
    openBtn?.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('ln-noscroll', open);
  };
  openBtn?.addEventListener('click', () => toggle(true));
  for (const c of $$('[data-toc-close]')) c.addEventListener('click', () => toggle(false));
  $('.lo-item.is-current')?.scrollIntoView({ block: 'center' });
  window.scrollTo(0, 0);
}

// ---------- Кабінет (/learn) ----------
export async function initHome() {
  const home = readJSON<{ courses: { id: string; total: number }[] }>('ln-home');
  const me = await getMe();
  $('[data-loading]')!.hidden = true;
  showBanners(me, true);
  const courses = me.demo && !me.user ? home.courses.map((c) => ({ id: c.id })) : (me.courses ?? []);
  const next = new URLSearchParams(location.search).get('next') ?? '';
  if (me.user || me.demo) {
    if (me.user && next.startsWith('/learn/')) { location.replace(next); return; }
    if (me.user?.name) { $('[data-hello]')!.textContent = `Вітаю, ${me.user.name}`; }
    $('[data-courses]')!.hidden = false;
    $('[data-logout]')!.hidden = !me.user;
    for (const c of courses) {
      const card = $(`[data-course-card="${c.id}"]`);
      if (!card) continue;
      card.hidden = false;
      const store = await new Store(c.id).load(me);
      const total = home.courses.find((x) => x.id === c.id)?.total ?? 1;
      const done = store.doneCount();
      $('[data-card-bar]', card)!.style.width = `${Math.round((done / total) * 100)}%`;
      $('[data-card-n]', card)!.textContent = done ? `Пройдено ${done} з ${total}` : 'Ще не розпочато';
    }
    $('[data-none]')!.hidden = courses.length > 0;
    $('[data-logout]')?.addEventListener('click', async () => {
      await fetch('/api/learn/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
      location.href = '/learn';
    });
    if (me.user) return;
    if (me.demo) return;
  }

  // Вхід за кодом.
  const form = $<HTMLFormElement>('[data-login]')!;
  form.hidden = false;
  const err = $('[data-err]', form)!;
  const say = (t: string) => { err.textContent = t; err.hidden = !t; };
  const stepEmail = $('[data-step="email"]', form)!;
  const stepCode = $('[data-step="code"]', form)!;
  const email = $<HTMLInputElement>('input[name="email"]', form)!;
  const code = $<HTMLInputElement>('input[name="code"]', form)!;
  let busy = false;
  if (me.login === false) say('Вхід за кодом з пошти ще налаштовується. Напишіть Шені, і вона надішле вам посилання для входу.');
  $('[data-back]', form)?.addEventListener('click', () => { stepCode.hidden = true; stepEmail.hidden = false; say(''); email.focus(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    say('');
    busy = true;
    try {
      if (!stepEmail.hidden) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) { say('Перевірте адресу пошти.'); return; }
        const r = await fetch('/api/learn/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.value.trim(), next }) });
        const out = await r.json().catch(() => ({}));
        if (out.error === 'mail off') { say('Вхід за кодом з пошти ще налаштовується. Напишіть Шені, і вона надішле вам посилання для входу.'); return; }
        if (!out.ok) { say('Не вдалося надіслати код. Спробуйте ще раз за хвилину.'); return; }
        stepEmail.hidden = true; stepCode.hidden = false; code.focus();
      } else {
        const r = await fetch('/api/learn/verify', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.value.trim(), code: code.value.trim() }) });
        const out = await r.json().catch(() => ({}));
        if (!out.ok) { say(out.error === 'code' ? 'Код не підходить. Перевірте цифри.' : 'Код застарів. Отримайте новий.'); return; }
        location.href = next.startsWith('/learn/') ? next : '/learn';
      }
    } finally { busy = false; }
  });
}

// ---------- Вхід за посиланням ----------
export function initEnter() {
  const form = $<HTMLFormElement>('[data-enter]')!;
  const err = $('[data-err]', form)!;
  const params = new URLSearchParams(location.search);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await fetch('/api/learn/enter', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: params.get('t') ?? '' }) });
    const out = await r.json().catch(() => ({}));
    if (!out.ok) { err.hidden = false; err.innerHTML = 'Посилання застаріло або вже використане. <a href="/learn">Увійти за кодом з пошти</a> або попросіть Шену надіслати нове.'; return; }
    const next = params.get('next') ?? '';
    location.href = /^\/learn[\w/-]*$/.test(next) ? next : '/learn';
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
