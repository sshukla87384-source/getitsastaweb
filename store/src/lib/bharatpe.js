// BharatPe UPI auto-verify (UNOFFICIAL).
// BharatPe ka koi public API nahi hai. Ye wahi endpoints use karta hai jo BharatPe ka apna merchant
// dashboard (business.bharatpe.in) use karta hai: mobile + OTP se login, phir "payments received" list.
// Sirf apne KYC wale merchant account ke saath use karo. BharatPe ye endpoints kabhi bhi badal sakta hai
// (Dec 2026 mein login badla tha) — isliye sab hosts env se badal sakte ho, list ke kai tareeke aazmaye
// jaate hain, aur session band ho to UPI wapas manual (UTR → admin verify) par chala jaata hai.
const crypto = require('crypto');
const config = require('../config');
const { db, getSettings } = require('../db');
const { fail } = require('./util');

// Sach batane wala User-Agent (browser hone ka natak nahi)
const UA = process.env.BHARATPE_UA || `GetItSasta-Store/1.0 (+${config.PUBLIC_URL || 'https://getitsasta.com'})`;
const host = (k, d) => (process.env[k] || d).replace(/\/+$/, '');
const ENT = () => host('BHARATPE_ENT_HOST', 'https://api-enterprise.bharatpe.in');
const API = () => host('BHARATPE_API_HOST', 'https://payments-tesseract.bharatpe.in');
const MERCHANT_API = () => host('BHARATPE_MERCHANT_HOST', 'https://api-merchant.bharatpe.in');
const APP_VERSION = process.env.BHARATPE_APP_VERSION || '2.9.14';
const JOURNEY = 'LOGIN_GENERATE_OTP';

const set = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
const get = k => getSettings()[k] || '';

// Session (token) settings mein — admin panel ke bahar kabhi nahi dikhta
function session() { try { return JSON.parse(get('bharatpe_session') || '{}'); } catch { return {}; } }
const saveSession = s => set('bharatpe_session', JSON.stringify(s));
const connected = () => !!session().token;
const enabled = () => getSettings().bharatpe_auto === '1' && connected();
// chal bhi raha hai? (login expire ho to customer ko wapas UTR wala tareeka dikhta hai)
const healthy = () => enabled() && get('bharatpe_status') !== 'expired';

// Is server ka "device id" — ek baar banta hai, phir wahi (dashboard bhi har browser ka ek id bhejta hai)
function deviceId() {
  let d = get('bharatpe_device');
  if (!/^[a-f0-9]{32}$/.test(d)) { d = crypto.randomBytes(16).toString('hex'); set('bharatpe_device', d); }
  return d;
}

// ---------- HTTP ----------
class Expired extends Error {}
async function http(url, { method = 'GET', body, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(url, {
      method, signal: AbortSignal.timeout(15000), redirect: 'error',
      headers: { 'User-Agent': UA, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw new Error('BharatPe se connect nahi hua: ' + (e.cause?.code || e.message)); }
  const text = await r.text().catch(() => '');
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json: json && typeof json === 'object' ? json : {}, text };
}
// { data: {...} } ya seedha {...} — dono chalte hain
const payload = j => (j && j.data && typeof j.data === 'object' && !Array.isArray(j.data) ? j.data : j) || {};
function errText(r) {
  const j = r.json || {};
  let m = j.error?.debug_msg || j.error?.msg || j.error?.message || j.responseMessage || (typeof j.message === 'string' ? j.message : '') || (typeof j.error === 'string' ? j.error : '');
  if (typeof m === 'string' && m.startsWith('{')) { try { m = JSON.parse(m).error?.debug_msg || m; } catch {} }
  return String(m || `HTTP ${r.status}`).slice(0, 160);
}
const isAuthFail = r => r.status === 401 || r.status === 403 || /^(UNAUTHORIZED|UNAUTHENTICATED|TOKEN_EXPIRED|SESSION_EXPIRED)$/i.test(String(r.json?.message || r.json?.status || ''));
// Jawab ka dhancha (values nahi) — log / debug ke liye; token ya customer ka data log mein nahi jaata
function shape(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [shape(v[0], depth + 1), `…×${v.length}`] : [];
  if (v && typeof v === 'object') return depth > 3 ? '{…}' : Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, shape(x, depth + 1)]));
  return typeof v;
}
const logged = new Map();
function logOnce(key, ...msg) { if (logged.get(key) === msg.join(' ')) return; logged.set(key, msg.join(' ')); console.warn('[bharatpe]', ...msg); }

