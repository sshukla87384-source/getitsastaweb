// Email banana (build) aur aaye hue email ko padhna (parse). Koi package nahi.
const crypto = require('node:crypto');

// ====================================================================== BUILD
const ascii = s => /^[\x20-\x7e]*$/.test(s);
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
const rfcDate = (d = new Date()) => `${DAY[d.getUTCDay()]}, ${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} +0000`;

// Header ka text (subject, naam): ASCII ho to waise hi, warna RFC 2047 ke tukde ("Subject: " samet har line ≤ 76 akshar)
function encodeWords(s) {
  s = String(s ?? '').replace(/[\r\n]+/g, ' ');
  if (ascii(s)) return s;
  const out = []; let cur = '';
  for (const ch of s) { if (Buffer.byteLength(cur + ch) > 39) { out.push(cur); cur = ch; } else cur += ch; }
  if (cur) out.push(cur);
  return out.map(c => `=?UTF-8?B?${Buffer.from(c).toString('base64')}?=`).join('\r\n ');
}
// Lambi ASCII line ko space par modo (≤ 78)
function fold(line) {
  if (line.length <= 78 || line.includes('\r\n')) return line;
  const words = line.split(' '); let out = '', cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > 78) { out += (out ? '\r\n ' : '') + cur; cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  return out + (out ? '\r\n ' : '') + cur;
}
const cleanAddr = a => String(a || '').replace(/[\s<>"]/g, '');
function mailbox(name, addr) {
  addr = cleanAddr(addr);
  name = String(name || '').replace(/[\r\n]+/g, ' ').trim();
  if (!name) return `<${addr}>`;
  return ascii(name) ? `"${name.replace(/[\\"]/g, '\\$&')}" <${addr}>` : `${encodeWords(name)} <${addr}>`;
}

// Quoted-printable (text / HTML ke liye; har line ≤ 76)
function qp(text) {
  const bytes = Buffer.from(String(text ?? '').replace(/\r?\n/g, '\r\n'), 'utf8');
  let out = '', line = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 13 && bytes[i + 1] === 10) {
      const last = line.slice(-1);
      if (last === ' ' || last === '\t') line = line.slice(0, -1) + (last === ' ' ? '=20' : '=09');
      out += line + '\r\n'; line = ''; i++; continue;
    }
    const tok = (b === 61 || (b < 32 && b !== 9) || b > 126) ? '=' + b.toString(16).toUpperCase().padStart(2, '0') : String.fromCharCode(b);
    if (line.length + tok.length > 73) { out += line + '=\r\n'; line = ''; }
    line += tok;
  }
  const last = line.slice(-1);
  if (last === ' ' || last === '\t') line = line.slice(0, -1) + (last === ' ' ? '=20' : '=09');
  return out + line + '\r\n';
}

const safeHeader = v => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?');

// { from: {name, addr}, to, subject, text, html, replyTo, headers, messageId, inReplyTo, references, date } → poora message (CRLF)
function build(m) {
  const boundary = 'gis_' + crypto.randomBytes(12).toString('hex');
  const domain = cleanAddr(m.from.addr).split('@')[1] || 'localhost';
  const id = m.messageId || `<${crypto.randomUUID()}@${domain}>`;
  const h = [
    'From: ' + mailbox(m.from.name, m.from.addr),
    'To: ' + (m.toName ? mailbox(m.toName, m.to) : `<${cleanAddr(m.to)}>`),
    fold('Subject: ' + encodeWords(m.subject)),
    'Date: ' + rfcDate(m.date),
    'Message-ID: ' + id,
    'MIME-Version: 1.0',
  ];
  if (m.replyTo) h.push('Reply-To: ' + (typeof m.replyTo === 'string' ? `<${cleanAddr(m.replyTo)}>` : mailbox(m.replyTo.name, m.replyTo.addr)));
  if (m.inReplyTo) h.push('In-Reply-To: ' + safeHeader(m.inReplyTo));
  if (m.references) h.push(fold('References: ' + safeHeader(m.references)));
  for (const [k, v] of Object.entries(m.headers || {})) if (/^[A-Za-z][A-Za-z0-9-]*$/.test(k) && v) h.push(fold(`${k}: ${safeHeader(v)}`));
  if (m.html == null || m.html === '') {            // sirf text (bina HTML) — seedha, ek hi hissa
    h.push('Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable');
    return { raw: h.join('\r\n') + '\r\n\r\n' + qp(m.text || '').replace(/\r\n$/, '') + '\r\n', messageId: id };
  }
  h.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  const parts = [
    `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '', qp(m.text || '').replace(/\r\n$/, ''),
    `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '', qp(m.html || '').replace(/\r\n$/, ''),
    `--${boundary}--`, '',
  ];
  return { raw: h.join('\r\n') + '\r\n\r\n' + parts.join('\r\n'), messageId: id };
}

