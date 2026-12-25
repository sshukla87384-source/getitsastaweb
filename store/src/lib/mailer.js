// Emails: teen raaste — (1) apna server, DKIM ke saath seedha (lib/direct.js), (2) Resend API, (3) SMTP relay.
// Har mail pehle queue (mail_queue) mein jaata hai: fail ho to apne aap dobara try, aur Admin → Emails mein poora log.
const net = require('net');
const tls = require('tls');
const os = require('os');
const config = require('../config');
const { db, getSettings } = require('../db');
const mime = require('./mime');
const direct = require('./direct');
const { layout: tplLayout } = require('./mailtpl');

// ---------- SMTP relay (Hostinger email, Gmail, Zoho…) ----------
function smtpSession(opts) {
  return new Promise((resolve, reject) => {
    let socket, buf = '', waiter = null, done = false;
    const timeout = setTimeout(() => finish(new Error('SMTP timeout')), 20000);
    const finish = err => {
      if (done) return; done = true; clearTimeout(timeout);
      try { socket?.end(); } catch {}
      err ? reject(err) : resolve();
    };
    const onData = d => {
      buf += d.toString('utf8');
      if (!waiter) return;
      const lines = buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          const resp = lines.slice(0, i + 1).join('\n'); buf = lines.slice(i + 1).join('\r\n');
          const w = waiter; waiter = null; w?.(resp); return;
        }
      }
    };
    const read = () => new Promise(r => { waiter = r; if (buf) onData(''); });
    const cmd = async (line, expect) => {
      if (line !== null) socket.write(line + '\r\n');
      const resp = await read();
      if (expect && !expect.test(resp)) throw new Error(`SMTP: "${line ? line.split(' ')[0] : 'connect'}" fail — ${resp.slice(0, 200)}`);
      return resp;
    };
    const attach = s => { socket = s; s.on('data', onData); s.on('error', finish); };

    const run = async () => {
      await cmd(null, /^220/);
      const host = os.hostname() || 'localhost';
      let ehlo = await cmd(`EHLO ${host}`, /^250/);
      if (!opts.secure && /STARTTLS/i.test(ehlo)) {
        await cmd('STARTTLS', /^220/);
        socket.removeListener('data', onData);
        await new Promise((res, rej) => { const t = tls.connect({ socket, servername: opts.host }, res); t.on('error', rej); attach(t); });
        ehlo = await cmd(`EHLO ${host}`, /^250/);
      }
      if (opts.user) {
        await cmd('AUTH LOGIN', /^334/);
        await cmd(Buffer.from(opts.user).toString('base64'), /^334/);
        await cmd(Buffer.from(opts.pass).toString('base64'), /^235/);
      }
      await cmd(`MAIL FROM:<${opts.fromAddr}>`, /^250/);
      await cmd(`RCPT TO:<${opts.to}>`, /^25[01]/);
      await cmd('DATA', /^354/);
      const body = opts.message.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
      await cmd(body + '\r\n.', /^250/);
      socket.write('QUIT\r\n');
      finish();
    };

    const s = opts.secure
      ? tls.connect({ host: opts.host, port: opts.port, servername: opts.host })
      : net.connect({ host: opts.host, port: opts.port });
    attach(s);
    s.once(opts.secure ? 'secureConnect' : 'connect', () => run().catch(finish));
  });
}