// ---------- Login: mobile → OTP ----------
const pending = new Map();   // uuid → { pat, mobile, at }
async function getPat() {
  const r = await http(ENT() + '/api/v3/auth/csrf');
  const pat = payload(r.json).pat;
  if (r.status !== 200 || !pat) fail(502, 'BharatPe login abhi nahi khul raha (' + errText(r) + '). Thodi der baad try karo; tab tak UPI manual verify par chalega.');
  return String(pat);
}
// 408 = pre-login token purana ho gaya → naya lekar ek baar dobara
async function preAuth(path, body, st) {
  let r = await http(ENT() + path, { method: 'POST', body, headers: { 'x-csrf-token': st.pat } });
  if (r.status === 408) { st.pat = await getPat(); r = await http(ENT() + path, { method: 'POST', body, headers: { 'x-csrf-token': st.pat } }); }
  return r;
}

async function requestOtp(mobile) {
  if (!/^[6-9]\d{9}$/.test(mobile)) fail(400, 'BharatPe wala 10 digit mobile number daalo.');
  for (const [k, p] of pending) if (Date.now() - p.at > 15 * 60e3) pending.delete(k);
  let st, r;
  try { st = { pat: await getPat(), mobile, at: Date.now() }; r = await preAuth('/api/v3/auth/request-otp', { mobile, journey: JOURNEY }, st); }
  catch (e) { if (e.status) throw e; fail(502, e.message); }
  const uuid = payload(r.json).uuid;
  if (r.status >= 300 || r.json.success === false || !uuid) {
    logOnce('otp', 'request-otp', r.status, JSON.stringify(shape(r.json)));
    fail(400, 'BharatPe ne OTP nahi bheja: ' + errText(r));
  }
  pending.set(String(uuid), st);
  return { uuid: String(uuid) };
}

async function verifyOtp(uuid, otp) {
  const st = pending.get(String(uuid));
  if (!st || Date.now() - st.at > 10 * 60e3) fail(400, 'OTP session khatam. Dobara "OTP bhejo" dabao.');
  if (!/^\d{4,6}$/.test(String(otp))) fail(400, 'OTP 4 digit ka hota hai.');
  let r;
  try {
    r = await preAuth('/api/v3/auth/verify-otp', { mobile: st.mobile, otp: String(otp), uuid: String(uuid), journey: JOURNEY,
      appVersion: APP_VERSION, deviceInfo: { deviceId: deviceId(), platform: 'web', version: '1' } }, st);
  } catch (e) { if (e.status) throw e; fail(502, e.message); }
  const d = payload(r.json);
  if (r.status >= 300 || r.json.success === false || !d.accessToken) {
    logOnce('otp', 'verify-otp', r.status, JSON.stringify(shape(r.json)));
    fail(400, 'OTP galat ya expire: ' + errText(r));
  }
  pending.delete(String(uuid));
  const s = { token: String(d.accessToken), refresh: String(d.refreshToken || ''), mobile: st.mobile.replace(/^(\d{2})\d+(\d{2})$/, '$1••••••$2'), at: Date.now(), merchant_id: '', mode: '' };
  s.merchant_id = await merchantId(s).catch(() => '');
  saveSession(s);
  set('bharatpe_status', 'ok');
  set('bharatpe_auto', '1');   // login kiya hai to auto-verify chalu (Settings se band kar sakte ho)
  cache = { at: 0, list: [] };
  return status();
}

// Merchant ID (list maangne mein lagta hai)
async function merchantId(s) {
  const r = await http(ENT() + '/api/v3/user/info', { headers: { token: 'Bearer ' + s.token } });
  const u = payload(r.json);
  let id = u.merchant_id ?? u.merchantId ?? u.merchants?.[0]?.merchantId ?? u.merchants?.[0]?.merchant_id;
  if (!id) {
    const m = await http(MERCHANT_API() + '/merchant/v3/getmerchantinfo', { headers: { token: s.token } });
    id = payload(m.json).merchantId ?? payload(m.json).merchant_id;
    if (!id) logOnce('merchant', 'merchant id nahi mila', r.status, JSON.stringify(shape(r.json)), m.status, JSON.stringify(shape(m.json)));
  }
  return id ? String(id) : '';
}

function logout() { set('bharatpe_session', '{}'); set('bharatpe_status', ''); cache = { at: 0, list: [] }; }

// Access token purana → refresh token se naya (dashboard bhi yahi karta hai)
let refreshing = null;
function refresh() {
  return (refreshing ||= (async () => {
    const s = session();
    if (!s.token || !s.refresh) return false;
    const r = await http(ENT() + '/api/v3/auth/login/refresh', { method: 'POST', body: { accessToken: s.token, refreshToken: s.refresh } });
    const d = payload(r.json);
    if (r.status >= 300 || !d.accessToken) { logOnce('refresh', 'refresh fail', r.status, errText(r)); return false; }
    saveSession({ ...session(), token: String(d.accessToken), refresh: String(d.refreshToken || s.refresh) });
    return true;
  })().catch(e => { logOnce('refresh', 'refresh error', e.message); return false; }).finally(() => { refreshing = null; }));
}

