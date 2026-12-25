// UPI payment apne aap verify — BharatPe ki "payments received" list se:
//  1) Unique amount: har order ko total se kuchh paise kam ka alag amount milta hai (₹469 → ₹468.37).
//     Wahi amount BharatPe mein aate hi order Paid — customer ko UTR nahi daalna padta.
//  2) UTR (backup): customer UTR daale to wahi UTR + amount mila kar Paid.
// Kuch match na ho to order jahan hai wahin rehta hai aur admin haath se Paid karta hai.
const crypto = require('crypto');
const { db, plain, getSettings } = require('../db');
const bharatpe = require('./bharatpe');

const sqlMs = s => Date.parse(String(s).replace(' ', 'T') + 'Z') || 0;
const rs = paise => '₹' + (paise / 100).toFixed(2);
const WINDOW = "datetime('now','-3 days')";   // itne din tak ek amount dobara kisi order ko nahi milta
const getOrder = id => plain(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));

// Unique amount tabhi jab UPI chalu ho, admin ne on rakha ho aur BharatPe login chal raha ho
const uniqueOn = () => { const s = getSettings(); return s.upi_unique === '1' && s.pay_upi === '1' && bharatpe.healthy(); };

// ---------- Unique amount ----------
// total se 1–99 paise kam (bheed ho to ₹2.99 tak). Kabhi poora rupaya nahi (aam payment se alag dikhe),
// aur pichhle 3 din ke kisi order ya bina-order wale payment jaisa nahi.
function pickAmount(total) {
  const base = Math.round(Number(total) * 100);
  const taken = new Set([
    ...db.prepare(`SELECT pay_paise p FROM orders WHERE pay_paise BETWEEN ? AND ? AND created_at > ${WINDOW}`).all(base - 299, base),
    ...db.prepare(`SELECT paise p FROM upi_payments WHERE paise BETWEEN ? AND ? AND seen_at > ${WINDOW}`).all(base - 299, base),
  ].map(r => r.p));
  for (const span of [99, 199, 299]) {
    const free = [];
    for (let k = 1; k <= span; k++) { const p = base - k; if (p >= 100 && p % 100 !== 0 && !taken.has(p)) free.push(p); }
    if (free.length) return free[crypto.randomInt(free.length)];
  }
  return null;
}
// Order ko uska amount do (ek baar). Returns paise ya null.
function assign(orderId) {
  const o = getOrder(orderId);
  if (!o) return null;
  if (o.pay_paise || o.status !== 'awaiting_payment' || !uniqueOn()) return o.pay_paise || null;
  const p = pickAmount(o.total);
  if (p) db.prepare('UPDATE orders SET pay_paise = ? WHERE id = ? AND pay_paise IS NULL').run(p, o.id);
  return p;
}
// Customer ko abhi kaun sa amount dikhana hai: { auto, paise }
function payable(o) {
  const auto = !!o.pay_paise && uniqueOn();
  return { auto, paise: auto ? o.pay_paise : Math.round(o.total * 100) };
}

// ---------- Payment ↔ order ----------
const seen = db.prepare('SELECT order_id FROM upi_payments WHERE utr = ?');
const record = db.prepare(`INSERT INTO upi_payments (utr, paise, payer, vpa, paid_at, order_id, note) VALUES (?,?,?,?,?,?,?)
  ON CONFLICT(utr) DO UPDATE SET order_id = COALESCE(excluded.order_id, order_id), note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE note END`);
const acceptable = (o, t) => t.paise === Math.round(o.total * 100) || (!!o.pay_paise && t.paise === o.pay_paise);