// ---------- Kaun sa mail kis address se ----------
// role → [default address ka pehla hissa, default naam]. Admin → Settings → Emails mein badal sakte ho.
const ROLES = {
  security: ['security', '{store}', 'OTP, login alert, password'],            // naam mein "Security" nahi: naye sender ke liye wo phishing jaisa dikhta hai
  orders: ['no-reply', '{store}', 'Order ke mail (apne aap)'],
  support: ['support', '{store} Support', 'Customer se baat-cheet'],
  admin: ['admin', '{store} Admin', 'Aapko aane wali khabar'],
  offers: ['offers', '{store} Offers', 'Promotion aur offers'],
  ceo: ['satyam', 'Satyam from {store}', 'CEO ki taraf se'],
};
// kind → setting key (ON/OFF), group (budget), role (kis address se). 'test' / 'direct' hamesha jaate hain.
const KINDS = {
  otp: { key: 'mail_otp', group: 'essential', role: 'security', label: 'Customer OTP (signup, login, email verify, password reset)' },
  admin_otp: { key: 'mail_admin_otp', group: 'essential', role: 'security', label: 'Admin login OTP' },
  login_alert: { key: 'mail_login_alert', group: 'essential', role: 'security', label: 'Login ki khabar (device, jagah, time)' },
  account: { key: 'mail_account', group: 'order', role: 'ceo', label: 'Naya account: welcome mail' },
  order_placed: { key: 'mail_order_placed', group: 'order', role: 'orders', label: 'Order ban gaya — payment karo' },
  order_paid: { key: 'mail_order_paid', group: 'order', role: 'orders', label: 'Payment mil gaya' },
  order_delivered: { key: 'mail_order_delivered', group: 'order', role: 'orders', label: 'Order delivered' },
  welcome: { key: 'mail_welcome', group: 'marketing', role: 'offers', label: 'Newsletter: welcome + coupon code' },
  referral: { key: 'mail_referral', group: 'order', role: 'offers', label: 'Referral reward (dost ne kharida → aapka code)' },
  campaign: { key: 'mail_campaign', group: 'marketing', role: 'offers', label: 'Promotion / offer (aap bhejte ho)' },
  contact: { key: 'mail_contact', group: 'order', role: 'admin', label: 'Contact form ka naya message (admin ko)' },
  direct: { key: '', group: 'order', role: 'support', label: 'Admin se likha gaya mail' },
  test: { key: '', group: 'essential', role: 'support', label: 'Test email' },
};
const FAST = new Set(['otp', 'admin_otp']);            // der se pahunche to bekaar
const HUMAN = new Set(['direct', 'campaign', 'welcome']);   // inke alawa sab "auto-generated"

const sget = direct.sget;
const cleanLocal = v => String(v || '').trim().toLowerCase().replace(/@.*$/, '').replace(/[^a-z0-9._-]/g, '').slice(0, 40);
function identity(role) {
  const r = ROLES[role] ? role : 'orders';
  const store = sget('store_name') || 'Get It Sasta';
  const local = cleanLocal(sget('mail_id_' + r)) || ROLES[r][0];
  const name = (sget('mail_name_' + r) || ROLES[r][1]).replace('{store}', store).slice(0, 80);
  if (!config.resendReady() && config.smtpReady()) {
    // relay sirf apne hi mailbox se bhejne deta hai
    return { role: r, local, name, addr: (config.SMTP.from.match(/<([^>]+)>/) || [, config.SMTP.from])[1] };
  }
  return { role: r, local, name, addr: `${local}@${direct.domain()}` };
}
const identities = () => Object.keys(ROLES).map(r => ({ ...identity(r), use: ROLES[r][2], default_local: ROLES[r][0] }));
// hamare kaun-kaun se address mail le sakte hain (Mailbox)
const localParts = () => new Set([...Object.keys(ROLES).map(r => identity(r).local), 'postmaster', 'abuse', 'bounces']);

const inboundOn = () => { try { return require('./smtpin').active(); } catch { return false; } };
function replyToFor(role) {
  if (inboundOn()) return role === 'orders' ? identity('support').addr : '';   // jawab seedha Mailbox mein
  const r = sget('mail_reply_to');
  if (r && /@/.test(r)) return r;
  try { return require('./mailbox').supportEmail() || ''; } catch { return ''; }
}

// ---------- Budget: saal bhar ki limit + har type ka ON/OFF ----------
const year = () => String(new Date().getFullYear());
const month = () => new Date().toISOString().slice(0, 7);
function usage() {
  const y = db.prepare('SELECT COALESCE(SUM(n),0) v FROM mail_stats WHERE period = ?').get(year()).v;
  const m = db.prepare('SELECT COALESCE(SUM(n),0) v FROM mail_stats WHERE period = ?').get(month()).v;
  const byKind = Object.fromEntries(db.prepare('SELECT kind, n FROM mail_stats WHERE period = ?').all(year()).map(r => [r.kind, r.n]));
  const cap = Number(sget('mail_year_cap')) || 50000, reserve = Math.min(cap, Number(sget('mail_reserve')) || 0);
  return { year: y, month: m, cap, reserve, left: Math.max(0, cap - y), marketing_left: Math.max(0, cap - reserve - y), byKind };
}
function count(kind, n = 1) {
  const up = db.prepare('INSERT INTO mail_stats (period, kind, n) VALUES (?, ?, ?) ON CONFLICT(period, kind) DO UPDATE SET n = n + excluded.n');
  up.run(year(), kind, n); up.run(month(), kind, n);
}
function allowance(kind) {
  const k = KINDS[kind] || KINDS.order_paid;
  if (k.key && sget(k.key) !== '1') return { ok: false, why: 'off' };
  const u = usage();
  const left = k.group === 'marketing' ? u.marketing_left : k.group === 'essential' ? Infinity : u.left;
  return left > 0 ? { ok: true, left } : { ok: false, why: 'limit' };
}