// ---------- Payments received ----------
// BharatPe ki ek entry → hamara chhota sa record (naam alag-alag ho sakte hain)
const pick = (...v) => v.find(x => x !== undefined && x !== null && x !== '');
function toMs(v) {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) { const n = Number(v); return n < 1e11 ? n * 1000 : n; }
  const s = String(v).trim();
  // "2026-12-25 05:10:00" bina timezone = India ka time
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(\.\d+)?$/);
  return Date.parse(m ? `${m[1]}T${m[2].length === 5 ? m[2] + ':00' : m[2]}+05:30` : s) || 0;
}
function norm(t) {
  const utr = String(pick(t.bankReferenceNo, t.bank_reference_no, t.utrId, t.utr, t.rrn) ?? '').trim();
  const status = String(pick(t.status, t.paymentStatus, t.payment_status) ?? '').toUpperCase();
  const type = String(t.type ?? '').toUpperCase();
  return {
    utr, paise: Math.round(Number(pick(t.amount, t.txnAmount, t.netAmount)) * 100) || 0,
    payer: String(pick(t.payerName, t.payer_name, t.customerName) ?? '').slice(0, 60), vpa: String(pick(t.payerVpa, t.payer_vpa, t.payerHandle) ?? '').slice(0, 80),
    ts: toMs(pick(t.paymentTimestamp, t.txn_time_stamp, t.txnTimeStamp, t.timestamp, t.createdAt)),
    status, type, received: status === 'SUCCESS' && (!type || type === 'PAYMENT_RECV'),
  };
}
// Jawab mein se entries ki list dhoondo
function findList(j) {
  const d = j?.data ?? j;
  for (const c of [d?.transactions, d?.list, d?.content, d?.records, d?.txns, d, j?.transactions]) if (Array.isArray(c)) return c;
  return null;
}
const looksOk = r => r.status === 200 && r.json.success !== false && r.json.status !== false && !!findList(r.json);
const ist = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

// List maangne ke tareeke: purana (seedha GET) aur naye dashboard wala (POST). Jo chal jaaye wahi yaad rehta hai.
const MODES = {
  async old(s, win, bearer) {
    const q = new URLSearchParams({ module: 'PAYMENT_QR', sDate: String(win.from), eDate: String(win.to), pageSize: '50', pageCount: '0', isFromOtDashboard: '1' });
    if (s.merchant_id) q.set('merchantId', s.merchant_id);
    return http(`${API()}/api/v1/merchant/transactions?${q}`, { headers: { token: (bearer ? 'Bearer ' : '') + s.token } });
  },
  oldb(s, win) { return MODES.old(s, win, true); },
  async group(s, win) {
    const mid = Number(s.merchant_id) || s.merchant_id;
    let stores = s.stores;
    if (!Array.isArray(stores)) {
      const r = await http(ENT() + '/api/v3/user/stores', { method: 'POST', body: { merchant_ids: [] }, headers: { token: 'Bearer ' + s.token } });
      if (isAuthFail(r)) return r;
      const list = findList(r.json) || payload(r.json).stores || [];
      stores = (Array.isArray(list) ? list : []).map(x => pick(x.id, x.store_id, x.storeId, x.merchant_store_id, x.merchantStoreId)).filter(x => x !== undefined).map(Number).filter(Number.isFinite).slice(0, 200);
      if (!stores.length) logOnce('stores', 'stores nahi mile', r.status, JSON.stringify(shape(r.json)));
      saveSession({ ...session(), stores });
    }
    return http(API() + '/api/v1/merchantGroup/getListing', { method: 'POST', headers: { token: 'Bearer ' + s.token },
      body: { merchants: [{ merchantId: mid, storeIds: stores }], merchantId: mid, storeId: stores, sDate: ist(win.from), eDate: ist(win.to), module: 'PAYMENT_QR', pageSize: 50, pageCount: 0, isFromOtDashboard: true } });
  },
};

let cache = { at: 0, list: [] };
async function fetchList() {
  const s = session();
  if (!s.token) throw new Expired('BharatPe login nahi hai');
  const now = Date.now(), win = { from: now - 2 * 86400e3, to: now + 86400e3 };
  const order = [...new Set([s.mode, 'old', 'oldb', 'group'].filter(m => MODES[m]))];
  let auth = 0, last = null;
  for (const m of order) {
    const r = await MODES[m](session(), win);
    if (looksOk(r)) {
      if (s.mode !== m) saveSession({ ...session(), mode: m });
      return findList(r.json).map(norm);
    }
    if (isAuthFail(r)) auth++;
    else logOnce('list:' + m, `list (${m})`, r.status, errText(r), JSON.stringify(shape(r.json)).slice(0, 400));
    last = r;
  }
  if (auth === order.length) throw new Expired('BharatPe session expire');
  throw new Error('BharatPe: ' + errText(last));
}