function pay(o, t, how) {
  const orders = require('./orders');
  const typed = o.utr && o.utr !== t.utr ? o.utr : '';
  try {
    if (typed) db.prepare('UPDATE orders SET utr = NULL WHERE id = ?').run(o.id);
    const upd = orders.markPaid(o.id, { method: 'upi', utr: t.utr });
    if (!upd || !['paid', 'delivered'].includes(upd.status) || upd.utr !== t.utr) return false;
  } catch (e) {
    if (typed) { try { db.prepare('UPDATE orders SET utr = ? WHERE id = ? AND utr IS NULL').run(typed, o.id); } catch {} }
    console.error('[upi verify]', o.code, e.message);
    return false;
  }
  const note = `\nBharatPe auto ✓ ${how === 'amount' ? 'unique amount ' + rs(t.paise) : 'UTR'}${t.payer || t.vpa ? ` • ${t.payer} ${t.vpa}`.trimEnd() : ''}${typed ? ` • customer ne UTR likha tha: ${typed}` : ''}`;
  db.prepare("UPDATE orders SET admin_note = TRIM(COALESCE(admin_note,'') || ?) WHERE id = ?").run(note.slice(0, 240), o.id);
  record.run(t.utr, t.paise, t.payer, t.vpa, t.ts, o.id, how);
  hot.delete(o.id);
  return true;
}

// 'verifying' order ka UTR list mein dhoondo → matched | not_found | not_received | amount_mismatch | too_old
function verdict(o, list) {
  const t = list.find(x => x.utr === o.utr);
  if (!t) return { reason: 'not_found' };
  if (!t.received) return { reason: 'not_received', t };
  if (!acceptable(o, t)) return { reason: 'amount_mismatch', t };
  if (t.ts && t.ts < sqlMs(o.created_at) - 10 * 60e3) return { reason: 'too_old', t };
  return { reason: 'matched', t };
}

const noted = new Map();   // order id → last reason (ek hi alert baar baar na jaaye)
function warn(o, v) {
  if (!['amount_mismatch', 'not_received', 'too_old'].includes(v.reason) || noted.get(o.id) === v.reason) return;
  noted.set(o.id, v.reason);
  const why = { amount_mismatch: `amount match nahi (aaya ${rs(v.t.paise)}, chahiye ${o.pay_paise ? rs(o.pay_paise) + ' ya ' : ''}₹${o.total})`, not_received: 'UTR mila par payment received/success nahi', too_old: 'UTR order se pehle ka hai' }[v.reason];
  require('./orders').notifyTelegram(`⚠️ ${o.code} UTR ${o.utr}: ${why}. Admin panel se check karo.`);
}

let prevFetchAt = 0;   // pichhli safal list kab aayi (jis payment ka time na mile uske liye)
// Nayi list ke har payment ko uske order se milao. Returns kitne orders Paid hue.
function matchList(list) {
  let done = 0;
  for (const t of list) {
    if (!t.received || !t.utr || !t.paise) continue;
    const was = seen.get(t.utr);
    if (was && was.order_id) continue;                                   // pehle hi kisi order mein gin liya
    // (a) kisi customer ne yahi UTR likha hai
    const byUtr = plain(db.prepare('SELECT * FROM orders WHERE utr = ?').get(t.utr));
    if (byUtr) {
      if (byUtr.status === 'verifying') {
        const v = verdict(byUtr, list);
        if (v.reason === 'matched') { if (pay(byUtr, t, 'utr')) done++; } else warn(byUtr, v);
      } else if (['paid', 'delivered'].includes(byUtr.status)) record.run(t.utr, t.paise, t.payer, t.vpa, t.ts, byUtr.id, 'manual');
      continue;
    }
    if (was) continue;                                                   // amount se milaan sirf pehli baar dikhne par
    // (b) unique amount: bilkul wahi paise, ek hi khula order, aur payment order banne ke baad ka
    const cands = db.prepare(`SELECT * FROM orders WHERE pay_paise = ? AND status IN ('awaiting_payment','verifying') AND created_at > ${WINDOW}`).all(t.paise).map(plain)
      .filter(o => (t.ts ? t.ts >= sqlMs(o.created_at) - 120e3 : prevFetchAt >= sqlMs(o.created_at)));
    if (cands.length === 1 && pay(cands[0], t, 'amount')) { done++; continue; }
    record.run(t.utr, t.paise, t.payer, t.vpa, t.ts, null, cands.length > 1 ? 'ek se zyada order' : '');
  }
  prevFetchAt = Date.now();
  return done;
}

