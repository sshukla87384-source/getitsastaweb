// Order page: payment (BharatPe UPI / crypto), status, delivery
(() => {
  const { $, $$, inr, esc, store, api, copy, toast, fmtDate, fmtTime, daysLeft, icons, creds } = GIS;
  const t = (k, v) => GIS.t(k, v);
  // Order jis currency mein bana: INR = ₹, baaki = USD (USDT)
  const usdOrder = o => (o.currency || 'INR') !== 'INR';
  const omoney = (o, inrAmt, usd) => (usdOrder(o) ? GIS.usdText(usd) : inr(inrAmt));
  let payTab = null, ctPoll = null, ctTimer = null, ctPicking = false;
  try { payTab = sessionStorage.getItem('gis-paytab:' + decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '').toUpperCase()) || null; } catch {}
  const root = $('#order');
  const code = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '').toUpperCase();
  let email = (store.get('gis-orders', []).find(o => o.code === code) || {}).email || new URLSearchParams(location.search).get('email') || '';
  let pollTimer, order;

  const STEPS = [['awaiting_payment', 'st_pay'], ['verifying', 'st_verify'], ['paid', 'st_proc'], ['delivered', 'st_done']];

  function askEmail(msg) {
    root.innerHTML = `<div class="panel prose narrow">
      <h1>${esc(t('order'))} ${esc(code)}</h1>
      <p class="muted">${t('order_email_ask')}</p>
      <form id="ef" class="stack" novalidate>
        <label class="field">${esc(t('email'))}<input id="ee" type="email" autocomplete="email" required value="${esc(email)}"></label>
        ${msg ? `<p class="err">${esc(msg)}</p>` : ''}
        <button class="btn btn-primary" type="submit">${esc(t('see_order'))}</button>
      </form></div>`;
    $('#ef').onsubmit = e => { e.preventDefault(); email = $('#ee').value.trim(); load(); };
  }

  function remember() {
    const list = store.get('gis-orders', []).filter(o => o.code !== code);
    list.unshift({ code, email: email || order.email, at: Date.now() });
    store.set('gis-orders', list.slice(0, 30));
  }

  const timeline = status => {
    if (status === 'cancelled') return '';
    const i = STEPS.findIndex(s => s[0] === status);
    return `<ol class="timeline" aria-label="Order status">${STEPS.map((s, j) => `<li class="${j < i || status === 'delivered' ? 'done' : j === i ? 'now' : ''}">${esc(t(s[1]))}</li>`).join('')}</ol>`;
  };

  function codesBlock(o) {
    return o.items.filter(i => i.auto_content).map(i => creds(i.auto_content, `${i.product_name} • ${i.plan_label}`)).join('');
  }
  const lockedBlock = () => `<div class="status-box paid"><strong>${icons.lock} ${esc(t('login_to_see'))}</strong>
    <p>${esc(t('locked_p'))}</p>
    <a class="btn btn-ink" href="/account?next=${encodeURIComponent(location.pathname)}">${esc(t('login'))}</a></div>`;

  // ₹468.37 (paise ke saath) — unique amount ke liye
  const rs2 = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const utrFields = () => `<label class="co-field" for="utr"><span>${esc(t('utr_label'))}</span>
            <div class="co-in"><input id="utr" inputmode="numeric" autocomplete="off" placeholder="${esc(t('utr_ph'))}" required maxlength="22"></div>
            <small>${esc(t('utr_hint'))}</small></label>
          <details class="uf-more" data-keep="utr"><summary>${esc(t('utr_where'))}</summary><ul><li>${esc(t('utr_gpay'))}</li><li>${esc(t('utr_phonepe'))}</li><li>${esc(t('utr_paytm'))}</li></ul></details>
          <p class="err m0" id="utrErr" hidden></p>
          <button class="btn btn-ink btn-block btn-lg" type="submit" id="utrBtn">${icons.check}${esc(t('i_paid'))}</button>`;

  function payBlock(o) {
    const p = o.payment || {};
    const usd = usdOrder(o);
    payTab ||= o.crypto?.started || usd ? 'crypto' : p.upi ? 'upi' : 'crypto';
    const onUpi = !!p.upi && (payTab === 'upi' || !p.crypto);
    // unique amount: yahi exact amount pay hote hi order apne aap confirm hota hai
    const exact = onUpi && p.upi.auto;
    const parts = [`<h2 class="h3 m0">${esc(t('pay_now'))}</h2>
      <div class="amount"><span class="big">${exact ? rs2(p.upi.amount) : omoney(o, o.total, Number(o.usdt_total))}</span>${exact ? `<span class="tag-exact">${esc(t('ua_chip'))}</span>` : ''}${o.discount ? `<span class="tag-off">${usd ? esc(t('coupon')) + ' ✓' : esc(t('coupon_off', { x: inr(o.discount) }))}</span>` : ''}</div>
      ${exact ? `<p class="muted m0 small">${esc(t('ua_why', { s: rs2(o.total - p.upi.amount) }))}</p>` : ''}
      ${usd && p.intl ? `<p class="muted m0 small">${esc(t('intl_note'))}</p>` : ''}`];
    const upiInner = u => {
      // phone par app button pehle aur uske neeche QR (hamesha saamne); computer par sirf QR
      const touch = matchMedia('(pointer: coarse)').matches;
      const amt = u.auto ? rs2(u.amount) : inr(o.total);
      // Branded QR card: upar logo, beech mein QR (center mein ₹ tag), neeche amount
      const card = (inner, note) => `<div class="qr-card"><div class="qr-brand"><img src="/favicon.svg?v=3d" alt="" width="26" height="26"><span class="word">get it <b>sasta</b></span><i>UPI</i></div>${inner}
          <div class="qr-foot"><b>${amt}</b><span>${esc(t('qr_card_to', { n: u.upi_name || o.store_name || '' }))}</span></div></div><p class="muted m0 center small">${note}</p>`;
      let qr = '';
      if (u.qr) qr = card(`<div class="qr"><img src="${esc(u.qr)}" alt="UPI QR code"></div>`, t('scan_qr', { x: inr(o.total) }));
      else try { qr = card(`<div class="qr" data-amount="${esc(u.amount || '')}">${window.QR.svg(u.link, { margin: 3, brand: true, logo: '/favicon.svg?v=3d' })}</div>`, esc(t(u.auto ? 'ua_qr' : 'qr_scan_auto', { x: amt }))); } catch (e) { console.error('[qr]', e.message); }
      return `<div class="pay-opt upi-flow">
        <div class="upi-head"><span class="co-upi-mark">UPI</span><div><strong>${esc(p.upi_label || 'UPI')}</strong><span class="muted small">${esc(t('upi_apps'))}</span></div></div>
        <div class="uf-step"><span class="uf-n">1</span><div class="uf-body"><b>${esc(t(u.auto ? 'ua_pay' : 'uf_pay', { x: amt }))}</b>
          ${touch ? `<a class="btn btn-primary btn-block btn-lg" href="${esc(u.link)}">${icons.phone}${esc(t('open_upi'))}</a>` : ''}
          ${qr ? `<div class="uf-qr">${qr}</div>` : ''}
          <div class="payrow"><div><span>${esc(t(u.auto ? 'ua_id' : 'or_upi_id', { x: amt }))}</span><code>${esc(u.upi_id).replace('@', '<wbr>@')}</code></div><button class="btn btn-ghost sm" id="copyUpi" type="button">${icons.copy}${esc(t('copy'))}</button></div>
          ${u.auto ? `<div class="payrow"><div><span>${esc(t('ua_amt'))}</span><code>${esc(u.amount)}</code></div><button class="btn btn-ghost sm" id="copyAmt" type="button">${icons.copy}${esc(t('copy'))}</button></div>` : ''}</div></div>
        ${u.auto ? `<div class="uf-step ua-wait"><span class="uf-n">2</span><div class="uf-body">
          <b><span class="pulse"></span>${esc(t('ua_wait_t'))}</b>
          <p class="muted m0 small">${esc(t('ua_wait_p'))}</p>
          <details class="uf-more" data-keep="utrform"><summary>${esc(t('ua_utr_q'))}</summary><form id="utrForm" class="ua-utr" novalidate>${utrFields()}</form></details></div></div>`
    : `<form id="utrForm" class="uf-step" novalidate><span class="uf-n">2</span><div class="uf-body">
          ${utrFields()}</div>
        </form>`}</div>`;
    };
    if (p.upi && p.crypto) parts.push(`<div class="seg pay-seg" role="tablist">
        <button role="tab" data-pay="upi" aria-selected="${payTab === 'upi'}">${esc(p.upi_label || 'UPI')}</button>
        <button role="tab" data-pay="crypto" aria-selected="${payTab === 'crypto'}">${icons.coin}${esc(t('crypto_tab'))}</button></div>`);
    if (onUpi) parts.push(upiInner(p.upi));
    if (p.crypto && (payTab === 'crypto' || !p.upi)) parts.push(cryptoTerminal(o, p));
    if (!p.crypto && !p.upi) parts.push(`<p class="err">${esc(t('pay_off'))}</p>`);
    return parts.join('');
  }

  // ---------- Crypto: Get It Sasta Pay (alag secure pay page) ----------
  function cryptoTerminal(o, p) {
    const c = o.crypto || {};
    const nets = (p.crypto_networks || []).map(m => `<span class="ct-chip">${esc(m.label)}</span>`).join('');
    return `<div class="ct" id="ct">
      <div class="ct-head"><span class="ct-title">${icons.coin} ${esc(t('crypto_tab'))}</span><span class="ct-live"><i></i>Live</span></div>
      <div class="ct-amount"><span class="ct-k">${esc(t('approx_amt'))}</span>
        <div class="ct-amt-row"><span class="ct-amt mono">${esc(c.amount || c.usdt)}</span><span class="ct-cur">USDT</span></div>
        <span class="ct-note">${t('exact_note', { x: esc(c.usdt) })}</span></div>
      ${nets ? `<div class="ct-chips">${nets}</div>` : ''}
      <button class="btn btn-primary btn-block" type="button" id="ctPay">${esc(t(c.started ? 'reopen_pay' : 'pay_crypto'))}</button>
      ${c.started ? `<button class="btn btn-ghost btn-block" type="button" id="ctCheck">${esc(t('check_paid'))}</button>` : ''}
      <p class="muted m0 small">${t('crypto_help')}</p>
    </div>`;
  }

  function wireCrypto(o) {
    clearInterval(ctPoll); clearInterval(ctTimer);
    $$('[data-pay]').forEach(b => { b.onclick = () => { payTab = b.dataset.pay; render(order); }; });
    const check = async quiet => {
      try { const r = await api(`/api/orders/${encodeURIComponent(code)}/crypto/check`, { method: 'POST', body: { email } }); if (r.status !== 'awaiting_payment') { clearInterval(ctPoll); toast(t('paid_toast')); load(); return true; } }
      catch (ex) { if (!quiet) toast(ex.message); return false; }
      if (!quiet) toast(t('not_yet'));
      return false;
    };
    $('#ctPay')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = t('opening_pay');
      try { const r = await api(`/api/orders/${encodeURIComponent(code)}/crypto`, { method: 'POST', body: { email } }); location.href = r.pay_url; }
      catch (ex) { toast(ex.message); b.disabled = false; b.textContent = t('pay_crypto'); }
    });
    $('#ctCheck')?.addEventListener('click', async e => { const b = e.currentTarget; b.disabled = true; await check(false); b.disabled = false; });
    if ($('#ct') && o.crypto?.started) {
      check(true);
      ctPoll = setInterval(() => { if (!document.hidden) check(true); }, 15000);
    }
  }

  // Payment verify / delivery par 3D gift + coins — har order-status par ek hi baar udta hai
  const partied = new Set();
  function party(o) {
    const key = `gis-party-${o.code}-${o.status}`;
    let fresh = false;
    try { fresh = !localStorage.getItem(key); localStorage.setItem(key, '1'); } catch {}
    if (fresh) partied.add(key);
    return `<div class="party${partied.has(key) ? ' go' : ''}" aria-hidden="true"><img src="/assets/art/gift.webp" alt="" width="720" height="540"><i>${'<b>₹</b>'.repeat(12)}</i></div>`;
  }

  function render(o) {
    order = o;
    document.title = `Order ${o.code} • ${o.store_name || 'Get It Sasta'}`;
    const help = `https://wa.me/${encodeURIComponent(o.whatsapp)}?text=${encodeURIComponent(t('wa_msg', { c: o.code }))}`;
    let main = '';
    if (o.status === 'awaiting_payment') main = payBlock(o);
    else if (o.status === 'verifying') main = `<div class="status-box verifying"><strong><span class="pulse"></span>${esc(t('verifying_t'))}</strong>
        <p>${t('verifying_p', { u: `<span class="mono">${esc(o.utr)}</span>` })}</p></div>
        ${o.whatsapp ? `<a class="btn btn-wa btn-block" href="https://wa.me/${encodeURIComponent(o.whatsapp)}?text=${encodeURIComponent(t('wa_proof_msg', { c: o.code, u: o.utr, a: inr(o.total) }))}" target="_blank" rel="noopener">${esc(t('wa_proof'))}</a>` : ''}`;
    else if (o.locked) main = lockedBlock();
    else if (o.status === 'paid') main = `${party(o)}<div class="status-box paid"><strong>${esc(t('paid_t'))}</strong>
        <p>${esc(t('paid_p'))}</p></div>${codesBlock(o)}`;
    else if (o.status === 'delivered') main = `${party(o)}<div class="status-box delivered"><strong>${esc(t('deliv_t'))}</strong><p>${esc(t('deliv_p'))}</p></div>
        ${codesBlock(o)}
        ${o.delivery ? creds(o.delivery, t('delivery_details')) : ''}
        ${o.pay_method === 'crypto' && o.crypto?.amount ? `<p class="muted m0 small">${esc(t('crypto_paid'))}: ${esc(o.crypto.amount)} USDT${o.crypto.ref ? ` • ${esc(o.crypto.ref.split(':').pop().slice(0, 18))}…` : ''}</p>` : ''}
        ${o.items.some(i => i.expires_at) ? `<div class="expiry-list">${o.items.filter(i => i.expires_at).map(i => { const d = daysLeft(i.expires_at); return `<div><span>${esc(i.product_name)}</span><span class="${d <= 5 ? 'warn' : ''}">${d > 0 ? esc(t('days_left', { d, date: fmtDate(i.expires_at) })) : esc(t('expired'))}</span></div>`; }).join('')}</div>` : ''}`;
    else main = `<div class="status-box cancelled"><strong>${esc(t('cancelled_t'))}</strong><p>${esc(t('cancelled_p'))}</p></div>`;

    // UPI app se wapas aane par page dobara banta hai — likha hua UTR aur khule hisse bachao
    const keepUtr = $('#utr')?.value || '', keepOpen = $$('details[data-keep][open]', root).map(d => d.dataset.keep);

    root.innerHTML = `
      <div class="order-head"><div><p class="eyebrow">${fmtTime(o.created_at)}</p><h1>${o.status === 'delivered' ? esc(t('thanks', { n: o.name.split(' ')[0] })) : esc(t('your_order'))}</h1></div><span class="code">${esc(o.code)}</span></div>
      ${timeline(o.status)}
      <div class="order-grid">
        <section class="panel stack">${main}</section>
        <aside class="side">
          <div class="panel"><h2 class="h3">${esc(t('summary'))}</h2>
            <ul class="items-list">${o.items.map(i => `<li><span>${esc(i.product_name)} <span class="muted">• ${esc(i.plan_label)}${i.qty > 1 ? ' × ' + i.qty : ''}</span></span><span class="amt">${omoney(o, i.price * i.qty, i.usd * i.qty)}</span></li>`).join('')}
            ${o.discount ? `<li class="save"><span>${esc(t('coupon'))} ${esc(o.coupon_code)}</span><span>${usdOrder(o) ? '✓' : '−' + inr(o.discount)}</span></li>` : ''}
            <li class="t"><span>${esc(t('total'))}</span><span class="amt">${omoney(o, o.total, Number(o.usdt_total))}</span></li></ul></div>
          <div class="panel stack"><h2 class="h3 m0">${esc(t('need_help'))}</h2>
            <a class="btn btn-wa" href="${esc(help)}" target="_blank" rel="noopener">${esc(t('wa_chat'))}</a>
            <a class="btn btn-ghost" href="/contact?order=${encodeURIComponent(o.code)}&topic=order">${esc(t('cf_title'))}</a>
            ${o.support_email ? `<p class="muted m0">${esc(t('or_email'))} <span class="mono">${esc(o.support_email)}</span></p>` : ''}
            <p class="muted m0">${esc(t('all_orders'))} <a href="/account">${esc(t('my_dashboard'))}</a></p></div>
        </aside>
      </div>`;

    if (keepUtr && $('#utr')) $('#utr').value = keepUtr;
    for (const k of keepOpen) { const d = $(`details[data-keep="${k}"]`, root); if (d) d.open = true; }
    $('#copyUpi')?.addEventListener('click', e => copy(o.payment.upi.upi_id, e.currentTarget));
    $('#copyAmt')?.addEventListener('click', e => copy(o.payment.upi.amount, e.currentTarget));
    $('#utrForm')?.addEventListener('submit', submitUtr);
    if (o.status === 'awaiting_payment') wireCrypto(o); else { clearInterval(ctPoll); clearInterval(ctTimer); }
    schedule(o);
  }

  // Unique amount wala UPI: page khud dekhta rehta hai ki payment aa gaya ya nahi
  const autoWait = o => o.status === 'awaiting_payment' && !!o.payment?.upi?.auto;
  let liveUntil = Date.now() + 20 * 60e3;   // itni der tak server BharatPe se jaldi-jaldi poochta hai; phir dheere
  const bump = () => { liveUntil = Date.now() + 20 * 60e3; };
  function schedule(o) {
    clearTimeout(pollTimer);
    if (o.status === 'verifying' || o.status === 'paid') pollTimer = setTimeout(() => load(true), 15000);
    else if (autoWait(o)) pollTimer = setTimeout(() => load(true), document.hidden ? 30000 : Date.now() < liveUntil ? 6000 : 25000);
  }

  async function submitUtr(e) {
    e.preventDefault();
    const btn = $('#utrBtn'), err = $('#utrErr');
    err.hidden = true; btn.disabled = true; btn.textContent = t('submitting');
    try {
      await api(`/api/orders/${encodeURIComponent(code)}/utr`, { method: 'POST', body: { email, utr: $('#utr').value } });
      load();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = t('i_paid'); }
  }

  async function load(quiet) {
    if (!code) return askEmail();
    try {
      const live = !document.hidden && Date.now() < liveUntil ? '&live=1' : '';
      const o = await api(`/api/orders/${encodeURIComponent(code)}?email=${encodeURIComponent(email)}${live}`);
      if (!email) email = o.email;
      remember();
      // kuch badla hi nahi to page dobara mat banao (focus / keyboard / UTR na jaye)
      if (quiet && order && JSON.stringify(o) === JSON.stringify(order)) { schedule(o); return; }
      // payment apne aap pakda gaya
      if (quiet && order && order.status === 'awaiting_payment' && ['paid', 'delivered'].includes(o.status)) toast(t('paid_toast'));
      render(o);
    } catch (e) {
      if (quiet) { clearTimeout(pollTimer); pollTimer = setTimeout(() => load(true), 30000); return; }
      askEmail(email ? e.message : '');
    }
  }
  document.addEventListener('gis-locale', () => { if (order) render(order); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && order && order.status !== 'delivered') { bump(); load(true); } });
  document.addEventListener('pointerdown', bump, { passive: true });
  load();
})();
