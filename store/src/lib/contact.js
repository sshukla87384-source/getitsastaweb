// Contact form: message database mein, admin ko Telegram / email alert, Admin → Messages mein jawab.
const crypto = require('crypto');
const config = require('../config');
const { db, plain, getSettings } = require('../db');
const { str, int, fail, isEmail, normPhone, isPhone } = require('./util');

const TOPICS = { order: 'Order', payment: 'Payment', refund: 'Refund / replacement', delivery: 'Delivery', product: 'Product question', other: 'Other' };
const STATUSES = ['new', 'replied', 'closed'];

function newTicket() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'M-';
  for (const b of crypto.randomBytes(5)) s += abc[b % abc.length];
  return s;
}

function create(body, customer) {
  // chhupa field bhara = bot. Use lagne do ki message gaya, par save mat karo.
  if (str(body.hp_field, 100)) return { ok: true, ticket: newTicket() };
  const name = str(body.name, 80), email = str(body.email, 120).toLowerCase(), phone = normPhone(body.phone);
  const message = str(body.message, 2000), orderCode = str(body.order_code, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const topic = TOPICS[body.topic] ? body.topic : 'other';
  if (name.length < 2) fail(400, 'Apna naam daalo.');
  if (email && !isEmail(email)) fail(400, 'Sahi email daalo.');
  if (phone && !isPhone(phone)) fail(400, 'Sahi mobile number daalo (10 digit).');
  if (!email && !phone) fail(400, 'Email ya mobile number me se ek zaroor do, taaki hum jawab de sakein.');
  if (message.length < 10) fail(400, 'Message thoda aur likho (kam se kam 10 akshar).');

  const ins = db.prepare('INSERT INTO contact_messages (ticket, name, email, phone, order_code, topic, message, lang, customer_id) VALUES (?,?,?,?,?,?,?,?,?)');
  let ticket;
  for (let i = 0; ; i++) {
    ticket = newTicket();
    try { ins.run(ticket, name, email, phone, orderCode, topic, message, str(body.lang, 10), customer?.id ?? null); break; }
    catch (e) { if (i > 3 || !/UNIQUE/.test(e.message)) throw e; }
  }
  alertAdmin({ ticket, name, email, phone, orderCode, topic, message }).catch(e => console.error('[contact alert]', e.message));
  return { ok: true, ticket };
}

async function alertAdmin(m) {
  const who = [m.phone, m.email].filter(Boolean).join(' • ');
  const text = `📩 Naya contact message ${m.ticket}\n${m.name} • ${who}\nTopic: ${TOPICS[m.topic]}${m.orderCode ? `\nOrder: ${m.orderCode}` : ''}\n\n${m.message.slice(0, 700)}\n\nJawab: Admin → Messages`;
  await require('./bots').notify(text);
  if (config.ADMIN_EMAIL && config.mailReady()) {
    const { queueMail, layout } = require('./mailer');
    const s = getSettings();
    const rows = [['Naam', m.name], ['Mobile', m.phone || '—'], ['Email', m.email || '—'], ['Topic', TOPICS[m.topic]], ['Order', m.orderCode || '—']];
    const { html, text: plainText } = layout({ storeName: s.store_name, art: 'chat', badge: TOPICS[m.topic], lang: 'hinglish', title: `Naya message ${m.ticket}`, intro: m.message.slice(0, 1500), rows,
      button: config.PUBLIC_URL ? { label: 'Admin panel kholo', url: `${config.PUBLIC_URL}/${config.ADMIN_PATH}/#messages` } : undefined });
    queueMail({ to: config.ADMIN_EMAIL, subject: `[Contact] ${TOPICS[m.topic]} — ${m.name} (${m.ticket})`, html, text: plainText, storeName: s.store_name, kind: 'contact' });
  }
}

// ---------- Admin ----------
function list({ status = '', q = '' } = {}) {
  const where = [], args = [];
  if (STATUSES.includes(status)) { where.push('status = ?'); args.push(status); }
  const s = str(q, 60);
  if (s) { where.push('(ticket LIKE ? OR name LIKE ? OR email LIKE ? OR phone LIKE ? OR order_code LIKE ? OR message LIKE ?)'); args.push(...Array(6).fill(`%${s}%`)); }
  const rows = db.prepare(`SELECT * FROM contact_messages ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 300`).all(...args).map(plain);
  const counts = Object.fromEntries(STATUSES.map(k => [k, 0]));
  for (const r of db.prepare('SELECT status, COUNT(*) n FROM contact_messages GROUP BY status').all()) counts[r.status] = r.n;
  return { messages: rows.map(r => ({ ...r, topic_label: TOPICS[r.topic] || r.topic })), counts };
}

const unread = () => db.prepare("SELECT COUNT(*) v FROM contact_messages WHERE status = 'new'").get().v;

function update(id, body) {
  const m = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(int(id));
  if (!m) fail(404, 'Message nahi mila.');
  const status = STATUSES.includes(body.status) ? body.status : m.status;
  const note = body.admin_note !== undefined ? str(body.admin_note, 1000) : m.admin_note;
  db.prepare("UPDATE contact_messages SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?").run(status, note, m.id);
  return { ok: true };
}

function remove(id) {
  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(int(id));
  return { ok: true };
}

module.exports = { create, list, update, remove, unread, TOPICS };
