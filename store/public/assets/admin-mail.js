// Admin → Mailbox (aaye mail, jawab, naya mail), Settings → Email setup (DNS, address, log), WhatsApp order, Promotion ke extra.
(() => {
  const { $, $$, esc, toast, copy, fmtTime, inr } = GIS;
  const A = () => GIS.admin;
  const call = (u, o) => A().call(u, o);
  const showErr = (el, m) => A().showErr(el, m);
  const when = ms => fmtTime(new Date(ms).toISOString());
  let folder = 'inbox', box = '', rows = [], setup = null, ids = [], replyId = null, cur = null;

  // ================================================================ Mailbox
  const FOLD = { inbox: 'Inbox', sent: 'Sent', spam: 'Spam', system: 'System', trash: 'Trash' };
  const initial = s => (String(s || '?').trim()[0] || '?').toUpperCase();
  const stTag = m => m.dir !== 'out' ? '' : m.status === 'failed' ? '<span class="st off" title="' + esc(m.error) + '">Nahi gaya</span>' : m.status === 'queued' ? '<span class="st wait">Ja raha hai…</span>' : '<span class="st ok">Chala gaya</span>';

  async function loadSetupData() { try { setup = await call('/api/admin/mail/setup'); ids = setup.identities || []; } catch { /* purana data chalega */ } return setup; }

  async function loadMailbox(more) {
    let d;
    const before = more && rows.length ? rows[rows.length - 1].at : 0;
    try { d = await call(`/api/admin/mailbox?folder=${folder}&box=${encodeURIComponent(box)}&q=${encodeURIComponent($('#mbq').value.trim())}${before ? '&before=' + before : ''}`); } catch (e) { toast(e.message); return; }
    rows = more ? rows.concat(d.messages) : d.messages;
    $('#mbFolders').innerHTML = Object.entries(FOLD).map(([k, l]) => `<button class="chip" data-folder="${k}" aria-pressed="${k === folder}">${l}${k === 'inbox' && d.counts.inbox.unread ? ` <span class="pill">${d.counts.inbox.unread}</span>` : d.counts[k]?.total && k !== 'inbox' ? ` <small>${d.counts[k].total}</small>` : ''}</button>`).join('');
    $('#mbBoxes').innerHTML = folder === 'inbox' && d.boxes.length > 1 ? `<button class="chip sm" data-box="" aria-pressed="${!box}">Sab address</button>` + d.boxes.map(b => `<button class="chip sm" data-box="${esc(b.box)}" aria-pressed="${box === b.box}">${esc(addrOf(b.box))} <small>${b.n}</small></button>`).join('') : '';
    $('#mbList').innerHTML = rows.length ? rows.map(m => {
      const who = m.dir === 'out' ? 'To: ' + m.to : (m.from_name || m.from);
      return `<li class="mb-item ${m.seen ? '' : 'unread'}" data-id="${m.id}" tabindex="0">
        <span class="mb-av">${esc(initial(m.dir === 'out' ? m.to : who))}</span>
        <div class="mb-main"><div class="mb-top"><strong>${esc(who)}</strong><time>${when(m.at)}</time></div>
          <div class="mb-sub">${esc(m.subject)}</div>
          <div class="mb-snip">${esc(m.snippet)}</div>
          <div class="mb-tags">${m.dir === 'in' ? `<span class="mini-auto">${esc(addrOf(m.box))}</span>` : `<span class="mini-auto">${esc(m.from)}</span>`}${m.attach ? '<span class="mini-auto">📎 ' + m.attach + '</span>' : ''}${stTag(m)}</div></div></li>`;
    }).join('') : `<li class="mb-empty">${folder === 'inbox' ? 'Inbox khaali hai. Customer jab aapke kisi address par mail bhejega, yahan dikhega.' : 'Yahan abhi kuch nahi.'}</li>`;
    $('#mbMore').hidden = d.messages.length < 60;
    $('#mbEmpty').hidden = !(folder === 'trash' && rows.length);
    const nl = $('#navMail'); nl.textContent = d.counts.inbox.unread; nl.hidden = !d.counts.inbox.unread;
    if (!more) mailboxStatus();
  }
  const addrOf = b => { const i = ids.find(x => x.role === b); return (i ? i.local : b) + '@'; };
  async function mailboxStatus() {
    const s = await loadSetupData(); if (!s) return;
    const i = s.inbound, list = ids.map(x => `<b>${esc(x.local)}@</b>`).join(', ');
    $('#mbStatus').innerHTML = i.active ? `<p class="muted mb-note">Yahan aate hain: ${list} <span class="mono small">${esc(s.domain)}</span></p>`
      : `<div class="setup"><strong>Mailbox abhi band hai</strong><ul><li>${!i.port ? 'Server par mail lene wala port chalu nahi hai (MAIL_IN_PORT).' : !i.listening ? `Server port ${i.port} par sun nahi pa raha.` : !i.on ? 'Settings → Email setup mein "Mailbox" OFF hai.' : 'DNS mein MX record abhi is server ki taraf nahi dikh raha (Settings → Email setup).'}</li></ul><small class="muted">Mail bhejna isse alag hai, wo chalta rahega.</small></div>`;
  }
  $('#mbFolders').onclick = e => { const b = e.target.closest('[data-folder]'); if (b) { folder = b.dataset.folder; box = ''; loadMailbox(); } };
  $('#mbBoxes').onclick = e => { const b = e.target.closest('[data-box]'); if (b) { box = b.dataset.box; loadMailbox(); } };
  let mbT; $('#mbq').oninput = () => { clearTimeout(mbT); mbT = setTimeout(() => loadMailbox(), 300); };
  $('#mbMore').onclick = () => loadMailbox(true);
  $('#mbEmpty').onclick = async e => {
    const b = e.currentTarget;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Pakka? Hamesha ke liye delete'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Trash khaali karo'; }, 5000); return; }
    b.dataset.sure = ''; b.textContent = 'Trash khaali karo';
    try { await call('/api/admin/mailbox/empty-trash', { method: 'POST', body: {} }); toast('Trash khaali'); loadMailbox(); } catch (ex) { toast(ex.message); }
  };
  const openFrom = e => { const li = e.target.closest('.mb-item'); if (li) openMail(+li.dataset.id); };
  $('#mbList').onclick = openFrom;
  $('#mbList').onkeydown = e => { if (e.key === 'Enter') openFrom(e); };

  const AUTH_OK = { pass: 'ok', fail: 'off', softfail: 'wait', none: 'wait', neutral: 'wait', temperror: 'wait', permerror: 'off' };
  function authLine(a, m) {
    if (m.dir !== 'in' || !a || !a.spf) return '';
    const dom = (m.from.split('@')[1] || '');
    const verdict = a.dmarc === 'pass' ? `<span class="st ok">✓ Sach mein ${esc(dom)} se aaya</span>` : a.dmarc === 'fail' ? `<span class="st off">⚠ Shayad nakli: ${esc(dom)} ne ise nahi bheja</span>` : '<span class="st wait">Bhejne wala pakka nahi</span>';
    return `<p class="ml-auth">${verdict} <small class="muted">SPF <b class="${AUTH_OK[a.spf] || ''}">${esc(a.spf)}</b> • DKIM <b class="${AUTH_OK[a.dkim] || ''}">${esc(a.dkim)}</b>${a.dkim_domain ? ' (' + esc(a.dkim_domain) + ')' : ''}</small></p>`;
  }
  const size = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  async function openMail(id) {
    let m; try { m = await call('/api/admin/mailbox/' + id); } catch (e) { toast(e.message); return; }
    cur = m;
    if (!ids.length) await loadSetupData();
    const inb = m.dir === 'in';
    $('#mlTitle').textContent = inb ? 'Aaya hua mail' : 'Bheja hua mail';
    $('#mlBody').innerHTML = `
      <h3 class="ml-subject">${esc(m.subject)}</h3>
      <p class="ml-meta"><strong>${esc(m.from_name || m.from)}</strong> <span class="mono small">&lt;${esc(m.from)}&gt;</span><br><span class="muted small">To: ${esc(m.to)}${m.cc ? ' • Cc: ' + esc(m.cc) : ''} • ${when(m.at)}</span> ${stTag(m)}</p>
      ${m.dir === 'out' && m.status === 'failed' ? `<p class="err">Ye mail nahi gaya: ${esc(m.error)}</p>` : ''}
      ${authLine(m.auth, m)}
      ${m.customer ? `<p class="ml-cust"><span class="mini-auto">customer</span> ${esc(m.customer.name)}${m.customer.phone ? ' • <span class="mono">' + esc(m.customer.phone) + '</span>' : ''} <button class="link" type="button" data-orders="${esc(m.customer.email)}">iske orders dekho</button></p>` : ''}
      <div class="ml-text" id="mlText">${esc(m.text) || '<span class="muted">(Is mail mein text nahi hai.)</span>'}</div>
      ${m.has_html ? '<div class="row-gap"><button class="btn btn-ghost sm" type="button" id="mlHtml">Asli design mein dekho</button><button class="btn btn-ghost sm" type="button" id="mlImg" hidden>Tasveerein bhi dikhao</button></div><div id="mlFrame"></div>' : ''}
      ${m.attachments.length ? `<ul class="ml-att">${m.attachments.map(a => `<li><a class="btn btn-ghost sm" href="/api/admin/mailbox/${m.id}/attachment/${a.n}">📎 ${esc(a.filename)} <small class="muted">${size(a.size)}</small></a></li>`).join('')}</ul><p class="small muted m0">Anjaan logon ki file dhyan se kholo.</p>` : ''}
      ${m.thread.length > 1 ? `<details class="ml-thread" open><summary>Is baat-cheet ke ${m.thread.length} mail</summary><ul>${m.thread.map(t => `<li class="${t.id === m.id ? 'cur' : ''}"><button class="link" type="button" data-open="${t.id}">${t.dir === 'out' ? '↗ Aapne bheja' : '↙ ' + esc(t.from_name || t.from_addr)}</button> <small class="muted">${when(t.at)} • ${esc(t.snippet.slice(0, 70))}</small></li>`).join('')}</ul></details>` : ''}
      ${inb && m.folder !== 'system' ? `<form class="ml-reply stack" id="mlReply" novalidate>
        <h3 class="h4 m0">Jawab likho</h3>
        <label class="field">Kis address se<select id="mlRole">${ids.map(i => `<option value="${i.role}" ${i.role === m.box ? 'selected' : ''}>${esc(i.name)} &lt;${esc(i.addr)}&gt;</option>`).join('')}</select></label>
        <label class="field">Message<textarea id="mlMsg" rows="6" maxlength="20000" placeholder="Hi ${esc((m.from_name || '').split(' ')[0])},"></textarea><small>Customer ka message jawab ke neeche apne aap jud jayega.</small></label>
        <p class="err" id="mlErr" hidden></p>
        <button class="btn btn-primary" type="submit" id="mlSend">Jawab bhejo → ${esc(m.reply_to || m.from)}</button></form>` : ''}`;
    $('#mlFoot').innerHTML = `
      ${m.folder === 'trash' ? '<button class="btn btn-ghost" type="button" data-move="inbox">Wapas Inbox mein</button>' : ''}
      ${m.folder === 'spam' ? '<button class="btn btn-ghost" type="button" data-move="inbox">Spam nahi hai</button>' : inb && m.folder === 'inbox' ? '<button class="btn btn-ghost" type="button" data-move="spam">Spam hai</button>' : ''}
      ${inb ? '<button class="btn btn-ghost" type="button" id="mlUnread">Unread rakho</button>' : `<button class="btn btn-ghost" type="button" id="mlAgain">Isi ko dobara likho</button>`}
      <button class="btn btn-ghost danger" type="button" id="mlDel">${m.folder === 'trash' ? 'Hamesha ke liye delete' : 'Delete'}</button>`;
    A().drawer('#mailDrawer', true);
    const frame = images => { $('#mlFrame').innerHTML = `<iframe class="ml-frame" title="Mail ka asli design" sandbox referrerpolicy="no-referrer" src="/api/admin/mailbox/${m.id}/html${images ? '?images=1' : ''}"></iframe>`; };
    $('#mlHtml')?.addEventListener('click', () => { frame(false); $('#mlImg').hidden = false; $('#mlHtml').hidden = true; });
    $('#mlImg')?.addEventListener('click', () => { frame(true); $('#mlImg').hidden = true; });
    $('#mlReply')?.addEventListener('submit', async e => {
      e.preventDefault(); const b = $('#mlSend'); b.disabled = true; showErr($('#mlErr'));
      try { const r = await call('/api/admin/mail/send', { method: 'POST', body: { reply_to_id: m.id, role: $('#mlRole').value, message: $('#mlMsg').value } }); toast(`Jawab ${r.to} ko bheja`); A().drawer('#mailDrawer', false); loadMailbox(); A().loadStats(); }
      catch (ex) { showErr($('#mlErr'), ex.message); b.disabled = false; }
    });
    $('#mlUnread')?.addEventListener('click', async () => { try { await call('/api/admin/mailbox/' + m.id, { method: 'PATCH', body: { seen: false } }); A().drawer('#mailDrawer', false); loadMailbox(); A().loadStats(); } catch (ex) { toast(ex.message); } });
    $('#mlAgain')?.addEventListener('click', () => { A().drawer('#mailDrawer', false); compose({ to: m.to, subject: m.subject, role: m.box }); });
    $('#mlDel').onclick = async () => { try { const r = await call('/api/admin/mailbox/' + m.id, { method: 'DELETE', body: {} }); toast(r.deleted ? 'Delete ho gaya' : 'Trash mein gaya'); A().drawer('#mailDrawer', false); loadMailbox(); A().loadStats(); } catch (ex) { toast(ex.message); } };
    if (A().tab === 'mailbox') loadMailbox(); else A().loadStats();
  }
  $('#mlBody').addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) { openMail(+o.dataset.open); return; }
    const c = e.target.closest('[data-orders]'); if (c) { A().drawer('#mailDrawer', false); A().openOrder(c.dataset.orders); }
  });
  $('#mlFoot').addEventListener('click', async e => {
    const b = e.target.closest('[data-move]'); if (!b || !cur) return;
    try { await call('/api/admin/mailbox/' + cur.id, { method: 'PATCH', body: { folder: b.dataset.move } }); toast('Ho gaya'); A().drawer('#mailDrawer', false); loadMailbox(); A().loadStats(); } catch (ex) { toast(ex.message); }
  });

  // ================================================================ Naya mail
  async function compose(pre = {}) {
    if (!ids.length) await loadSetupData();
    if (setup && !setup.ready) { toast('Email abhi chalu nahi hai — Settings → Email setup dekho'); return; }
    $('#cpRole').innerHTML = ids.map(i => `<option value="${i.role}">${esc(i.name)} &lt;${esc(i.addr)}&gt; — ${esc(i.use)}</option>`).join('');
    $('#cpRole').value = ids.some(i => i.role === pre.role) ? pre.role : 'support';
    $('#cpTo').value = pre.to || ''; $('#cpSubject').value = pre.subject || '';
    $('#cpMessage').value = pre.name ? `Hi ${String(pre.name).split(' ')[0]},\n\n` : '';
    $('#cpBtnLabel').value = ''; $('#cpBtnUrl').value = '';
    showErr($('#cpErr')); $('#cpSend').disabled = false;
    A().drawer('#composeDrawer', true);
    (pre.to ? (pre.subject ? $('#cpMessage') : $('#cpSubject')) : $('#cpTo')).focus();
  }
  $('#mbCompose').onclick = () => compose();
  $('#cpForm').onsubmit = async e => {
    e.preventDefault(); const b = $('#cpSend'); b.disabled = true; showErr($('#cpErr'));
    try {
      const r = await call('/api/admin/mail/send', { method: 'POST', body: { to: $('#cpTo').value, role: $('#cpRole').value, subject: $('#cpSubject').value, message: $('#cpMessage').value, button_label: $('#cpBtnLabel').value, button_url: $('#cpBtnUrl').value } });
      toast(`Mail ${r.to} ko bheja (${r.from} se)`); A().drawer('#composeDrawer', false);
      if (A().tab === 'mailbox') { folder = 'sent'; loadMailbox(); }
    } catch (ex) { showErr($('#cpErr'), ex.message); }
    b.disabled = false;
  };
  // kahin bhi "mail likho" button (customers, orders, messages)
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mail-to]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    $$('.drawer').forEach(d => { if (!d.hidden && d.id !== 'composeDrawer') A().drawer('#' + d.id, false); });
    compose({ to: b.dataset.mailTo, name: b.dataset.mailName, subject: b.dataset.mailSubject || '' });
  }, true);

  // ================================================================ Settings → Email setup
  const BOOLS = ['signup_otp', 'mail_details', 'mail_inbound', 'geo_lookup'];
  async function loadSetup(settings, fresh) {
    try { setup = await call('/api/admin/mail/setup' + (fresh ? '?fresh=1' : '')); } catch (e) { $('#msStatus').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    ids = setup.identities;
    const s = settings || A().settings, i = setup.inbound;
    const need = setup.records.filter(r => !r.optional && r.key !== 'dmarc');
    const sendOk = setup.ready;
    $('#msStatus').innerHTML = `
      <ul class="integr">
        <li class="${sendOk ? 'ok' : 'no'}"><span class="dot"></span><div><strong>Mail bhejna: ${sendOk ? 'chalu' : 'abhi band'}</strong><small>${sendOk ? esc(setup.via) + ' • ' + esc(setup.domain) : setup.other_transport ? '' : setup.mode === 'off' ? 'Neeche "Mail bhejna" Band par hai.' : `DNS mein ${need.filter(r => !r.ok).map(r => r.label).join(' + ') || 'records'} sahi hone chahiye.`}</small></div></li>
        <li class="${i.active ? 'ok' : 'no'}"><span class="dot"></span><div><strong>Mailbox (mail aana): ${i.active ? 'chalu' : 'abhi band'}</strong><small>${i.active ? `Port ${i.port}${i.tls ? ' • TLS' : ''}` : !i.port ? 'Server par mail port chalu nahi (MAIL_IN_PORT).' : !i.listening ? `Port ${i.port} par sun nahi pa raha.` : !i.on ? 'Neeche "Mailbox" OFF hai.' : 'MX record is server ki taraf nahi dikh raha.'}</small></div></li>
        <li class="${setup.ptr.ok ? 'ok' : 'no'}"><span class="dot"></span><div><strong>Server ki pehchaan (reverse DNS)</strong><small>${setup.ip ? esc(setup.ip) + ' → ' : ''}${setup.ptr.found ? esc(setup.ptr.found) : 'koi naam nahi'}${setup.ptr.ok ? '' : ' — hosting panel mein VPS ka PTR record is domain par set karo'}</small></div></li>
      </ul>
      <p class="small muted m0">Aaj ${setup.stats.sent_today} mail gaye${setup.stats.failed_today ? `, ${setup.stats.failed_today} fail` : ''}${setup.stats.queued ? `, ${setup.stats.queued} line mein` : ''} • promotion aaj ${setup.stats.bulk_today}/${setup.stats.bulk_day}</p>`;
    $('#msRecords').innerHTML = setup.other_transport ? `<p class="muted m0">Mail ${esc(setup.other_transport)} se ja rahe hain — DNS records wahi service batati hai.</p>` : setup.records.map(r => `
      <div class="dns ${r.ok ? 'ok' : 'no'}">
        <div class="dns-head"><strong>${r.label}</strong><span class="mini-auto">${r.type}</span><span class="st ${r.ok ? 'ok' : r.optional ? 'wait' : 'off'}">${r.ok ? '✓ Sahi hai' : r.found ? 'Galat value' : 'Nahi mila'}</span></div>
        ${r.ok ? '' : `<dl class="dns-kv">
          <dt>Name</dt><dd><code>${esc(r.name)}</code><button class="link" type="button" data-copy="${esc(r.name)}">copy</button></dd>
          <dt>${r.type === 'MX' ? 'Mail server' : 'Value'}</dt><dd><code class="dns-val">${esc(r.value)}</code><button class="link" type="button" data-copy="${esc(r.value)}">copy</button></dd>
          ${r.priority ? `<dt>Priority</dt><dd><code>${r.priority}</code></dd>` : ''}</dl>
          ${r.found ? `<small class="muted">Abhi DNS mein: ${esc(r.found)}</small>` : ''}${r.note ? `<small class="err">${esc(r.note)}</small>` : ''}`}
      </div>`).join('');
    $('#msChecked').textContent = setup.checked_at ? 'Check hua: ' + when(setup.checked_at) : '';
    $('#msIds').innerHTML = ids.map(x => `<div class="id-row"><span class="id-use">${esc(x.use)}</span>
      <span class="id-addr"><input data-id-local="${x.role}" value="${esc(x.local)}" maxlength="40" autocapitalize="off" spellcheck="false" aria-label="${esc(x.use)} ka address"><span>@${esc(setup.domain)}</span></span>
      <input data-id-name="${x.role}" value="${esc(s['mail_name_' + x.role] || '')}" placeholder="${esc(x.name)}" maxlength="80" aria-label="${esc(x.use)} ka naam"></div>`).join('');
    $('#s_ceo_name').value = s.ceo_name || ''; $('#s_mail_bulk_day').value = s.mail_bulk_day || 300;
    $('#s_login_alert_mode').value = s.login_alert_mode || 'all'; $('#s_mail_reply_to').value = s.mail_reply_to || '';
    $('#s_mail_direct').value = setup.mode;
    for (const k of BOOLS) $('#s_' + k).checked = s[k] !== '0';
    $('#msReplyWrap').hidden = i.active;
    $('#testRole').innerHTML = ids.map(x => `<option value="${x.role}">${esc(x.addr)}</option>`).join(''); $('#testRole').value = 'support';
    loadLog();
  }
  $('#msRecords').addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
  $('#msCheck').onclick = async e => { e.currentTarget.disabled = true; await loadSetup(null, true); e.currentTarget.disabled = false; toast('DNS check ho gaya'); };
  $('#mailSetupForm').onsubmit = async e => {
    e.preventDefault(); showErr($('#msErr'));
    const body = { ceo_name: $('#s_ceo_name').value, mail_bulk_day: $('#s_mail_bulk_day').value || '300', login_alert_mode: $('#s_login_alert_mode').value, mail_reply_to: $('#s_mail_reply_to').value.trim(), mail_direct: $('#s_mail_direct').value };
    for (const k of BOOLS) body[k] = $('#s_' + k).checked;
    $$('[data-id-local]').forEach(x => { body['mail_id_' + x.dataset.idLocal] = x.value.trim().toLowerCase().replace(/@.*$/, ''); });
    $$('[data-id-name]').forEach(x => { body['mail_name_' + x.dataset.idName] = x.value.trim(); });
    try { const st = await call('/api/admin/settings', { method: 'PUT', body }); toast('Email setup save ho gaya'); loadSetup(st, true); A().loadStats(); }
    catch (ex) { showErr($('#msErr'), ex.message); }
  };

  const KIND = { otp: 'OTP', admin_otp: 'Admin OTP', login_alert: 'Login alert', account: 'Welcome', order_placed: 'Order bana', order_paid: 'Payment mila', order_delivered: 'Delivered', welcome: 'Welcome coupon', referral: 'Referral', campaign: 'Promotion', contact: 'Contact', direct: 'Admin ne likha', test: 'Test' };
  async function loadLog() {
    let d; try { d = await call('/api/admin/mail/log?q=' + encodeURIComponent($('#mlq').value.trim())); } catch { return; }
    $('#mlStats').textContent = `Aaj ${d.stats.sent_today} gaye • ${d.stats.failed_today} fail • ${d.stats.queued} line mein`;
    $('#mailLog').innerHTML = d.rows.length ? d.rows.map(r => `<li class="${r.status}">
      <div><strong>${esc(r.to_addr)}</strong> <span class="mini-auto">${KIND[r.kind] || esc(r.kind)}</span> <span class="st ${r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'off' : 'wait'}">${r.status === 'sent' ? 'Gaya' : r.status === 'failed' ? 'Fail' : r.attempts ? `Dobara try (${r.attempts})` : 'Line mein'}</span></div>
      <small class="muted">${esc(r.subject)} • ${esc(r.from_addr)} • ${when(r.sent_at || r.created_at)}</small>
      ${r.status !== 'sent' && r.last_error ? `<small class="err">${esc(r.last_error)}</small>` : ''}</li>`).join('') : '<li class="muted">Abhi tak koi mail nahi gaya.</li>';
  }
  let lqT; $('#mlq').oninput = () => { clearTimeout(lqT); lqT = setTimeout(loadLog, 300); };

  // ================================================================ Promotion ke extra
  function fillCampaign(d) {
    const a = $('#campAudience'), s = $('#campSender'), av = a.value || 'all', sv = s.value || 'offers';
    a.innerHTML = Object.entries(d.audiences || {}).map(([k, v]) => `<option value="${k}">${esc(v.label)} — ${v.n}</option>`).join(''); a.value = av;
    s.innerHTML = (d.senders || []).map(i => `<option value="${i.role}">${esc(i.name)} &lt;${esc(i.addr)}&gt;</option>`).join(''); s.value = sv;
  }
  $('#campPreviewBtn').onclick = async () => {
    const body = { product_id: $('#campProduct').value || undefined, subject: $('#campSubject').value, title: $('#campTitle').value, intro: $('#campIntro').value, button_label: $('#campBtnLabel').value, button_url: $('#campBtnUrl').value,
      sender: $('#campSender').value, badge: $('#campBadge').value, art: $('#campArt').value, coupon: $('#campCoupon').value, coupon_text: $('#campCouponText').value, preview: true };
    showErr($('#campErr'));
    try { const r = await call('/api/admin/newsletter/campaign', { method: 'POST', body }); $('#pvTitle').textContent = r.subject || 'Mail preview'; $('#pvFrame').src = '/api/admin/mail/preview?t=' + Date.now(); A().drawer('#previewDrawer', true); }
    catch (ex) { showErr($('#campErr'), ex.message); }
  };

  // ================================================================ WhatsApp order
  let waRows = [];
  const prods = () => (A().products || []).filter(p => p.active);
  const planOf = id => { for (const p of prods()) for (const pl of p.plans || []) if (pl.id === +id) return { ...pl, product: p }; return null; };
  function waRender() {
    const ps = prods();
    $('#waItems').innerHTML = waRows.map((r, i) => {
      const p = ps.find(x => x.id === +r.product) || ps[0];
      return `<div class="wa-row" data-i="${i}">
        <label class="field">Product<select data-wa="product">${ps.map(x => `<option value="${x.id}" ${p && x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field">Plan<select data-wa="plan">${(p?.plans || []).map(pl => `<option value="${pl.id}" ${pl.id === +r.plan ? 'selected' : ''}>${esc(pl.label)} — ${inr(pl.price)}${pl.delivery === 'auto' ? ` (stock ${pl.stock_left})` : ''}</option>`).join('')}</select></label>
        <label class="field wa-qty">Qty<input data-wa="qty" type="number" min="1" max="10" value="${r.qty}" inputmode="numeric"></label>
        ${waRows.length > 1 ? `<button class="link danger-link" type="button" data-wa-del="${i}">Hatao</button>` : ''}</div>`;
    }).join('');
    waTotal();
  }
  function waTotal() {
    let sub = 0, manual = false;
    for (const r of waRows) { const pl = planOf(r.plan); if (pl) { sub += pl.price * r.qty; if (pl.delivery !== 'auto' && pl.delivery !== 'api') manual = true; } }
    const d = Math.max(0, Math.min(sub - 1, Number($('#waDiscount').value) || 0));
    $('#waTotal').innerHTML = `Total: <b>${inr(sub - d)}</b>${d ? ` <span class="muted">(${inr(sub)} − ${inr(d)})</span>` : ''}${manual && $('#waPaid').checked ? '<br><small class="muted">Is plan ki delivery aap khud likhte ho: order "Deliver karo" mein aayega.</small>' : ''}`;
  }
  async function waOpen() {
    if (!prods().length) await A().loadProducts();
    const first = prods()[0];
    if (!first) { toast('Pehle koi product banao'); return; }
    waRows = [{ product: first.id, plan: first.plans?.[0]?.id, qty: 1 }];
    for (const k of ['waName', 'waPhone', 'waEmail', 'waUtr', 'waNote']) $('#' + k).value = '';
    $('#waDiscount').value = 0; $('#waPaid').checked = true; $('#waDetails').checked = true; $('#waPayRow').hidden = false; $('#waMethod').value = 'WhatsApp UPI';
    showErr($('#waErr')); $('#waSave').disabled = false;
    waRender(); A().drawer('#waDrawer', true); $('#waName').focus();
  }
  $('#waOrderBtn').onclick = waOpen;
  $('#waAdd').onclick = () => { const f = prods()[0]; waRows.push({ product: f.id, plan: f.plans?.[0]?.id, qty: 1 }); waRender(); };
  $('#waItems').addEventListener('change', e => {
    const row = e.target.closest('.wa-row'); if (!row) return;
    const r = waRows[+row.dataset.i], k = e.target.dataset.wa;
    if (k === 'product') { r.product = +e.target.value; r.plan = prods().find(p => p.id === r.product)?.plans?.[0]?.id; waRender(); }
    else if (k === 'plan') { r.plan = +e.target.value; waTotal(); }
    else if (k === 'qty') { r.qty = Math.max(1, Math.min(10, +e.target.value || 1)); waTotal(); }
  });
  $('#waItems').addEventListener('click', e => { const b = e.target.closest('[data-wa-del]'); if (b) { waRows.splice(+b.dataset.waDel, 1); waRender(); } });
  $('#waDiscount').oninput = waTotal;
  $('#waPaid').onchange = () => { $('#waPayRow').hidden = !$('#waPaid').checked; waTotal(); };
  $('#waForm').onsubmit = async e => {
    e.preventDefault(); const b = $('#waSave'); b.disabled = true; showErr($('#waErr'));
    try {
      const o = await call('/api/admin/orders', { method: 'POST', body: { name: $('#waName').value, email: $('#waEmail').value.trim(), phone: $('#waPhone').value, items: waRows.map(r => ({ plan_id: r.plan, qty: r.qty })), discount: $('#waDiscount').value,
        paid: $('#waPaid').checked, method: $('#waMethod').value, utr: $('#waUtr').value, mail_details: $('#waDetails').checked, lang: $('#waLang').value, note: $('#waNote').value } });
      toast(`Order ${o.code} ban gaya${o.status === 'delivered' ? ' aur deliver ho gaya' : o.status === 'paid' ? ' — ab deliver karo' : ''}`);
      A().drawer('#waDrawer', false); A().openOrder(o.code); A().loadStats();
    } catch (ex) { showErr($('#waErr'), ex.message); }
    b.disabled = false;
  };

  GIS.adminMail = { loadMailbox, loadSetup, loadLog, fillCampaign, compose, openMail };
})();
