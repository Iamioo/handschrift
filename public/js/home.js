// Startseite: Einblenden beim Scrollen und „Jetzt lernen“ scrollt zu den Werkzeugen.

const io = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' })
  : null;

let started = false;

export function openHome() {
  const items = document.querySelectorAll('#view-home .reveal:not(.in)');
  items.forEach((el, i) => {
    // Elemente in derselben Reihe kommen kurz nacheinander.
    el.style.transitionDelay = `${(i % 4) * 70}ms`;
    if (io) io.observe(el); else el.classList.add('in');
  });
  if (started) return;
  started = true;
  document.getElementById('home-start').addEventListener('click', () => {
    const target = document.getElementById('features');
    const top = target.getBoundingClientRect().top + scrollY - document.querySelector('.topbar').offsetHeight - 8;
    scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
