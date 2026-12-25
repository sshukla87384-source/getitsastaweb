// DKIM (RFC 6376): har mail par domain ka digital signature. Gmail/Outlook isi se pehchante hain ki mail
// sach mein hamare server se aaya. Sign: rsa-sha256, relaxed/relaxed. Verify: aaye hue mail ke liye.
const crypto = require('node:crypto');

const b64 = buf => buf.toString('base64');

// ---- canonicalization ----
const relaxedBody = body => {
  const lines = body.split('\r\n').map(l => l.replace(/[ \t]+/g, ' ').replace(/ $/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.length ? lines.join('\r\n') + '\r\n' : '';
};
const simpleBody = body => {
  const s = body.replace(/(\r\n)+$/, '');
  return s + '\r\n';   // khaali body bhi ek CRLF
};
const relaxedHeader = (name, value) => name.toLowerCase().trim() + ':' + value.replace(/\r\n/g, '').replace(/[ \t]+/g, ' ').trim() + '\r\n';
const simpleHeader = (name, value) => name + ':' + value + '\r\n';

// "Name: value" lines → [[name, value(with folding)], ...], order wahi
function splitMessage(message) {
  const s = message.replace(/\r?\n/g, '\r\n');
  let i = s.indexOf('\r\n\r\n');
  const head = i < 0 ? s.replace(/\r\n$/, '') : s.slice(0, i), body = i < 0 ? '' : s.slice(i + 4);
  const fields = [];
  for (const line of head.split('\r\n')) {
    if (/^[ \t]/.test(line) && fields.length) fields[fields.length - 1][1] += '\r\n' + line;
    else { const c = line.indexOf(':'); if (c > 0) fields.push([line.slice(0, c), line.slice(c + 1)]); }
  }
  return { fields, body };
}

// h= ki list ke hisaab se headers (neeche se upar; na mile to khaali)
function pickHeaders(fields, names, canon) {
  const used = new Map();
  let data = '';
  for (const raw of names) {
    const name = raw.toLowerCase().trim();
    const all = fields.filter(f => f[0].toLowerCase().trim() === name);
    const n = used.get(name) || 0;
    used.set(name, n + 1);
    const f = all[all.length - 1 - n];
    if (f) data += canon(f[0], f[1]);
  }
  return data;
}

const SIGN_HEADERS = ['from', 'to', 'cc', 'subject', 'date', 'message-id', 'reply-to', 'mime-version', 'content-type',
  'in-reply-to', 'references', 'list-unsubscribe', 'list-unsubscribe-post', 'auto-submitted'];

// message (headers + CRLF CRLF + body, 7-bit) → wahi message, upar DKIM-Signature ke saath
function sign(message, { domain, selector, privateKey, time = Math.floor(Date.now() / 1000) }) {
  const { fields, body } = splitMessage(message);
  const have = new Set(fields.map(f => f[0].toLowerCase().trim()));
  const names = SIGN_HEADERS.filter(h => have.has(h));
  names.push('from');   // "from" do baar: baad mein koi doosra From header jod kar signature na chala sake
  const bh = b64(crypto.createHash('sha256').update(relaxedBody(body), 'latin1').digest());
  // header pehle hi mod kar (har line ≤ 78) likho, phir usi roop ko canonical karke sign karo
  const hl = []; let cur = '';
  for (const n of names) { if (cur && (cur + ':' + n).length > 62) { hl.push(cur + ':'); cur = n; } else cur = cur ? cur + ':' + n : n; }
  hl.push(cur);
  const head = `v=1; a=rsa-sha256; c=relaxed/relaxed;\r\n\td=${domain}; s=${selector}; t=${time};\r\n\th=${hl.join('\r\n\t ')};\r\n\tbh=${bh};\r\n\tb=`;
  const data = pickHeaders(fields, names, relaxedHeader) + relaxedHeader('DKIM-Signature', ' ' + head).replace(/\r\n$/, '');
  const sig = b64(crypto.sign('sha256', Buffer.from(data, 'latin1'), privateKey));
  const folded = head + sig.replace(/.{1,70}/g, '$&\r\n\t').replace(/\r\n\t$/, '');
  const s = message.replace(/\r?\n/g, '\r\n');
  return `DKIM-Signature: ${folded}\r\n${s}`;
}

// ---- verify ----
const parseTags = v => Object.fromEntries(v.replace(/\r\n/g, '').split(';').map(t => t.trim()).filter(Boolean).map(t => { const i = t.indexOf('='); return [t.slice(0, i).trim(), t.slice(i + 1).trim()]; }));

function publicKeyFrom(txt) {
  const t = parseTags(txt);
  if (t.v && t.v !== 'DKIM1') return null;
  const p = (t.p || '').replace(/\s+/g, '');
  if (!p) return null;   // khaali p = key hata di gayi
  const der = Buffer.from(p, 'base64');
  try {
    if ((t.k || 'rsa') === 'ed25519') return crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), der]), format: 'der', type: 'spki' });
    return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch { return null; }
}

