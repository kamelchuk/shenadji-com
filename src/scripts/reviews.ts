// Слайдер відгуків по колу: стрілки, крапки, свайп, автопрокрутка (пауза при наведенні й фокусі).
// Без JS відгуки просто гортаються вбік. Якщо ввімкнено «зменшити рух», автопрокрутки немає.

const root = document.querySelector<HTMLElement>('[data-rv]');
const track = root?.querySelector<HTMLElement>('.rv-track');
const originals = track ? Array.from(track.children) as HTMLElement[] : [];
const n = originals.length;

if (root && track && n > 1) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clone = (el: HTMLElement) => {
    const c = el.cloneNode(true) as HTMLElement;
    c.setAttribute('aria-hidden', 'true');
    c.setAttribute('inert', '');
    return c;
  };
  // Копії з обох боків дають безшовне коло: [копії] [оригінали] [копії].
  track.prepend(...originals.map(clone));
  track.append(...originals.map(clone));
  root.classList.add('on');

  const dotsBox = root.querySelector<HTMLElement>('.rv-dots')!;
  const dots = originals.map((_, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rv-dot';
    b.setAttribute('aria-label', String(k + 1));
    b.addEventListener('click', () => { i = n + k; place(true); });
    dotsBox.append(b);
    return b;
  });

  let i = n;
  const step = () => originals[0].offsetWidth + (parseFloat(getComputedStyle(track).columnGap) || 0);
  const place = (anim: boolean) => {
    track.style.transition = anim && !reduce ? '' : 'none';
    track.style.transform = `translateX(${-i * step()}px)`;
    const k = ((i % n) + n) % n;
    dots.forEach((d, j) => d.setAttribute('aria-current', String(j === k)));
  };
  // Вийшли на копії — тихо повертаємось на той самий відгук серед оригіналів.
  const normalize = () => {
    if (i >= 2 * n || i < n) {
      i = ((i - n) % n + n) % n + n;
      place(false);
      void track.offsetWidth;
    }
  };
  const go = (d: number) => { normalize(); i += d; place(true); };

  track.addEventListener('transitionend', (e) => { if (e.target === track) normalize(); });
  root.querySelector('[data-rv-prev]')!.addEventListener('click', () => go(-1));
  root.querySelector('[data-rv-next]')!.addEventListener('click', () => go(1));
  window.addEventListener('resize', () => place(false));

  let x0: number | null = null;
  track.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  track.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  });

  let timer = 0;
  let hold = false;
  const stop = () => window.clearInterval(timer);
  const start = () => {
    stop();
    if (!reduce && !hold && !document.hidden) timer = window.setInterval(() => go(1), 6500);
  };
  root.addEventListener('mouseenter', () => { hold = true; stop(); });
  root.addEventListener('mouseleave', () => { hold = false; start(); });
  root.addEventListener('focusin', () => { hold = true; stop(); });
  root.addEventListener('focusout', () => { hold = false; start(); });
  document.addEventListener('visibilitychange', start);

  place(false);
  start();
}