// Customer ne abhi UTR daala → turant ek baar check
async function tryVerify(o) {
  if (!bharatpe.enabled() || o.status !== 'verifying' || !o.utr) return { status: o.status, reason: 'off' };
  let list, v;
  try {
    list = await bharatpe.transactions();
    v = verdict(o, list);
    if (v.reason === 'not_found') { list = await bharatpe.transactions({ force: true }); v = verdict(o, list); }
  } catch (e) { return { status: o.status, reason: e instanceof bharatpe.Expired ? 'expired' : 'error' }; }
  if (v.reason === 'matched' && pay(o, v.t, 'utr')) return { status: getOrder(o.id).status, reason: 'matched' };
  warn(o, v);
  return { status: o.status, reason: v.reason };
}

// ---------- Kab-kab BharatPe se poochna hai ----------
const hot = new Map();   // order id → kab tak (customer abhi payment page par hai → har ~8 sec)
let lastRun = 0, failUntil = 0, fails = 0, busy = false;
function touch(orderId) {
  const first = !hot.size;
  hot.set(orderId, Date.now() + 90e3);
  if (first) setTimeout(() => tick().catch(() => {}), 200).unref();
}
function gap() {
  const now = Date.now();
  for (const [k, until] of hot) if (until < now) hot.delete(k);
  if (hot.size) return 8e3;
  const r = db.prepare(`SELECT MAX(created_at) c, SUM(status = 'verifying') v FROM orders WHERE status IN ('awaiting_payment','verifying') AND (pay_paise IS NOT NULL OR utr IS NOT NULL) AND created_at > ${WINDOW}`).get();
  if (!r || !r.c) return Infinity;                                       // koi khula UPI order nahi → BharatPe ko mat chhedo
  return r.v || now - sqlMs(r.c) < 2 * 3600e3 ? 60e3 : 5 * 60e3;
}
async function run() {
  const list = await bharatpe.transactions({ force: true });
  return matchList(list);
}
async function tick({ force = false } = {}) {
  if (busy || !bharatpe.healthy()) return 0;
  const now = Date.now();
  if (!force && (now < failUntil || now - lastRun < gap())) return 0;
  busy = true; lastRun = now;
  try { const n = await run(); fails = 0; failUntil = 0; return n; }
  catch (e) {
    // BharatPe na mile to ruk-ruk kar (30s, 1m, 2m … 15m), lagataar nahi
    fails++; failUntil = Date.now() + Math.min(15 * 60e3, 15e3 * 2 ** fails);
    if (!(e instanceof bharatpe.Expired)) console.error('[upi verify]', e.message);
    if (force) throw e;
    return 0;
  } finally { busy = false; }
}
function start() {
  setInterval(() => tick().catch(() => {}), 4e3).unref();
  const prune = () => { try { db.prepare("DELETE FROM upi_payments WHERE seen_at < datetime('now','-45 days')").run(); } catch {} };
  setTimeout(prune, 30e3).unref(); setInterval(prune, 12 * 3600e3).unref();
}

// Admin ke liye: haal ke payments (kis order se jude)
function recent(limit = 12) {
  return db.prepare(`SELECT p.utr, p.paise, p.payer, p.paid_at, p.seen_at, p.note, o.code FROM upi_payments p LEFT JOIN orders o ON o.id = p.order_id ORDER BY p.seen_at DESC, p.rowid DESC LIMIT ?`).all(limit)
    .map(plain).map(r => ({ utr: r.utr, amount: r.paise / 100, payer: r.payer, at: r.paid_at || sqlMs(r.seen_at), order: r.code || '', note: r.note }));
}

module.exports = { assign, payable, pickAmount, uniqueOn, matchList, tryVerify, tick, touch, start, recent };