// resolveTxt(name) → Promise<string[]> (har record ke tukde jode hue). Nateeja: [{ domain, selector, result: pass|fail|temperror|permerror, why }]
async function verify(message, resolveTxt) {
  const { fields, body } = splitMessage(message);
  const out = [];
  const sigs = fields.filter(f => f[0].toLowerCase().trim() === 'dkim-signature').slice(0, 5);
  for (const sf of sigs) {
    const t = parseTags(sf[1]);
    const res = { domain: (t.d || '').toLowerCase(), selector: t.s || '', result: 'permerror', why: '' };
    out.push(res);
    try {
      if (t.v !== '1' || !t.d || !t.s || !t.h || !t.bh || !t.b) { res.why = 'adhoora signature'; continue; }
      const algo = (t.a || '').toLowerCase();
      if (algo !== 'rsa-sha256' && algo !== 'ed25519-sha256') { res.why = 'algorithm ' + algo; continue; }
      if (t.x && Number(t.x) < Date.now() / 1000) { res.result = 'fail'; res.why = 'signature expire'; continue; }
      const [hc, bc = 'simple'] = (t.c || 'simple/simple').toLowerCase().split('/');
      let cb = bc === 'relaxed' ? relaxedBody(body) : simpleBody(body);
      if (t.l !== undefined && /^\d+$/.test(t.l)) cb = Buffer.from(cb, 'latin1').subarray(0, Number(t.l)).toString('latin1');
      const bh = b64(crypto.createHash('sha256').update(cb, 'latin1').digest());
      if (bh !== t.bh.replace(/\s+/g, '')) { res.result = 'fail'; res.why = 'body badla hua'; continue; }
      let txts;
      try { txts = await resolveTxt(`${t.s}._domainkey.${t.d}`); }
      catch (e) { if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') { res.why = 'key record nahi mila'; } else { res.result = 'temperror'; res.why = 'DNS ' + (e.code || e.message); } continue; }
      const key = (txts || []).map(publicKeyFrom).find(Boolean);
      if (!key) { res.why = 'key record galat'; continue; }
      const canon = hc === 'relaxed' ? relaxedHeader : simpleHeader;
      const names = t.h.split(':');
      // signature wala header khud: b= ki value khaali karke, aakhri CRLF ke bina
      const own = sf[1].replace(/([;\s]|^)b=[^;]*/, (m, p1) => p1 + 'b=');
      const data = pickHeaders(fields.filter(f => f !== sf), names, canon) + canon(sf[0], own).replace(/\r\n$/, '');
      const sig = Buffer.from(t.b.replace(/\s+/g, ''), 'base64');
      const ok = algo === 'ed25519-sha256'
        ? crypto.verify(null, crypto.createHash('sha256').update(data, 'latin1').digest(), key, sig)
        : crypto.verify('sha256', Buffer.from(data, 'latin1'), key, sig);
      res.result = ok ? 'pass' : 'fail';
      if (!ok) res.why = 'signature match nahi hua';
    } catch (e) { res.why = e.message; }
  }
  return out;
}

module.exports = { sign, verify, relaxedBody, relaxedHeader, splitMessage };