// ====================================================================== PARSE
const MAX_DEPTH = 8, MAX_PARTS = 120;

function decodeBytes(buf, charset) {
  let cs = String(charset || 'utf-8').trim().toLowerCase().replace(/^["']|["']$/g, '');
  if (cs === 'us-ascii' || cs === 'ascii' || cs === 'ansi_x3.4-1968') cs = 'utf-8';
  if (cs === 'utf8') cs = 'utf-8';
  try { return new TextDecoder(cs).decode(buf); } catch {}
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {}
  return buf.toString('latin1');
}
function qpDecode(str) {
  const s = str.replace(/=\r?\n/g, '');
  const out = Buffer.alloc(s.length); let n = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out[n++] = parseInt(s.substr(i + 1, 2), 16); i += 2; }
    else out[n++] = s.charCodeAt(i) & 0xff;
  }
  return out.subarray(0, n);
}
// =?charset?B/Q?...?= wale tukde kholo (paas-paas ke tukde jod kar, taaki beech se kata akshar bhi sahi bane)
function decodeWords(v) {
  v = String(v ?? '');
  if (!v.includes('=?')) return v;
  const re = /=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g;
  let out = '', last = 0, pend = null, m;
  const flush = () => { if (pend) { out += decodeBytes(Buffer.concat(pend.bufs), pend.cs); pend = null; } };
  while ((m = re.exec(v))) {
    const gap = v.slice(last, m.index);
    if (!(pend && /^\s*$/.test(gap))) { flush(); out += gap; }
    const cs = m[1].split('*')[0].toLowerCase();
    const buf = m[2].toLowerCase() === 'b' ? Buffer.from(m[3], 'base64') : qpDecode(m[3].replace(/_/g, ' '));
    if (pend && pend.cs !== cs) flush();
    (pend ||= { cs, bufs: [] }).bufs.push(buf);
    last = re.lastIndex;
  }
  flush();
  return out + v.slice(last);
}

function parseHeaders(text) {
  const list = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && list.length) list[list.length - 1][1] += ' ' + line.trim();
    else { const c = line.indexOf(':'); if (c > 0) list.push([line.slice(0, c).trim().toLowerCase(), line.slice(c + 1).trim()]); }
  }
  const get = n => { const f = list.find(x => x[0] === n); return f ? f[1] : ''; };
  const all = n => list.filter(x => x[0] === n).map(x => x[1]);
  return { list, get, all };
}

