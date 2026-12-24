// Tool Finder: do sawaal (kaam + budget) → 3D cards mein best tools. Sab kuch live catalog se banta hai.
(() => {
  const root = document.querySelector('#finder');
  if (!root || typeof GIS === 'undefined' || !GIS.storeData) return;
  const { $, $$, esc, cover, paint, productUrl } = GIS;
  const t = (k, v) => GIS.t(k, v), money = (a, b) => GIS.money(a, b);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let products = [], cats = [], step = 1, cat = '', cap = 0;

  const inStock = p => { const ok = p.plans.filter(x => x.in_stock); return ok.length ? ok : p.plans; };
  const monthly = pl => pl.price / Math.max(1, (pl.days || 30) / 30);
  const best = p => inStock(p).reduce((a, x) => (monthly(x) < monthly(a) || (monthly(x) === monthly(a) && x.price < a.price) ? x : a));
  const usdPer = () => { const pl = products[0]?.plans[0]; return pl && pl.price ? pl.usd / pl.price : 0.011; };
  const amount = inr => money(inr, Math.round(inr * usdPer() * 100) / 100);

  function results() {
    const list = products.filter(p => p.category === cat).map(p => { const pl = best(p); return { p, pl, m: monthly(pl), off: pl.mrp > pl.price ? 1 - pl.price / pl.mrp : 0 }; });
    const fit = list.filter(x => !cap || x.m <= cap);
    const rank = (a, b) => (b.p.tag ? 1 : 0) - (a.p.tag ? 1 : 0) || b.off - a.off || a.m - b.m;
    return fit.length ? { list: fit.sort(rank).slice(0, 3), over: false } : { list: list.sort((a, b) => a.m - b.m).slice(0, 3), over: true };
  }

  const head = q => `<div class="tf-head">
      ${step > 1 ? `<button type="button" class="tf-back" data-back>← ${esc(t('tf_back'))}</button>` : '<span></span>'}
      <p class="tf-q">${esc(q)}</p>
      <span class="tf-dots" aria-hidden="true">${[1, 2].map(i => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</span></div>`;

  function view() {
    if (step === 1) return `${head(t('tf_q1'))}<div class="tf-cards">${cats.map(c => `<button type="button" class="tf-card" data-cat="${esc(c.name)}">
        ${cover(c.first, 'cover tf-art')}<strong>${esc(c.name)}</strong><small>${esc(t('tf_count', { n: c.n }))}</small></button>`).join('')}</div>`;
    if (step === 2) return `${head(t('tf_q2'))}<div class="tf-cards budget">${[[500, 1], [1500, 2], [0, 3]].map(([v, k]) => `<button type="button" class="tf-card" data-cap="${v}">
        <span class="tf-coins" aria-hidden="true">${'<i></i>'.repeat(k * 2)}</span><strong>${esc(v ? t('tf_b1', { a: amount(v) }) : t('tf_b3'))}</strong></button>`).join('')}</div>`;
    const r = results();
    return `${head(t('tf_result'))}${r.over ? `<p class="tf-note">${esc(t('tf_none'))}</p>` : ''}<ul class="tf-results">${r.list.map((x, i) => `<li class="tf-res">
        ${i === 0 && !r.over ? `<span class="tf-top">★ ${esc(t('tf_top'))}</span>` : ''}
        <a href="${productUrl(x.p)}" tabindex="-1" aria-hidden="true">${cover(x.p, 'cover tf-art')}</a>
        <a class="tf-name" href="${productUrl(x.p)}">${esc(x.p.name)}</a>
        <p>${esc(x.p.description)}</p>
        <div class="tf-price"><b>${money(x.pl.price, x.pl.usd)}</b><span>${esc(x.pl.label)}</span>${x.pl.days > 45 ? `<small>${esc(t('tf_month', { x: amount(Math.round(x.m)) }))}</small>` : ''}</div>
        <div class="tf-actions"><a class="btn btn-ghost" href="${productUrl(x.p)}">${esc(t('tf_view'))}</a>${x.pl.in_stock ? `<button type="button" class="btn btn-primary" data-add="${x.pl.id}">${esc(t('tf_add'))}</button>` : ''}</div></li>`).join('')}</ul>
      <button type="button" class="btn btn-ghost tf-again" data-again>${esc(t('tf_again'))}</button>`;
  }

  function show(dir = 1, focus = false) {
    const stage = $('#tfStage');
    stage.innerHTML = `<div class="tf-view${reduce || !dir ? '' : dir > 0 ? ' in-next' : ' in-prev'}">${view()}</div>`;
    paint(stage);
    $$('[data-cat]', stage).forEach(b => { b.onclick = () => go(b, () => { cat = b.dataset.cat; step = 2; }); });
    $$('[data-cap]', stage).forEach(b => { b.onclick = () => go(b, () => { cap = +b.dataset.cap; step = 3; }); });
    $$('[data-back]', stage).forEach(b => { b.onclick = () => { step -= 1; show(-1, true); }; });
    $$('[data-again]', stage).forEach(b => { b.onclick = () => { step = 1; show(-1, true); }; });
    $$('[data-add]', stage).forEach(b => { b.onclick = () => GIS.cart.add(+b.dataset.add, b); });
    if (focus) stage.querySelector('button, a')?.focus({ preventScroll: true });
    if (!reduce && matchMedia('(pointer:fine)').matches) $$('.tf-card, .tf-res', stage).forEach(tilt);
  }
  // chuna hua card ek chakkar lagata hai, phir agla sawaal
  function go(el, apply) {
    apply();
    if (reduce) return show(1, true);
    el.classList.add('chosen');
    setTimeout(() => show(1, true), 330);
  }
  function tilt(el) {
    el.onpointermove = e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - .5) * -10}deg`);
      el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 12}deg`);
    };
    el.onpointerleave = () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); };
  }

  GIS.storeData.then(d => {
    products = d.products.filter(p => p.plans.length);
    cats = [...new Set(products.map(p => p.category))].map(name => { const list = products.filter(p => p.category === name); return { name, n: list.length, first: list[0] }; });
    if (cats.length < 2) return;
    root.hidden = false;
    show(0);
    document.addEventListener('gis-locale', () => show(0));
  }).catch(() => {});
})();
