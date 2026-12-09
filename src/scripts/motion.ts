// Легкі анімації для версій головної (/lab): поява при скролі, паралакс, лічильники.
// Без бібліотек. Якщо в системі ввімкнено «зменшити рух», нічого не робить: усе видно одразу.

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!reduce && 'IntersectionObserver' in window) {
  const root = document.documentElement;
  root.classList.add('motion');

  // Номер елемента в групі для послідовної появи.
  document.querySelectorAll<HTMLElement>('[data-stagger]').forEach((group) => {
    Array.from(group.children).forEach((child, i) => (child as HTMLElement).style.setProperty('--i', String(i)));
  });

  // Лічильники: «25+» рахує від 0 до 25, коли блок з'являється.
  const countUp = (el: HTMLElement) => {
    const text = el.textContent ?? '';
    const m = text.match(/\d+/);
    if (!m) return;
    const target = Number(m[0]);
    const start = performance.now();
    const dur = 1400;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = text.replace(m[0], String(Math.round(target * eased)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.classList.add('in');
        el.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp);
        // Після появи прибираємо затримки, щоб hover реагував одразу.
        window.setTimeout(() => el.classList.add('done'), 1600);
        io.unobserve(el);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0 },
  );
  document.querySelectorAll('[data-reveal], [data-stagger]').forEach((el) => io.observe(el));

  // Паралакс: зсув відносно центру екрана, лише для видимих елементів.
  const layers = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax], [data-parallax-img]'));
  let queued = false;
  const update = () => {
    queued = false;
    const vh = window.innerHeight;
    for (const el of layers) {
      const box = (el.parentElement ?? el).getBoundingClientRect();
      if (box.bottom < -100 || box.top > vh + 100) continue;
      const speed = el.dataset.parallax !== undefined ? Number(el.dataset.parallax) : 0.08;
      const offset = box.top + box.height / 2 - vh / 2;
      el.style.setProperty('--py', `${(-offset * speed).toFixed(1)}px`);
    }
  };
  const onScroll = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  if (layers.length) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }
}