// 'text/html; charset="utf-8"; name*=UTF-8''%E0...' → { value, params }
function parseParams(v) {
  const out = { value: '', params: {} };
  const parts = []; let cur = '', q = false;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (c === '"') q = !q;
    if (c === '\\' && q && i + 1 < v.length) { cur += c + v[++i]; continue; }
    if (c === ';' && !q) { parts.push(cur); cur = ''; } else cur += c;
  }
  parts.push(cur);
  out.value = parts.shift().trim().toLowerCase();
  const cont = {};
  for (const p of parts) {
    const i = p.indexOf('='); if (i < 0) continue;
    let k = p.slice(0, i).trim().toLowerCase(), val = p.slice(i + 1).trim();
    if (val.startsWith('"')) val = val.slice(1, val.endsWith('"') ? -1 : undefined).replace(/\\(.)/g, '$1');
    const star = k.match(/^([^*]+)\*(\d+)?(\*)?$/);
    if (star) { (cont[star[1]] ||= []).push({ n: Number(star[2] || 0), enc: !!star[3] || star[2] === undefined, val }); }
    else out.params[k] = decodeWords(val);
  }
  for (const [k, segs] of Object.entries(cont)) {
    segs.sort((a, b) => a.n - b.n);
    let cs = 'utf-8'; const bufs = [];
    segs.forEach((s, idx) => {
      let val = s.val;
      if (s.enc) {
        if (idx === 0) { const m = val.match(/^([^']*)'[^']*'(.*)$/); if (m) { cs = m[1] || 'utf-8'; val = m[2]; } }
        bufs.push(qpDecode(val.replace(/%([0-9A-Fa-f]{2})/g, '=$1')));
      } else bufs.push(Buffer.from(val, 'latin1'));
    });
    out.params[k] = decodeBytes(Buffer.concat(bufs), cs);
  }
  return out;
}

// "Naam <a@b.com>, c@d.com" → [{ name, addr }]
function parseAddresses(v) {
  v = decodeWordsOutsideAngles(String(v || ''));
  const out = []; let cur = '', q = false, depth = 0, angle = false;
  const push = () => {
    const s = cur.trim(); cur = '';
    if (!s) return;
    const m = s.match(/^(.*)<([^<>]*)>\s*$/);
    let name = '', addr = s;
    if (m) { name = m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1'); addr = m[2]; }
    else addr = s.replace(/\([^)]*\)/g, '');
    addr = addr.trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+$/.test(addr)) out.push({ name: name.slice(0, 120), addr: addr.slice(0, 254) });
  };
  for (const c of v) {
    if (c === '"') q = !q;
    else if (!q && c === '(') depth++;
    else if (!q && c === ')') depth = Math.max(0, depth - 1);
    else if (!q && c === '<') angle = true;
    else if (!q && c === '>') angle = false;
    if ((c === ',' || c === ';') && !q && !depth && !angle) push(); else cur += c;
  }
  push();
  return out;
}
const decodeWordsOutsideAngles = v => v.replace(/[^<]+(?=<|$)/g, s => decodeWords(s));

function splitHead(buf) {
  let i = buf.indexOf('\r\n\r\n'), n = 4;
  const j = buf.indexOf('\n\n');
  if (j >= 0 && (i < 0 || j < i)) { i = j; n = 2; }
  if (i < 0) return { head: buf, body: Buffer.alloc(0) };
  return { head: buf.subarray(0, i), body: buf.subarray(i + n) };
}
const headText = buf => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return buf.toString('latin1'); } };

