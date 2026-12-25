// Admin password reset (ek baar chalne wale link se). Token URL ke "#" ke baad hota hai.
(() => {
  const $ = s => document.querySelector(s);
  const token = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);   // token address bar / history mein na rahe
  const err = m => { const e = $('#rerr'); e.textContent = m; e.hidden = !m; };
  if (!token) { err('Is page ko reset link se kholo. Link nahi hai to naya link banwao.'); $('#rbtn').disabled = true; }
  $('#rshow').onchange = e => { for (const i of [$('#r1'), $('#r2')]) i.type = e.target.checked ? 'text' : 'password'; };
  $('#rf').onsubmit = async e => {
    e.preventDefault(); err('');
    const a = $('#r1').value, b = $('#r2').value;
    if (a.length < 10) return err('Password kam se kam 10 characters ka rakho.');
    if (a !== b) return err('Dono password ek jaise nahi hain.');
    const btn = $('#rbtn'); btn.disabled = true;
    try {
      const r = await fetch('/api/admin/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password: a, username: ($('#ru')?.value || '').trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Nahi ho paya. Dobara try karo.');
      $('#ruser').textContent = d.username || 'admin';
      $('#rf').hidden = true; $('#rdone').hidden = false;
    } catch (ex) { err(ex.message); btn.disabled = false; }
  };
})();