async function transactions({ force = false } = {}) {
  if (!force && Date.now() - cache.at < 8000) return cache.list;
  let list;
  try { list = await fetchList(); }
  catch (e) {
    if (!(e instanceof Expired) || !session().token) throw e;
    // ek baar token refresh karke dobara
    if (await refresh()) { try { list = await fetchList(); } catch (e2) { if (!(e2 instanceof Expired)) throw e2; } }
    if (!list) {
      if (get('bharatpe_status') !== 'expired') { set('bharatpe_status', 'expired'); require('./orders').notifyTelegram('⚠️ BharatPe login expire ho gaya. Admin → Settings → BharatPe se dobara OTP login karo. Tab tak UPI manual verify par hai.'); }
      throw new Expired('BharatPe session expire');
    }
  }
  cache = { at: Date.now(), list };
  if (get('bharatpe_status') !== 'ok') set('bharatpe_status', 'ok');
  return list;
}

// UTR + amount match karo. amounts = jo amount chalega (paise mein; unique amount ya poora total). Returns { ok, reason, tx }
//   reason: matched | not_found | not_received | amount_mismatch | too_old | expired | error
async function check(utr, amounts, sinceMs) {
  const want = (Array.isArray(amounts) ? amounts : [Math.round(Number(amounts) * 100)]).filter(Boolean);
  let list;
  try { list = await transactions(); } catch (e) { return { ok: false, reason: e instanceof Expired ? 'expired' : 'error', error: e.message }; }
  let tx = list.find(t => t.utr === utr);
  if (!tx) {
    try { list = await transactions({ force: true }); } catch (e) { return { ok: false, reason: e instanceof Expired ? 'expired' : 'error', error: e.message }; }
    tx = list.find(t => t.utr === utr);
  }
  if (!tx) return { ok: false, reason: 'not_found' };
  const out = { utr, amount: tx.paise / 100, paise: tx.paise, payer: tx.payer, vpa: tx.vpa, ts: tx.ts };
  if (!tx.received) return { ok: false, reason: 'not_received', tx: out };
  if (!want.includes(tx.paise)) return { ok: false, reason: 'amount_mismatch', tx: out };
  if (tx.ts && sinceMs && tx.ts < sinceMs - 10 * 60e3) return { ok: false, reason: 'too_old', tx: out };
  return { ok: true, reason: 'matched', tx: out };
}

function status() {
  const s = session();
  return { connected: !!s.token, enabled: enabled(), auto: getSettings().bharatpe_auto === '1', unique: getSettings().upi_unique === '1', mobile: s.mobile || '', merchant_id: s.merchant_id ? '••' + s.merchant_id.slice(-4) : '', since: s.at || 0, state: get('bharatpe_status') || '' };
}
async function test() {
  const list = await transactions({ force: true });
  return { count: list.length, received: list.filter(t => t.received).length };
}

// Server par haath se jaanch (token ya customer ka data kabhi print nahi hota):
//   node -e "require('./src/lib/bharatpe').debug().then(console.log)"
async function debug() {
  const s = session();
  if (!s.token) return 'BharatPe login nahi hai';
  const now = Date.now(), win = { from: now - 2 * 86400e3, to: now + 86400e3 }, out = [`merchant_id: ${s.merchant_id ? 'hai' : 'NAHI'} • mode: ${s.mode || '-'} • refresh token: ${s.refresh ? 'hai' : 'nahi'}`];
  for (const m of Object.keys(MODES)) {
    try {
      const r = await MODES[m](session(), win), list = findList(r.json);
      out.push(`${m}: HTTP ${r.status} ${looksOk(r) ? 'OK' : errText(r)} • entries: ${list ? list.length : '-'} • shape: ${JSON.stringify(shape(r.json)).slice(0, 900)}`);
      if (list?.length) { const n = norm(list[0]); out.push(`   pehli entry → utr:${n.utr ? 'hai(' + n.utr.length + ')' : 'NAHI'} paise:${n.paise ? 'hai' : 'NAHI'} time:${n.ts ? new Date(n.ts).toISOString() : 'NAHI'} status:${n.status} type:${n.type} received:${n.received}`); }
    } catch (e) { out.push(`${m}: ${e.message}`); }
  }
  return out.join('\n');
}

module.exports = { requestOtp, verifyOtp, logout, check, transactions, status, test, debug, enabled, healthy, connected, Expired };
