// Contact form: jaanch, bhejna aur 3D lifafe ko signal (src3d/mail.js 'gis-mail' events sunta hai)
(() => {
  const form = document.querySelector('#contactForm');
  if (!form || typeof GIS === 'undefined') return;
  const { $, $$, esc, api, store } = GIS;
  const t = (k, v) => GIS.t(k, v);
  const f = form.elements, err = $('#cfErr'), btn = $('#cfSend'), done = $('#cfDone');
  const q = new URLSearchParams(location.search);
  const mail = type => document.dispatchEvent(new CustomEvent('gis-mail', { detail: { type } }));
  // value badalne par 'input' bhejo taaki lifafa bhi update ho
  const set = (name, v) => { if (v && !f[name].value) { f[name].value = v; f[name].dispatchEvent(new Event('input', { bubbles: true })); } };

  const topic = q.get('topic');
  if (topic) { const r = form.querySelector(`input[name=topic][value="${CSS.escape(topic)}"]`); if (r) r.checked = true; }
  set('order_code', (q.get('order') || '').slice(0, 20).toUpperCase());

  const saved = store.get('gis-customer', {});
  set('name', saved.name); set('phone', saved.phone); set('email', saved.email);
  GIS.storeData?.then(d => {
    set('name', d.customer?.name); set('phone', d.customer?.phone); set('email', d.customer?.email);
    const s = d.settings || {};
    $$('[data-biz]').forEach(el => { const v = s[el.dataset.biz]; if (v) el.textContent = v; });
    $$('[data-biz-row]').forEach(el => { el.hidden = !s[el.dataset.bizRow]; });
  }).catch(() => {});

  $('#openChat')?.addEventListener('click', () => $('#chatFab')?.click());

  function fail(msg, field) {
    err.textContent = msg; err.hidden = false;
    $$('.field.bad', form).forEach(x => x.classList.remove('bad'));
    if (field) { f[field].closest('.field')?.classList.add('bad'); f[field].focus(); }
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
  }
  function validate() {
    const v = k => f[k].value.trim();
    if (v('name').length < 2) return fail(t('cf_err_name'), 'name'), null;
    const phone = v('phone').replace(/[\s()-]/g, ''), email = v('email');
    if (!phone && !email) return fail(t('cf_err_reach'), 'phone'), null;
    if (phone && !/^\+?\d{10,13}$/.test(phone)) return fail(t('cf_err_phone'), 'phone'), null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(t('cf_err_email'), 'email'), null;
    if (v('message').length < 10) return fail(t('cf_err_msg'), 'message'), null;
    return { name: v('name'), phone, email, order_code: v('order_code'), topic: form.querySelector('input[name=topic]:checked')?.value || 'other', message: v('message'), hp_field: f.hp_field.value, lang: GIS.loc?.lang || '' };
  }

  // lifafa udne ka animation khatam hone ka intezaar (3D na ho to chhota sa rukna)
  const flown = () => new Promise(res => {
    const box = $('#mail3d'), wait = box?.classList.contains('has-3d') ? 2600 : 350;
    const end = () => { clearTimeout(tm); document.removeEventListener('gis-mail-flown', end); res(); };
    const tm = setTimeout(end, wait);
    document.addEventListener('gis-mail-flown', end);
  });

  let busy = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    err.hidden = true;
    const body = validate();
    if (!body) return;
    busy = true; btn.disabled = true; btn.querySelector('span').textContent = t('cf_sending');
    if (matchMedia('(max-width:860px)').matches) $('#mail3d')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    mail('send');
    const started = Date.now();
    try {
      const r = await api('/api/contact', { method: 'POST', body });
      await new Promise(res => setTimeout(res, Math.max(0, 900 - (Date.now() - started))));   // chitthi andar jaane do
      const fly = flown(); mail('sent'); await fly;
      success(r.ticket, body);
    } catch (ex) {
      mail('error'); fail(ex.message);
    } finally { busy = false; btn.disabled = false; btn.querySelector('span').textContent = t('cf_send'); }
  });
  form.addEventListener('input', e => e.target.closest('.field')?.classList.remove('bad'));

  function success(ticket, body) {
    const text = `Hi, I sent a message on getitsasta.com. Ticket: ${ticket}${body.order_code ? `, order ${body.order_code}` : ''}.`;
    const wa = $('.quick-card.wa')?.href || 'https://wa.me/919250555035';
    form.hidden = true;
    done.hidden = false;
    done.innerHTML = `<div class="ticket">
        <span class="ticket-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>
        <h2>${esc(t('cf_done_t'))}</h2>
        <p>${esc(t('cf_done_p', { id: '\u0001' })).replace('\u0001', `<b class="mono">${esc(ticket)}</b>`)}</p>
        <div class="ticket-actions"><a class="btn btn-wa" target="_blank" rel="noopener" href="${esc(wa)}?text=${encodeURIComponent(text)}">${esc(t('cf_wa'))}</a>
        <button type="button" class="btn btn-ghost" id="cfAgain">${esc(t('cf_again'))}</button></div></div>`;
    done.querySelector('#cfAgain').onclick = () => {
      f.message.value = ''; f.order_code.value = '';
      done.hidden = true; form.hidden = false; mail('reset');
      f.message.dispatchEvent(new Event('input', { bubbles: true }));
      f.message.focus({ preventScroll: true });
    };
    done.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
})();
