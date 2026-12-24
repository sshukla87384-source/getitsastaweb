// Home page ka "Bachat Meter": tools chuno, MRP vs humara price aur bachat turant, 3D coin stack ke saath.
(() => {
  const root = document.querySelector('#bachat');
  if (!root || typeof GIS === 'undefined') return;
  const { $, $$, esc, tile, paint } = GIS;
  const t = (k, v) => GIS.t(k, v), money = (a, b) => GIS.money(a, b);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let items = [], picked = new Set(), shown = { price: 0, mrp: 0 }, raf = 0;

  const cheapest = p => { const ok = p.plans.filter(x => x.in_stock); return (ok.length ? ok : p.plans).reduce((a, x) => (x.price < a.price ? x : a)); };

  function totals() {
    const sel = items.filter(i => picked.has(i.p.id));
    const sum = k => sel.reduce((a, i) => a + i.pl[k], 0);
    return { sel, price: sum('price'), mrp: sum('mrp'), usd: Math.round(sum('usd') * 100) / 100, usdMrp: Math.round(sum('usd_mrp') * 100) / 100 };
  }

  function paintNumbers(T) {
    cancelAnimationFrame(raf);
    const from = { ...shown }, start = performance.now(), ms = reduce ? 0 : 520;
    const frame = now => {
      const k = ms ? Math.min(1, (now - start) / ms) : 1, e = 1 - Math.pow(1 - k, 3);
      shown = { price: Math.round(from.price + (T.price - from.price) * e), mrp: Math.round(from.mrp + (T.mrp - from.mrp) * e) };
      const usd = T.price ? shown.price / T.price * T.usd : 0, usdMrp = T.mrp ? shown.mrp / T.mrp * T.usdMrp : 0;
      $('#bmMrp').textContent = money(shown.mrp, usdMrp);
      $('#bmPrice').textContent = money(shown.price, usd);
      $('#bmSave').textContent = money(Math.max(0, shown.mrp - shown.price), Math.max(0, usdMrp - usd));
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  // har ₹100 bachat = ek coin (zyada se zyada 16)
  function stack(saved) {
    const box = $('#bmStack'), want = saved > 0 ? Math.max(1, Math.min(16, Math.round(saved / 100))) : 0;
    let have = box.children.length;
    while (have < want) { const c = document.createElement('i'); c.className = 'bm-coin'; c.style.setProperty('--i', have); c.style.setProperty('--d', `${(have % 6) * 45}ms`); box.append(c); have++; }
    while (have > want) { box.lastElementChild.remove(); have--; }
    box.dataset.n = want;
  }

  function update() {
    const T = totals(), saved = T.mrp - T.price;
    $$('#bmChips button').forEach(b => b.setAttribute('aria-pressed', String(picked.has(+b.dataset.id))));
    paintNumbers(T);
    stack(saved);
    $('#bmPct').textContent = saved > 0 ? `−${Math.round(saved / T.mrp * 100)}%` : '';
    $('#bmPct').hidden = !(saved > 0);
    $('#bmHint').hidden = picked.size > 0;
    $('#bmAdd').disabled = !picked.size;
  }

  function build() {
    $('#bmChips').innerHTML = items.map(({ p }) => `<button type="button" data-id="${p.id}" aria-pressed="false">${tile(p, 'bm-ico')}<span>${esc(p.name)}</span></button>`).join('');
    paint($('#bmChips'));
    $$('#bmChips button').forEach(b => {
      b.onclick = () => { const id = +b.dataset.id; if (picked.has(id)) picked.delete(id); else picked.add(id); update(); };
    });
    update();
  }

  GIS.storeData.then(d => {
    items = d.products.filter(p => p.plans.length).slice(0, 12).map(p => ({ p, pl: cheapest(p) })).filter(i => i.pl.in_stock && i.pl.mrp > i.pl.price);
    if (items.length < 2) return;
    for (const n of ['ChatGPT Plus', 'Canva Pro']) { const i = items.find(x => x.p.name === n); if (i) picked.add(i.p.id); }
    root.hidden = false;
    build();
    $('#bmAdd').addEventListener('click', () => {
      const have = new Set(GIS.cart.state().items.map(c => c.planId));
      totals().sel.forEach(i => { if (!have.has(i.pl.id)) GIS.cart.add(i.pl.id); });
      GIS.cart.open();
    });
    document.addEventListener('gis-locale', build);
  }).catch(() => {});
})();