// ---------- Transport ----------
const ready = () => config.resendReady() || config.smtpReady() || direct.ready();
const via = () => (config.resendReady() ? 'Resend' : config.smtpReady() ? 'SMTP' : direct.ready() ? 'Apna server (DKIM)' : '');

async function resendSend(payload) {
  const res = await fetch(config.RESEND_API + '/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    const e = new Error(d.message || `Resend error ${res.status}`);
    e.temp = res.status >= 500 || res.status === 429;
    throw e;
  }
}

// queue ki ek row bhejo → log mein dikhne wali line
async function transport(row, p) {
  const id = identity(p.role);
  const replyTo = p.replyTo || replyToFor(p.role);
  const headers = { ...(p.headers || {}) };
  if (!HUMAN.has(row.kind)) headers['Auto-Submitted'] = 'auto-generated';
  if (row.kind === 'campaign' || row.kind === 'welcome') headers.Precedence = 'bulk';
  if (config.resendReady()) {
    await resendSend({ from: `${id.name} <${row.from_addr}>`, to: [row.to_addr], subject: row.subject, html: p.html, text: p.text, reply_to: replyTo || undefined, headers });
    return 'Resend';
  }
  const built = mime.build({ from: { name: id.name, addr: row.from_addr }, to: row.to_addr, toName: p.toName, subject: row.subject, text: p.text, html: p.html,
    replyTo: replyTo && replyTo !== row.from_addr ? replyTo : '', headers, messageId: p.messageId, inReplyTo: p.inReplyTo, references: p.references });
  if (config.smtpReady()) { await smtpSession({ ...config.SMTP, fromAddr: row.from_addr, to: row.to_addr, message: built.raw }); return 'SMTP relay'; }
  if (!direct.ready()) { const e = new Error('Email abhi chalu nahi (DNS records / settings).'); e.temp = true; throw e; }
  const envelope = inboundOn() ? `bounces@${direct.domain()}` : row.from_addr;
  const r = await direct.deliver({ from: envelope, to: row.to_addr, raw: built.raw });
  return `${r.host}${r.tls ? ' (TLS)' : ''}: ${r.response}`;
}

// ---------- Queue ----------
const envList = v => String(v || '').split(',').map(Number).filter(n => n > 0);
const RETRY = envList(process.env.MAIL_RETRY_S).length ? envList(process.env.MAIL_RETRY_S) : [60, 300, 900, 3600, 3 * 3600, 6 * 3600, 12 * 3600];
const RETRY_FAST = envList(process.env.MAIL_RETRY_FAST_S).length ? envList(process.env.MAIL_RETRY_FAST_S) : [15, 45, 120];
const busy = new Set();
const newMessageId = () => `<${require('crypto').randomUUID()}@${direct.domain() || 'localhost'}>`;

