// Admin ka Mailbox: aaye hue mail rakhna (file + database), padhna, jawab dena, naya mail likhna.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const { db, plain } = require('../db');
const mime = require('./mime');
const dkim = require('./dkim');
const spf = require('./spf');
const { str, int, fail, isEmail } = require('./util');

const DIR = path.join(config.DATA_DIR, 'mailbox');
const FOLDERS = ['inbox', 'sent', 'spam', 'trash', 'system'];
const fileOf = rel => { const f = path.join(DIR, rel); if (!f.startsWith(DIR + path.sep)) fail(400, 'Galat file'); return f; };
const normSubject = s => String(s || '').replace(/^(\s*(re|fwd?|aw|sv)\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 120);
const threadKey = (other, subject) => crypto.createHash('sha1').update(String(other || '').toLowerCase() + '|' + normSubject(subject)).digest('hex').slice(0, 16);
const snippetOf = t => String(t || '').replace(/^>.*$/gm, '').replace(/\s+/g, ' ').trim().slice(0, 180);

function saveFile(raw) {
  const d = new Date(), sub = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  fs.mkdirSync(path.join(DIR, sub), { recursive: true, mode: 0o750 });
  const rel = `${sub}/${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.eml`;
  fs.writeFileSync(path.join(DIR, rel), raw, { mode: 0o640 });
  return rel;
}

// ---------- Aaya hua mail: asli hai ya nakli? (SPF / DKIM / DMARC) ----------
async function authenticate({ raw, ip, mailFrom, helo, fromAddr }) {
  const out = { spf: 'none', dkim: 'none', dmarc: 'none', dkim_domain: '', policy: '' };
  const fromDomain = String(fromAddr || '').split('@')[1] || '';
  const envDomain = String(mailFrom || '').split('@')[1] || String(helo || '');
  const txt = async n => (await spf.resolver.resolveTxt(n)).map(p => p.join(''));
  const tasks = [
    spf.check(ip, envDomain).then(r => { out.spf = r.result; out.spf_domain = r.domain; }),
    dkim.verify(raw.toString('latin1'), txt).then(list => {
      const aligned = list.find(x => x.result === 'pass' && spf.orgDomain(x.domain) === spf.orgDomain(fromDomain)) || list.find(x => x.result === 'pass');
      if (aligned) { out.dkim = 'pass'; out.dkim_domain = aligned.domain; } else if (list.length) { out.dkim = list[0].result; out.dkim_domain = list[0].domain; }
    }),
    (async () => {
      if (!fromDomain) return;
      for (const d of [...new Set([fromDomain, spf.orgDomain(fromDomain)])]) {
        try { const rec = (await txt('_dmarc.' + d)).find(t => /^v=DMARC1/i.test(t)); if (rec) { out.policy = ((rec.match(/(?:^|;)\s*p=(\w+)/i) || [])[1] || 'none').toLowerCase(); return; } } catch {}
      }
    })(),
  ];
  await Promise.race([Promise.allSettled(tasks), new Promise(r => setTimeout(r, 6000))]);
  const org = spf.orgDomain(fromDomain);
  const spfAligned = out.spf === 'pass' && spf.orgDomain(out.spf_domain) === org;
  const dkimAligned = out.dkim === 'pass' && spf.orgDomain(out.dkim_domain) === org;
  out.dmarc = !out.policy ? (spfAligned || dkimAligned ? 'pass' : 'none') : (spfAligned || dkimAligned ? 'pass' : 'fail');
  return out;
}

// ---------- SMTP se aaya mail yahan aata hai ----------
// { raw: Buffer, mailFrom, rcpts: ['support@…'], ip, helo, tls } → { id, folder }
async function receive(m) {
  const mailer = require('./mailer');
  const host = require('./direct').siteHost() || 'localhost';
  const trace = `Return-Path: <${m.mailFrom}>\r\nReceived: from ${String(m.helo || 'unknown').replace(/[^\w.\-\[\]:]/g, '').slice(0, 80)} ([${m.ip}]) by ${host} with ESMTP${m.tls ? 'S' : ''}; ${mime.rfcDate()}\r\nX-GIS-Rcpt: ${m.rcpts.join(', ')}\r\n`;
  const raw = Buffer.concat([Buffer.from(trace, 'latin1'), m.raw]);
  const p = mime.parse(raw);
  const local = (m.rcpts[0] || '').split('@')[0].split('+')[0];
  const role = Object.keys(mailer.ROLES).find(r => mailer.identity(r).local === local) || local;
  const auth = await authenticate({ raw: m.raw, ip: m.ip, mailFrom: m.mailFrom, helo: m.helo, fromAddr: p.from.addr }).catch(() => ({ spf: 'temperror', dkim: 'temperror', dmarc: 'none' }));

  let folder = 'inbox';
  const isBounce = !!p.bounce || local === 'bounces' || (!m.mailFrom && /mailer-daemon|postmaster/i.test(p.from.addr));
  if (isBounce) folder = 'system';
  else if ((auth.dmarc === 'fail' && (auth.policy === 'reject' || auth.policy === 'quarantine')) || (auth.spf === 'fail' && auth.dkim !== 'pass')) folder = 'spam';

  // hamare bheje mail ka jawab? to usi baat-cheet mein jodo
  let thread = '';
  const ref = p.inReplyTo || p.references.split(' ').pop() || '';
  if (ref) thread = db.prepare('SELECT thread FROM mailbox WHERE msg_id = ? LIMIT 1').get(ref)?.thread || '';
  thread ||= threadKey(p.from.addr, p.subject);
  const cust = p.from.addr ? db.prepare('SELECT id FROM customers WHERE email = ?').get(p.from.addr) : null;
  const rel = saveFile(raw);
  const id = Number(db.prepare(`INSERT INTO mailbox (dir, folder, box, from_addr, from_name, to_addr, subject, snippet, msg_id, in_reply_to, refs, thread, attach, size, auth, file, customer_id, at)
    VALUES ('in', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(folder, role, p.from.addr || m.mailFrom || '', p.from.name, m.rcpts.join(', ').slice(0, 300), p.subject || '(no subject)', snippetOf(p.text), p.messageId, p.inReplyTo, p.references,
    thread, p.attachments.length, raw.length, JSON.stringify(auth), rel, cust?.id ?? null, Date.now()).lastInsertRowid);

  if (p.bounce?.rcpt && p.bounce.hard) {
    // hamara bheja mail wapas aaya: address ko promotion list se hatao aur log mein likho
    mailer.hardBounce(p.bounce.rcpt, p.bounce.why || p.bounce.status);
    db.prepare("UPDATE mail_queue SET status = 'failed', last_error = ? WHERE id = (SELECT id FROM mail_queue WHERE to_addr = ? AND status = 'sent' AND sent_at > ? ORDER BY id DESC LIMIT 1)")
      .run('Wapas aa gaya: ' + (p.bounce.why || p.bounce.status || 'address galat').slice(0, 250), p.bounce.rcpt, Date.now() - 5 * 86400e3);
  }
  if (folder === 'inbox') require('./bots').notify(`📬 Naya mail (${role}@)\n${p.from.name ? p.from.name + ' ' : ''}<${p.from.addr}>\n${p.subject || '(no subject)'}\n\n${snippetOf(p.text).slice(0, 300)}\n\nJawab: Admin → Mailbox`).catch(() => {});
  return { id, folder };
}

// ---------- Admin ----------
const rowView = r => ({ id: r.id, dir: r.dir, folder: r.folder, box: r.box, from: r.from_addr, from_name: r.from_name, to: r.to_addr, subject: r.subject, snippet: r.snippet, seen: !!r.seen, attach: r.attach, at: r.at, customer_id: r.customer_id, status: r.q_status || '', error: r.q_error || '' });
function list({ folder = 'inbox', box = '', q = '', limit = 60, before = 0 } = {}) {
  if (!FOLDERS.includes(folder)) folder = 'inbox';
  const where = ['m.folder = ?'], args = [folder];
  if (box) { where.push('m.box = ?'); args.push(str(box, 40)); }
  const s = str(q, 80);
  if (s) { where.push('(m.subject LIKE ? OR m.from_addr LIKE ? OR m.to_addr LIKE ? OR m.snippet LIKE ? OR m.from_name LIKE ?)'); args.push(...Array(5).fill(`%${s}%`)); }
  if (before) { where.push('m.at < ?'); args.push(int(before)); }
  const rows = db.prepare(`SELECT m.*, q.status AS q_status, q.last_error AS q_error FROM mailbox m LEFT JOIN mail_queue q ON q.id = m.queue_id WHERE ${where.join(' AND ')} ORDER BY m.at DESC LIMIT ?`).all(...args, Math.min(200, limit)).map(rowView);
  const counts = Object.fromEntries(FOLDERS.map(f => [f, { total: 0, unread: 0 }]));
  for (const r of db.prepare('SELECT folder, COUNT(*) n, SUM(CASE WHEN seen = 0 AND dir = \'in\' THEN 1 ELSE 0 END) u FROM mailbox GROUP BY folder').all()) if (counts[r.folder]) counts[r.folder] = { total: r.n, unread: r.u || 0 };
  const boxes = db.prepare("SELECT box, COUNT(*) n FROM mailbox WHERE folder = 'inbox' GROUP BY box ORDER BY n DESC").all();
  return { messages: rows, counts, boxes };
}
const unread = () => db.prepare("SELECT COUNT(*) v FROM mailbox WHERE folder = 'inbox' AND seen = 0 AND dir = 'in'").get().v;
const getRow = id => { const r = plain(db.prepare('SELECT m.*, q.status AS q_status, q.last_error AS q_error FROM mailbox m LEFT JOIN mail_queue q ON q.id = m.queue_id WHERE m.id = ?').get(int(id))); if (!r) fail(404, 'Mail nahi mila.'); return r; };
const parsed = r => { try { return mime.parse(fs.readFileSync(fileOf(r.file))); } catch { return mime.parse(Buffer.from('Subject: ' + r.subject + '\r\n\r\n(Is mail ki file nahi mili.)')); } };

function get(id) {
  const r = getRow(id), p = parsed(r);
  if (!r.seen) db.prepare('UPDATE mailbox SET seen = 1 WHERE id = ?').run(r.id);
  let auth = {}; try { auth = JSON.parse(r.auth || '{}'); } catch {}
  const thread = db.prepare('SELECT id, dir, from_addr, from_name, subject, snippet, at FROM mailbox WHERE thread = ? AND folder != \'trash\' ORDER BY at').all(r.thread).map(plain);
  const cust = r.customer_id ? plain(db.prepare('SELECT id, name, email, phone FROM customers WHERE id = ?').get(r.customer_id)) : null;
  return {
    ...rowView(r), seen: true, auth, text: p.text.slice(0, 200000), has_html: !!p.html && r.dir === 'in',
    cc: p.cc.map(a => a.addr).join(', '), reply_to: p.replyTo?.addr || '', date: p.date || r.at,
    attachments: p.attachments.map((a, i) => ({ n: i, filename: a.filename, type: a.type, size: a.size })),
    thread, customer: cust, size: r.size,
  };
}
// HTML wala roop: alag, band dabbe (sandbox) mein dikhaya jaata hai — script nahi chalti, bahar ki tasveerein nahi khultin
function html(id) {
  const p = parsed(getRow(id));
  const body = p.html || `<pre style="white-space:pre-wrap;font:14px/1.5 sans-serif">${p.text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</pre>`;
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:12px;font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#1b1240;background:#fff;word-break:break-word}img{max-width:100%;height:auto}</style></head><body>${body}</body></html>`;
}
function attachment(id, n) {
  const a = parsed(getRow(id)).attachments[int(n)];
  if (!a) fail(404, 'Attachment nahi mila.');
  return { name: a.filename.replace(/[^\w.\- ()]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file', data: a.data };
}
function update(id, body) {
  const r = getRow(id);
  if (body.folder !== undefined) {
    if (!FOLDERS.includes(body.folder)) fail(400, 'Galat folder');
    db.prepare('UPDATE mailbox SET folder = ? WHERE id = ?').run(body.folder, r.id);
  }
  if (body.seen !== undefined) db.prepare('UPDATE mailbox SET seen = ? WHERE id = ?').run(body.seen ? 1 : 0, r.id);
  return { ok: true };
}
function remove(id) {
  const r = getRow(id);
  if (r.folder !== 'trash') { db.prepare("UPDATE mailbox SET folder = 'trash' WHERE id = ?").run(r.id); return { ok: true, trashed: true }; }
  try { fs.unlinkSync(fileOf(r.file)); } catch {}
  db.prepare('DELETE FROM mailbox WHERE id = ?').run(r.id);
  return { ok: true, deleted: true };
}
function emptyTrash() {
  for (const r of db.prepare("SELECT id, file FROM mailbox WHERE folder = 'trash'").all()) { try { fs.unlinkSync(fileOf(r.file)); } catch {} db.prepare('DELETE FROM mailbox WHERE id = ?').run(r.id); }
  return { ok: true };
}

// ---------- Naya mail / jawab (admin se) ----------
// { to, role, subject, message, reply_to_id?, button_label?, button_url? } → queue mein + "Sent" mein copy
function compose(body) {
  const mailer = require('./mailer');
  if (!mailer.ready()) fail(400, 'Email abhi chalu nahi hai (Settings → Emails dekho).');
  const role = mailer.ROLES[body.role] ? body.role : 'support';
  let to = str(body.to, 200).toLowerCase(), subject = str(body.subject, 200);
  const message = String(body.message || '').replace(/\r\n/g, '\n').trim().slice(0, 20000);
  let inReplyTo = '', references = '', thread = '', quote = '', toName = str(body.to_name, 80);
  if (body.reply_to_id) {
    const o = getRow(body.reply_to_id), op = parsed(o);
    to ||= (op.replyTo?.addr || o.from_addr);
    toName ||= o.from_name;
    subject ||= /^re:/i.test(o.subject) ? o.subject : 'Re: ' + o.subject;
    inReplyTo = o.msg_id; references = [o.refs, o.msg_id].filter(Boolean).join(' ').slice(-900);
    thread = o.thread;
    quote = op.text.split('\n').slice(0, 40).join('\n').slice(0, 2000);
    db.prepare('UPDATE mailbox SET seen = 1 WHERE id = ?').run(o.id);
  }
  if (!isEmail(to)) fail(400, 'Kise bhejna hai? Sahi email daalo.');
  if (!subject) fail(400, 'Subject likho.');
  if (message.length < 2) fail(400, 'Message likho.');
  const btnUrl = str(body.button_url, 300);
  if (btnUrl && !/^https?:\/\//.test(btnUrl)) fail(400, 'Button link https:// se shuru hona chahiye.');
  const id = mailer.identity(role);
  const ceo = role === 'ceo', store = db.prepare("SELECT value FROM settings WHERE key = 'store_name'").get()?.value || 'Get It Sasta';
  const ceoName = db.prepare("SELECT value FROM settings WHERE key = 'ceo_name'").get()?.value || 'Satyam';
  const { html, text } = mailer.layout({
    art: ceo ? 'gem' : role === 'offers' ? 'saving' : role === 'security' ? 'shield' : 'chat', title: subject.replace(/^(re|fwd?)\s*:\s*/i, ''), intro: message,
    blocks: quote ? [{ type: 'pre', title: 'Aapka message', text: quote }] : [],
    button: btnUrl ? { label: str(body.button_label, 40) || 'Open', url: btnUrl } : null,
    sign: ceo ? { name: ceoName, role: `CEO, ${store}` } : { name: id.name, role: id.addr },
  });
  const q = mailer.queueMail({ to, toName, subject, html, text, kind: 'direct', role, inReplyTo, references });
  if (!q) fail(502, 'Mail queue mein nahi gaya. Settings → Emails dekho.');
  // "Sent" ke liye copy (wahi Message-ID, taaki jawab isi baat-cheet mein jude)
  const copy = mime.build({ from: { name: id.name, addr: id.addr }, to, toName, subject, text, html, messageId: q.messageId, inReplyTo, references });
  const rel = saveFile(Buffer.from(copy.raw, 'latin1'));
  const cust = db.prepare('SELECT id FROM customers WHERE email = ?').get(to);
  const mid = Number(db.prepare(`INSERT INTO mailbox (dir, folder, box, from_addr, from_name, to_addr, subject, snippet, msg_id, in_reply_to, refs, thread, seen, size, file, queue_id, customer_id, at)
    VALUES ('out', 'sent', ?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?)`).run(role, id.addr, id.name, to, subject, snippetOf(message), q.messageId, inReplyTo, references, thread || threadKey(to, subject), copy.raw.length, rel, q.id, cust?.id ?? null, Date.now()).lastInsertRowid);
  return { ok: true, id: mid, to, from: id.addr };
}

module.exports = { receive, list, get, html, attachment, update, remove, emptyTrash, compose, unread, authenticate, FOLDERS, DIR };
