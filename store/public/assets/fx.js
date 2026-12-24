// 3D effects: card tilt, "Add" par udta ₹ coin, aur live 3D hero ki taiyari. Ye file na chale to bhi site poori chalti hai.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = document.querySelector('.hero');
  if (hero && window.WebGL2RenderingContext) {
    hero.classList.add('want-3d');                 // 3D aane tak CSS wale tags na chamkein
    setTimeout(() => { if (!hero.classList.contains('has-3d')) hero.classList.remove('want-3d'); }, 6000);
  }
  if (reduce) return;

  // ---------- scroll par cards 3D mein palat kar aate hain (sirf neeche wale, upar wale turant) ----------
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(list => list.forEach(({ isIntersecting, target }) => {
      if (!isIntersecting) return;
      io.unobserve(target);
      target.classList.add('in');
      setTimeout(() => target.classList.remove('reveal', 'in'), 1300);   // baad mein tilt / hover normal
    }), { rootMargin: '0px 0px -6% 0px' });
    const seen = new WeakSet();
    const watch = () => document.querySelectorAll('.grid .card, .why-card, .step, .cta-card, .faq details, .sec-head, .bm, .shop-head').forEach(el => {
      if (seen.has(el) || !el.offsetParent) return;
      seen.add(el);
      if (el.getBoundingClientRect().top < innerHeight) return;
      el.style.setProperty('--d', `${([...el.parentElement.children].indexOf(el) % 4) * 80}ms`);
      // lambe block (phone par) kam jhukte hain, warna neeche ka hissa bahut door chala jaata hai
      const h = el.offsetHeight;
      if (h > 320) el.style.setProperty('--tilt', `${(-Math.asin(88 / h) * 180 / Math.PI).toFixed(1)}deg`);
      el.classList.add('reveal');
      io.observe(el);
    });
    let queued = false;
    new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; watch(); }); } })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    watch();
  }

  // ---------- 3D tilt (sirf mouse / trackpad) ----------
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const VARS = ['--rx', '--ry', '--px', '--py', '--mx', '--my'];
  let cur = null;
  const reset = () => { if (cur) VARS.forEach(v => cur.style.removeProperty(v)); cur = null; };
  document.addEventListener('pointermove', e => {
    if (!fine.matches) return;
    const el = e.target.closest?.('.grid:not(.mini) .card, .why-card, .step, .pd-media');
    if (el !== cur) reset();
    if (!el) return;
    cur = el;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    const set = (k, v) => el.style.setProperty(k, v);
    set('--rx', `${(-y * 8).toFixed(2)}deg`); set('--ry', `${(x * 9).toFixed(2)}deg`);
    set('--px', `${(x * 16).toFixed(1)}px`); set('--py', `${(y * 12).toFixed(1)}px`);
    set('--mx', `${((x + .5) * 100).toFixed(1)}%`); set('--my', `${((y + .5) * 100).toFixed(1)}%`);
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', reset);

  // ---------- "Add" dabate hi coin cart mein udta hai ----------
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-add], #addCart'), cart = document.querySelector('#openCart');
    if (!b || !cart || !b.animate) return;
    const a = b.getBoundingClientRect(), z = cart.getBoundingClientRect();
    const coin = document.createElement('i');
    coin.className = 'fly-coin'; coin.textContent = '₹'; coin.setAttribute('aria-hidden', 'true');
    coin.style.left = `${a.left + a.width / 2 - 18}px`; coin.style.top = `${a.top + a.height / 2 - 18}px`;
    document.body.append(coin);
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
    coin.animate([
      { transform: 'translate(0,0) rotateY(0deg) scale(1)' },
      { transform: `translate(${dx * .45}px,${dy * .5 - 100}px) rotateY(540deg) scale(1.35)`, offset: .45 },
      { transform: `translate(${dx}px,${dy}px) rotateY(1080deg) scale(.4)` },
    ], { duration: 800, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => coin.remove();
  }, true);
})();