function enqueue(a, { bulk = 0, campaignId = null } = {}) {
  const role = ROLES[a.role] ? a.role : (KINDS[a.kind]?.role || 'orders');
  const id = identity(role);
  const messageId = a.messageId || newMessageId();
  const payload = JSON.stringify({ html: a.html || '', text: a.text || '', headers: a.headers || {}, role, replyTo: a.replyTo || '', toName: a.toName || '', messageId, inReplyTo: a.inReplyTo || '', references: a.references || '' });
  const qid = Number(db.prepare('INSERT INTO mail_queue (to_addr, from_addr, kind, subject, payload, bulk, campaign_id, next_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(String(a.to).trim().toLowerCase(), id.addr, a.kind, String(a.subject || '').slice(0, 300), payload, bulk ? 1 : 0, campaignId, Date.now(), Date.now()).lastInsertRowid);
  return { id: qid, messageId, from: id };
}

function finishCampaign(cid) {
  if (!cid) return;
  db.prepare(`UPDATE campaigns SET
    sent = (SELECT COUNT(*) FROM mail_queue WHERE campaign_id = ?1 AND status = 'sent'),
    failed = (SELECT COUNT(*) FROM mail_queue WHERE campaign_id = ?1 AND status = 'failed'),
    status = CASE WHEN (SELECT COUNT(*) FROM mail_queue WHERE campaign_id = ?1 AND status = 'queued') = 0 THEN 'done' ELSE 'sending' END
    WHERE id = ?1`).run(cid);
}
// address hi galat nikla → promotion wali list se hatao
function hardBounce(email, why) {
  db.prepare('INSERT INTO mail_bounces (email, why, at) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET why = excluded.why, at = excluded.at').run(email, String(why || '').slice(0, 300), Date.now());
  db.prepare("UPDATE subscribers SET status = 'bounced', bounced_at = datetime('now') WHERE email = ? AND status = 'active'").run(email);
}
const isHardBounce = e => e && e.temp === false && (e.stage === 'dns' || (e.stage === 'rcpt to' && /^55[0-4]$/.test(String(e.code)) && !/spam|block|reputation|policy|rate|listed/i.test(e.message)));

// OTP wale mail ka code log mein na rahe (subject mein hota hai)
const scrub = row => (FAST.has(row.kind) ? String(row.subject).replace(/\d{4,8}/g, '••••••') : row.subject);

async function attempt(qid) {
  if (busy.has(qid)) return 'busy';
  busy.add(qid);
  try {
    const row = db.prepare('SELECT * FROM mail_queue WHERE id = ?').get(qid);
    if (!row || row.status !== 'queued') return row?.status || 'gone';
    let p; try { p = JSON.parse(row.payload); } catch { p = {}; }
    try {
      const info = await transport(row, p);
      db.prepare("UPDATE mail_queue SET status = 'sent', sent_at = ?, attempts = attempts + 1, last_error = ?, payload = '', subject = ? WHERE id = ?").run(Date.now(), String(info || '').slice(0, 300), scrub(row), qid);
      count(row.kind);
      finishCampaign(row.campaign_id);
      return 'sent';
    } catch (e) {
      const n = row.attempts + 1, delays = FAST.has(row.kind) ? RETRY_FAST : RETRY;
      const msg = String(e.message || e).slice(0, 400);
      if (e.temp !== false && n <= delays.length) {
        db.prepare('UPDATE mail_queue SET attempts = ?, next_at = ?, last_error = ? WHERE id = ?').run(n, Date.now() + delays[n - 1] * 1000, msg, qid);
        return 'retry';
      }
      db.prepare("UPDATE mail_queue SET status = 'failed', attempts = ?, last_error = ?, payload = '', subject = ? WHERE id = ?").run(n, msg, scrub(row), qid);
      if (isHardBounce(e)) hardBounce(row.to_addr, msg);
      finishCampaign(row.campaign_id);
      console.error(`[mail] ${row.kind} → ${row.to_addr} FAIL: ${msg}`);
      return 'failed';
    }
  } finally { busy.delete(qid); }
}

let running = false, lastBulk = 0;
const bulkToday = () => db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE bulk = 1 AND status = 'sent' AND sent_at > ?").get(Date.now() - 86400e3).n;
async function tick() {
  if (running) return;
  running = true;
  try {
    if (!ready()) return;
    const now = Date.now();
    const rows = db.prepare("SELECT id FROM mail_queue WHERE status = 'queued' AND bulk = 0 AND next_at <= ? ORDER BY id LIMIT 12").all(now);
    for (let i = 0; i < rows.length; i += 3) await Promise.all(rows.slice(i, i + 3).map(r => attempt(r.id)));
    // promotion: ek-ek karke, din ki limit ke andar (naye server ki izzat bani rahe)
    const gap = Number(process.env.MAIL_BULK_GAP_MS) || 2500;
    if (now - lastBulk >= gap && bulkToday() < (Number(sget('mail_bulk_day')) || 300)) {
      const r = db.prepare("SELECT id FROM mail_queue WHERE status = 'queued' AND bulk = 1 AND next_at <= ? ORDER BY id LIMIT 1").get(now);
      if (r) { lastBulk = now; await attempt(r.id); }
    }
  } catch (e) { console.error('[mail queue]', e.message); }
  finally { running = false; }
}
function housekeeping() {
  const now = Date.now();
  // purana, ab bekaar: OTP 10 minute, baaki 3 din
  db.prepare("UPDATE mail_queue SET status = 'failed', last_error = 'Time nikal gaya — ' || last_error, payload = '' WHERE status = 'queued' AND ((kind IN ('otp','admin_otp') AND created_at < ?) OR (bulk = 0 AND created_at < ?) OR created_at < ?)")
    .run(now - 10 * 60e3, now - 3 * 86400e3, now - 14 * 86400e3);
  db.prepare("DELETE FROM mail_queue WHERE status != 'queued' AND created_at < ?").run(now - 45 * 86400e3);
  for (const c of db.prepare("SELECT id FROM campaigns WHERE status = 'sending'").all()) finishCampaign(c.id);
}
let started = false;
function start() {
  if (started) return; started = true;
  direct.start();
  setInterval(() => tick(), Number(process.env.MAIL_TICK_MS) || 3000).unref();
  setInterval(() => { try { housekeeping(); } catch (e) { console.error('[mail housekeeping]', e.message); } }, 10 * 60e3).unref();
  try { housekeeping(); } catch {}
}

// ---------- Bahar ka API ----------
class MailError extends Error { constructor(msg, bad) { super(msg); this.badAddress = !!bad; } }

// Abhi bhejo aur nateeja batao (OTP jaisa). true = chala gaya / thodi der mein dobara try hoga; false = mail band / limit / set nahi.
// Address hi galat ho to MailError (badAddress) throw hota hai.
async function sendMail(a) {
  const kind = a.kind || 'order_paid';
  const al = allowance(kind);
  if (!al.ok) { console.log(`[mail] ${kind} skip (${al.why === 'off' ? 'admin ne band kiya' : 'saal ki limit'}) → ${a.to}`); return false; }
  if (!ready()) return false;
  const q = enqueue({ ...a, kind });
  const r = await attempt(q.id);
  if (r === 'failed') {
    const row = db.prepare('SELECT last_error FROM mail_queue WHERE id = ?').get(q.id);
    const bad = !!db.prepare('SELECT 1 FROM mail_bounces WHERE email = ? AND at > ?').get(String(a.to).toLowerCase(), Date.now() - 60e3);
    throw new MailError(row?.last_error || 'Mail nahi gaya', bad);
  }
  return true;
}
// Background mein bhejo — order flow kabhi email ki wajah se na ruke
function queueMail(a) {
  try {
    const kind = a.kind || 'order_paid';
    const al = allowance(kind);
    if (!al.ok || !ready()) { if (!al.ok) console.log(`[mail] ${kind} skip (${al.why}) → ${a.to}`); return null; }
    const q = enqueue({ ...a, kind });
    setImmediate(() => attempt(q.id).catch(() => {}));
    return q;
  } catch (e) { console.error('[mail]', a.to, e.message); return null; }
}
// Bahut saare (promotion): sab queue mein, dheere-dheere jaate hain. Jo address pehle wapas aa chuke unhe chhod do.
function sendBulk(messages, { kind = 'campaign', campaignId = null, role } = {}) {
  let queued = 0, skipped = 0;
  const bounced = db.prepare('SELECT 1 FROM mail_bounces WHERE email = ?');
  db.transaction(() => {
    for (const m of messages) {
      if (bounced.get(String(m.to).toLowerCase())) { skipped++; continue; }
      enqueue({ ...m, kind, role: m.role || role }, { bulk: 1, campaignId }); queued++;
    }
  })();
  if (campaignId) finishCampaign(campaignId);
  return { queued, skipped };
}

function log({ q = '', limit = 80 } = {}) {
  const like = `%${String(q).slice(0, 80)}%`;
  return db.prepare('SELECT id, to_addr, from_addr, kind, subject, status, bulk, attempts, next_at, last_error, created_at, sent_at FROM mail_queue WHERE to_addr LIKE ? OR subject LIKE ? ORDER BY id DESC LIMIT ?')
    .all(like, like, Math.min(300, limit)).map(r => ({ ...r, subject: scrub(r) }));
}
const stats = () => ({
  queued: db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE status = 'queued'").get().n,
  sent_today: db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE status = 'sent' AND sent_at > ?").get(Date.now() - 86400e3).n,
  failed_today: db.prepare("SELECT COUNT(*) n FROM mail_queue WHERE status = 'failed' AND created_at > ?").get(Date.now() - 86400e3).n,
  bulk_today: bulkToday(), bulk_day: Number(sget('mail_bulk_day')) || 300,
});

// Design: site ki settings (naam, WhatsApp) apne aap jud jaati hain
function layout(o) {
  const s = getSettings();
  return tplLayout({ ...o, settings: { store_name: s.store_name, whatsapp: s.whatsapp } });
}

module.exports = { sendMail, queueMail, sendBulk, layout, usage, allowance, KINDS, ROLES, identity, identities, localParts, ready, via, start, tick, attempt, log, stats, hardBounce, MailError, inboundOn, replyToFor, enqueue };