function transferDecode(body, enc) {
  enc = String(enc || '').trim().toLowerCase();
  if (enc === 'base64') return Buffer.from(body.toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
  if (enc === 'quoted-printable') return qpDecode(body.toString('latin1'));
  return body;
}

function walk(buf, st, depth) {
  const { head, body } = splitHead(buf);
  const h = parseHeaders(headText(head));
  const ct = parseParams(h.get('content-type') || 'text/plain');
  const cd = parseParams(h.get('content-disposition') || '');
  if (++st.parts > MAX_PARTS) return;
  if (ct.value.startsWith('multipart/') && ct.params.boundary && depth < MAX_DEPTH) {
    const b = Buffer.from('--' + ct.params.boundary, 'latin1');
    let pos = body.indexOf(b), starts = [];
    while (pos >= 0) {
      const atLineStart = pos === 0 || body[pos - 1] === 10;
      if (atLineStart) starts.push(pos);
      pos = body.indexOf(b, pos + b.length);
    }
    for (let k = 0; k < starts.length; k++) {
      const s = starts[k] + b.length;
      if (body[s] === 45 && body[s + 1] === 45) break;                      // --boundary-- (khatam)
      let from = body.indexOf('\n', s); if (from < 0) break; from++;
      let to = k + 1 < starts.length ? starts[k + 1] : body.length;
      if (body[to - 1] === 10) to--; if (body[to - 1] === 13) to--;           // boundary se pehle wala CRLF part ka nahi
      if (ct.value === 'multipart/report') st.report = true;
      walk(body.subarray(from, Math.max(from, to)), st, depth + 1);
    }
    return;
  }
  const data = transferDecode(body, h.get('content-transfer-encoding'));
  const filename = (cd.params.filename || ct.params.name || '').replace(/[\r\n\0]/g, '').slice(0, 200);
  const isAttach = cd.value === 'attachment' || (!!filename && !ct.value.startsWith('text/')) || (!ct.value.startsWith('text/') && ct.value !== 'message/delivery-status');
  if (ct.value === 'message/delivery-status') { st.dsn = (st.dsn || '') + data.toString('latin1'); return; }
  if (!isAttach && ct.value === 'text/plain' && st.text === null) { st.text = decodeBytes(data, ct.params.charset); return; }
  if (!isAttach && ct.value === 'text/html' && st.html === null) { st.html = decodeBytes(data, ct.params.charset); return; }
  st.attachments.push({
    filename: filename || (ct.value === 'message/rfc822' ? 'message.eml' : ct.value.startsWith('text/') ? 'text.txt' : 'file'),
    type: /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(ct.value) ? ct.value : 'application/octet-stream',
    size: data.length, cid: (h.get('content-id') || '').replace(/[<>]/g, ''), inline: cd.value === 'inline', data,
  });
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', mdash: '—', ndash: '–', copy: '©', reg: '®', rupee: '₹', bull: '•' };
function htmlToText(html) {
  return String(html || '')
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h[1-6]|li|table|blockquote)>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, t) => { const x = t.replace(/<[^>]+>/g, '').trim(); return /^https?:/i.test(href) && x && !href.includes(x) ? `${x} (${href})` : x || href; })
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// raw (Buffer) → { from, to[], cc[], subject, date, messageId, inReplyTo, references, text, html, attachments[], bounce }
function parse(raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'latin1');
  const { head } = splitHead(buf);
  const h = parseHeaders(headText(head));
  const st = { text: null, html: null, attachments: [], parts: 0, report: false, dsn: '' };
  try { walk(buf, st, 0); } catch (e) { st.text ??= '(Ye mail poora padha nahi ja saka: ' + e.message + ')'; }
  const from = parseAddresses(h.get('from'))[0] || { name: '', addr: '' };
  const d = Date.parse(h.get('date'));
  const out = {
    from, to: parseAddresses(h.get('to')), cc: parseAddresses(h.get('cc')), replyTo: parseAddresses(h.get('reply-to'))[0] || null,
    subject: decodeWords(h.get('subject')).replace(/\s+/g, ' ').trim().slice(0, 300),
    date: Number.isFinite(d) ? d : 0,
    messageId: (h.get('message-id').match(/<[^<>\s]+>/) || [''])[0].slice(0, 300),
    inReplyTo: (h.get('in-reply-to').match(/<[^<>\s]+>/) || [''])[0].slice(0, 300),
    references: (h.get('references').match(/<[^<>\s]+>/g) || []).slice(-12).join(' '),
    autoSubmitted: /auto-(generated|replied)/i.test(h.get('auto-submitted')) || /bulk|junk|list/i.test(h.get('precedence')),
    text: st.text ?? (st.html !== null ? htmlToText(st.html) : ''), html: st.html || '',
    attachments: st.attachments, headers: h, bounce: null,
  };
  // Delivery report (mail wapas aaya): kis address par fail hua
  if (st.dsn) {
    const f = parseHeaders(st.dsn.replace(/\r?\n\r?\n/g, '\n'));
    const rcpt = (f.get('final-recipient') || f.get('original-recipient')).split(';').pop().trim().toLowerCase();
    const action = f.get('action').toLowerCase();
    if (rcpt) out.bounce = { rcpt, action, status: f.get('status'), why: f.get('diagnostic-code').replace(/^smtp;\s*/i, '').slice(0, 300), hard: action === 'failed' && /^5/.test(f.get('status') || '5') };
  }
  return out;
}

module.exports = { build, parse, qp, qpDecode, encodeWords, decodeWords, parseAddresses, parseParams, htmlToText, rfcDate, mailbox };
