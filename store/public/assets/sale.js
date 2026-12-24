// Special sale counter: Admin → Coupons mein jis coupon par "sale countdown" tick ho, uski asli expiry tak
// 3D flip-clock. Countdown kabhi khud reset nahi hota — expiry par sale aur coupon dono band.
(() => {
  if (typeof GIS === 'undefined' || !GIS.storeData) return;
  const { $, $$, esc, cover, paint, productUrl, toast } = GIS;
  const t = (k, v) => GIS.t(k, v), money = (a, b) => GIS.money(a, b);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sale = null, data = null, skew = 0, timer = 0;

  const now = () => Date.now() + skew;                       // server ki ghadi
  const left = () => Math.max(0, sale.ends_at - now());
  const parts = ms => { const s = Math.floor(ms / 1000); return [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]; };
  const two = n => String(n).padStart(2, '0');
  const short = ms => { const [d, h, m, s] = parts(ms); return `${d ? d + 'd ' : ''}${two(h)}:${two(m)}:${two(s)}`; };
  const offText = () => sale.kind === 'percent' ? t('sale_pct', { p: sale.value }) : t('sale_flat', { x: money(sale.value, sale.usd_value) });
  const title = () => sale.title || t('sale_default');
  const endsText = () => new Date(sale.ends_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
  const rules = () => [
    sale.min_total ? t('sale_min', { x: money(sale.min_total, sale.usd_min) }) : '',
    sale.kind === 'percent' && sale.max_discount ? t('sale_max', { x: money(sale.max_discount, sale.usd_max) }) : '',
    sale.first_order ? t('sale_first') : '',
  ].filter(Boolean).join(' • ');

  // server jaisa hi hisaab (lib/orders.js couponDiscount)
  function discount(price) {
    if (price < sale.min_total) return 0;
    let d = sale.kind === 'flat' ? sale.value : Math.floor(price * sale.value / 100);
    if (sale.kind === 'percent' && sale.max_discount) d = Math.min(d, sale.max_discount);
    return Math.max(0, Math.min(d, price - 1));
  }
  function deals() {
    return data.products.map(p => {
      const ok = p.plans.filter(x => x.in_stock);
      if (!ok.length) return null;
      const pl = ok.reduce((a, x) => (x.price < a.price ? x : a));
      const price = pl.price - discount(pl.price), mrp = Math.max(pl.mrp, pl.price);
      return { p, pl, price, mrp, save: (mrp - price) / mrp };
    }).filter(Boolean).sort((a, b) => b.save - a.save).slice(0, 4);
  }

  function apply(planId) {
    if (planId) { GIS.cart.add(planId); GIS.cart.setCoupon(sale.code); GIS.cart.open(); return; }
    GIS.cart.setCoupon(sale.code);
    toast(t(GIS.cart.count() ? 'sale_applied' : 'sale_saved', { c: sale.code }));
    if (GIS.cart.count()) GIS.cart.open();
    else $('#shop')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }

  // ---------- flip digits ----------
  function digit(ch) {
    const el = document.createElement('span'); el.className = 'flip'; el.dataset.v = ch;
    el.innerHTML = `<span class="up"><b>${ch}</b></span><span class="down"><b>${ch}</b></span><span class="fold f-top"><b>${ch}</b></span><span class="fold f-bot"><b>${ch}</b></span>`;
    return el;
  }
  function setDigit(el, ch) {
    const old = el.dataset.v;
    if (old === ch) return;
    el.dataset.v = ch;
    const [up, down, ft, fb] = [...el.children].map(c => c.firstChild);
    if (reduce || document.hidden) { up.textContent = down.textContent = ft.textContent = fb.textContent = ch; return; }
    up.textContent = ch; fb.textContent = ch; ft.textContent = old; down.textContent = old;
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    clearTimeout(el._t); el._t = setTimeout(() => { down.textContent = ch; el.classList.remove('go'); }, 640);
  }
  function setNumber(box, text) {
    while (box.children.length > text.length) box.lastElementChild.remove();
    while (box.children.length < text.length) box.append(digit(text[box.children.length]));
    [...text].forEach((ch, i) => setDigit(box.children[i], ch));
  }

  // ---------- home section ----------
  function renderHome() {
    const root = $('#sale'); if (!root) return;
    const list = deals(), note = rules();
    root.innerHTML = `<div class="wrap"><div class="sale-box">
      <div class="sale-glow" aria-hidden="true"></div>
      <div class="sale-copy">
        <p class="sale-kicker"><i></i>${esc(t('sale_kicker'))}</p>
        <h2 id="saleTitle">${esc(title())}</h2>
        <p class="sale-sub">${esc(t('sale_sub', { off: offText() }))}</p>
        <div class="sale-code"><code class="mono">${esc(sale.code)}</code><button type="button" class="btn btn-primary" data-apply>${esc(t('sale_apply'))}</button></div>
        ${note ? `<p class="sale-rules">${esc(note)}</p>` : ''}
      </div>
      <div class="sale-clock">
        <p class="sale-ends">${esc(t('sale_ends'))}</p>
        <div class="fc" aria-hidden="true">${['d', 'h', 'm', 's'].map(u => `<div class="fc-unit${u === 's' ? ' sec' : ''}"><div class="fc-num" data-u="${u}"></div><span>${esc(t('sale_' + u))}</span></div>`).join('')}</div>
        <p class="sr" id="saleSr" aria-live="polite"></p>
        <p class="sale-date">${esc(t('sale_until', { t: endsText() }))}</p>
      </div>
      <div class="sale-coin" aria-hidden="true"><div class="coin3d">${'<i></i>'.repeat(7)}
        <span class="face front"><b>${sale.kind === 'percent' ? sale.value + '%' : esc(money(sale.value, sale.usd_value))}</b><small>${esc(t('sale_off'))}</small></span>
        <span class="face back"><b>SALE</b></span></div></div>
      ${list.length ? `<div class="sale-deals"><p class="sale-deals-t">${esc(t('sale_deals'))}</p><ul>${list.map(x => `<li class="deal">
          <a href="${productUrl(x.p)}" class="deal-art" tabindex="-1" aria-hidden="true">${cover(x.p, 'cover deal-img')}</a>
          <a href="${productUrl(x.p)}" class="deal-name">${esc(x.p.name)}</a>
          <span class="deal-plan">${esc(x.pl.label)}</span>
          <span class="deal-price"><b>${money(x.price, x.pl.usd * x.price / x.pl.price)}</b>${x.mrp > x.price ? `<s>${money(x.mrp, x.pl.usd_mrp)}</s>` : ''}</span>
          <button type="button" class="btn btn-ghost deal-btn" data-grab="${x.pl.id}">${esc(t('sale_grab'))}</button></li>`).join('')}</ul></div>` : ''}
    </div></div>`;
    root.setAttribute('aria-labelledby', 'saleTitle');
    paint(root);
    root.querySelector('[data-apply]').onclick = () => apply();
    $$('[data-grab]', root).forEach(b => { b.onclick = () => apply(+b.dataset.grab); });
    root.hidden = false;
    tiltable(root.querySelector('.sale-box'));
  }

  // ---------- product page ----------
  function renderPd() {
    const price = $('#product .pd-price'); if (!price || !left()) return;
    $$('#product .sale-strip').forEach(x => x.remove());
    const el = document.createElement('div');
    el.className = 'sale-strip';
    el.innerHTML = `<span class="sale-strip-t"><b>${esc(title())}</b> · ${esc(offText())} · <code class="mono">${esc(sale.code)}</code></span>
      <span class="sale-strip-c mono">⏳ <span data-left>${short(left())}</span></span>
      <button type="button" class="btn btn-primary">${esc(t('sale_apply'))}</button>`;
    el.querySelector('button').onclick = () => apply();
    price.after(el);
  }

  // halka 3D jhukav mouse ke saath
  function tiltable(box) {
    if (!box || reduce || !matchMedia('(pointer:fine)').matches) return;
    box.onpointermove = e => {
      const r = box.getBoundingClientRect();
      box.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - .5) * -3.2}deg`);
      box.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 4.2}deg`);
    };
    box.onpointerleave = () => { box.style.setProperty('--rx', '0deg'); box.style.setProperty('--ry', '0deg'); };
  }

  let lastMinute = -1;
  function paintClock() {
    const ms = left(), [d, h, m, s] = parts(ms);
    const root = $('#sale');
    if (root && !root.hidden) {
      const v = { d: two(d), h: two(h), m: two(m), s: two(s) };
      $$('.fc-num', root).forEach(box => setNumber(box, v[box.dataset.u]));
      if (m !== lastMinute) { lastMinute = m; const sr = $('#saleSr', root); if (sr) sr.textContent = `${t('sale_ends')} ${d} ${t('sale_d')}, ${h} ${t('sale_h')}, ${m} ${t('sale_m')}`; }
    }
    $$('[data-left]').forEach(el => { el.textContent = short(ms); });
  }
  function end() {
    clearTimeout(timer);
    const root = $('#sale'); if (root) root.hidden = true;
    $$('.sale-strip').forEach(x => x.remove());
    GIS.cart?.reprice?.();                                  // lagaa hua coupon ab "expire" dikhayega
    sale = null;
  }
  function tick() {
    clearTimeout(timer);
    if (!sale) return;
    if (!left()) return end();
    paintClock();
    timer = setTimeout(tick, 1000 - (now() % 1000) + 8);    // har second ki shuruaat par
  }

  GIS.storeData.then(d => {
    if (!d.sale) return;
    data = d; sale = d.sale; skew = (Number(d.now) || Date.now()) - Date.now();
    if (!left()) return;
    renderHome(); renderPd(); tick();
    document.addEventListener('gis-locale', () => { if (sale) { renderHome(); lastMinute = -1; tick(); } });
    document.addEventListener('gis-pd', () => { if (sale) { renderPd(); paintClock(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }).catch(() => {});
})();
