// Apne server se seedha mail bhejna: DKIM signature + receiver ke mail server (MX) par seedhi delivery.
// Koi third-party service nahi. Zaroorat: DNS mein SPF + DKIM (+ DMARC) records — Admin → Settings → Emails mein dikhte hain.
const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Resolver } = require('node:dns').promises;
const config = require('../config');
const { db } = require('../db');
const dkim = require('./dkim');

const resolver = new Resolver({ timeout: 4000, tries: 2 });
const sget = k => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? '';
const sset = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));

// ---------- Domain, key, pehchaan ----------
const siteHost = () => { try { return new URL(config.PUBLIC_URL).hostname.replace(/^www\./, ''); } catch { return ''; } };
const envFromDomain = () => (String(config.MAIL_FROM).match(/@([a-z0-9.-]+)/i) || [])[1] || '';
const domain = () => (process.env.MAIL_DOMAIN || sget('mail_domain') || envFromDomain() || siteHost()).toLowerCase();
const selector = () => sget('dkim_selector') || 'gis1';
const KEY_FILE = path.join(config.DATA_DIR, 'dkim.pem');

let keyCache = null;
function privateKey() {
  if (keyCache) return keyCache;
  try { keyCache = crypto.createPrivateKey(fs.readFileSync(KEY_FILE)); } catch { keyCache = null; }
  return keyCache;
}
function ensureKey() {
  if (privateKey()) return true;
  const { privateKey: pem } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  fs.writeFileSync(KEY_FILE, pem, { mode: 0o600 });
  keyCache = null;
  return !!privateKey();
}
const publicKeyB64 = () => { const k = privateKey(); return k ? crypto.createPublicKey(k).export({ type: 'spki', format: 'der' }).toString('base64') : ''; };

// ---------- DNS ki haalat (SPF / DKIM / DMARC / MX / reverse) ----------
const state = { at: 0, ip: '', helo: '', spf: null, dkim: null, dmarc: null, mx: null, ptr: null, checking: null };
const txt = async name => (await resolver.resolveTxt(name)).map(parts => parts.join(''));
const soft = async fn => { try { return await fn(); } catch (e) { return e.code === 'ENOTFOUND' || e.code === 'ENODATA' ? [] : null; } };   // [] = record nahi, null = DNS se jawab nahi

async function check(force) {
  if (state.checking) return state.checking;
  if (!force && Date.now() - state.at < 60e3) return view();
  state.checking = (async () => {
    const d = domain(), host = siteHost();
    if (process.env.MAIL_TEST_MX) { Object.assign(state, { at: Date.now(), ip: '127.0.0.1', helo: host || 'localhost', spf: { ok: true }, dkim: { ok: !!privateKey() }, dmarc: { ok: true }, mx: { ok: true }, ptr: { ok: true } }); return view(); }
    const ip = process.env.MAIL_IP || ((await soft(() => resolver.resolve4(host))) || [])[0] || '';
    const [spfT, dkimT, dmarcT, mx, ptr] = await Promise.all([
      soft(() => txt(d)), soft(() => txt(`${selector()}._domainkey.${d}`)), soft(() => txt(`_dmarc.${d}`)),
      soft(() => resolver.resolveMx(d)), ip ? soft(() => resolver.reverse(ip)) : [],
    ]);
    const spfRec = (spfT || []).filter(t => /^v=spf1(\s|$)/i.test(t));
    const pub = publicKeyB64();
    const dk = (dkimT || []).find(t => /p=/.test(t)) || '';
    const dm = (dmarcT || []).find(t => /^v=DMARC1/i.test(t)) || '';
    // reverse DNS ka naam wapas isi IP par aana chahiye; wahi naam HELO mein jaata hai
    let helo = host, ptrOk = false, ptrName = (ptr || [])[0] || '';
    if (ptrName) { const back = await soft(() => resolver.resolve4(ptrName)); if ((back || []).includes(ip)) { helo = ptrName; ptrOk = true; } }
    Object.assign(state, {
      at: Date.now(), ip, helo: process.env.MAIL_HELO || helo,
      spf: spfT === null ? { ok: false, why: 'dns' } : { ok: spfRec.length === 1 && !!ip && new RegExp(`(^|\\s)\\+?(ip4:${ip.replace(/\./g, '\\.')}(/32)?|a|mx)(\\s|$)`, 'i').test(spfRec[0]), found: spfRec.join(' | '), many: spfRec.length > 1 },
      dkim: dkimT === null ? { ok: false, why: 'dns' } : { ok: !!pub && (dk.match(/p=([^;]*)/)?.[1] || '').replace(/\s+/g, '') === pub, found: dk ? dk.slice(0, 60) + '…' : '' },
      dmarc: dmarcT === null ? { ok: false, why: 'dns' } : { ok: !!dm, found: dm },
      mx: mx === null ? { ok: false, why: 'dns' } : { ok: (mx || []).some(r => r.exchange.replace(/\.$/, '').toLowerCase() === host || r.exchange.replace(/\.$/, '').toLowerCase() === d), found: (mx || []).map(r => `${r.priority} ${r.exchange}`).join(', ') },
      ptr: { ok: ptrOk, found: ptrName },
    });
    return view();
  })().finally(() => { state.checking = null; });
  return state.checking;
}

// DNS mein jo records chahiye (admin ko dikhane ke liye)
function records() {
  const d = domain(), ip = state.ip || process.env.MAIL_IP || '';
  const have = state.spf?.found && !state.spf.many ? state.spf.found : '';
  // pehle se SPF ho to usi mein apna IP jodo (do SPF records galat hote hain)
  const spf = have && !state.spf.ok ? have.replace(/\s+([~\-?+]?all)\s*$/i, ` ip4:${ip} $1`) : `v=spf1 ip4:${ip || 'SERVER-IP'} ~all`;
  return [
    { key: 'spf', label: 'SPF', type: 'TXT', name: '@', value: spf, ok: !!state.spf?.ok, found: state.spf?.found || '', note: state.spf?.many ? 'Do SPF records mile — sirf ek rakho.' : '' },
    { key: 'dkim', label: 'DKIM', type: 'TXT', name: `${selector()}._domainkey`, value: `v=DKIM1; k=rsa; p=${publicKeyB64()}`, ok: !!state.dkim?.ok, found: state.dkim?.found || '' },
    { key: 'dmarc', label: 'DMARC', type: 'TXT', name: '_dmarc', value: 'v=DMARC1; p=quarantine; adkim=r; aspf=r', ok: !!state.dmarc?.ok, found: state.dmarc?.found || '' },
    { key: 'mx', label: 'MX', type: 'MX', name: '@', value: siteHost() || d, priority: 10, ok: !!state.mx?.ok, found: state.mx?.found || '', optional: true },
  ].map(r => ({ ...r, host: r.name === '@' ? d : `${r.name}.${d}` }));
}
const view = () => ({ domain: domain(), ip: state.ip, helo: state.helo, checked_at: state.at, has_key: !!privateKey(), mode: mode(), ready: ready(), records: records(), ptr: state.ptr || { ok: false, found: '' } });

// mail_direct: 'auto' (records sahi hote hi chalu) | 'on' | 'off'
const mode = () => { const m = sget('mail_direct'); return m === 'on' || m === 'off' ? m : 'auto'; };
function ready() {
  if (!privateKey() || !domain()) return false;
  const m = mode();
  if (m === 'off') return false;
  if (m === 'on') return true;
  return !!(state.spf?.ok && state.dkim?.ok);
}

// ---------- SMTP: ek receiver server se baat ----------
class SmtpError extends Error {
  constructor(msg, { temp = true, code = 0, stage = '' } = {}) { super(msg); this.temp = temp; this.code = code; this.stage = stage; }
}

function talk({ host, port = 25, name, helo, from, to, data, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    let socket, buf = '', waiter = null, done = false, timer, secure = false, stage = 'connect';
    const finish = (err, val) => {
      if (done) return; done = true; clearTimeout(timer);
      try { socket?.destroy(); } catch {}
      err ? reject(err) : resolve(val);
    };
    const arm = (ms = timeoutMs) => { clearTimeout(timer); timer = setTimeout(() => finish(new SmtpError(`${host}: jawab nahi aaya (${stage})`, { stage })), ms); };
    const onData = d => {
      buf += d.toString('latin1');
      if (buf.length > 65536) return finish(new SmtpError(`${host}: bahut lamba jawab`, { stage }));
      if (!waiter) return;
      const lines = buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3}( |$)/.test(lines[i])) {
          const resp = lines.slice(0, i + 1).join('\n'); buf = lines.slice(i + 1).join('\r\n');
          const w = waiter; waiter = null; return w(resp);
        }
      }
    };
    const read = () => new Promise(r => { waiter = r; arm(); if (buf) onData(''); });
    const cmd = async (line, st) => {
      stage = st;
      if (line !== null) socket.write(line + '\r\n');
      const resp = await read();
      const code = Number(resp.slice(0, 3));
      return { code, resp };
    };
    const need = ({ code, resp }, ok) => {
      if (ok.test(String(code))) return resp;
      throw new SmtpError(`${stage}: ${resp.replace(/\n/g, ' ').slice(0, 300)}`, { temp: code < 500, code, stage });
    };
    const attach = s => { socket = s; s.on('data', onData); s.on('error', e => finish(new SmtpError(`${host}: ${e.code || e.message}`, { stage }))); s.on('close', () => finish(new SmtpError(`${host}: connection band ho gaya (${stage})`, { stage }))); };

    const run = async () => {
      need(await cmd(null, 'greeting'), /^220$/);
      let ehlo = await cmd(`EHLO ${helo}`, 'ehlo');
      if (ehlo.code >= 500) ehlo = await cmd(`HELO ${helo}`, 'helo');
      need(ehlo, /^250$/);
      if (/^250[ -]STARTTLS\b/im.test(ehlo.resp)) {
        const st = await cmd('STARTTLS', 'starttls');
        if (st.code === 220) {
          socket.removeAllListeners('data'); socket.removeAllListeners('error'); socket.removeAllListeners('close');
          // mail servers ke beech "opportunistic" TLS: certificate kaisa bhi ho, bina TLS se behtar
          const t = tls.connect({ socket, servername: net.isIP(name) ? undefined : name, rejectUnauthorized: false });
          await new Promise((res, rej) => { t.once('secureConnect', res); t.once('error', rej); });
          buf = ''; attach(t); secure = true;
          need(await cmd(`EHLO ${helo}`, 'ehlo'), /^250$/);
        }
      }
      need(await cmd(`MAIL FROM:<${from}>`, 'mail from'), /^250$/);
      need(await cmd(`RCPT TO:<${to}>`, 'rcpt to'), /^25[01]$/);
      need(await cmd('DATA', 'data'), /^354$/);
      const body = data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..').replace(/\r\n$/, '');
      stage = 'body'; arm(120000);
      socket.write(body + '\r\n.\r\n');
      const end = await read();
      const code = Number(end.slice(0, 3));
      if (code !== 250) throw new SmtpError(`body: ${end.replace(/\n/g, ' ').slice(0, 300)}`, { temp: code < 500, code, stage: 'body' });
      try { socket.write('QUIT\r\n'); } catch {}
      finish(null, { response: end.replace(/\n/g, ' ').slice(0, 200), tls: secure, host });
    };

    arm(15000);
    const s = net.connect({ host, port, family: 4 });
    attach(s);
    s.once('connect', () => run().catch(e => finish(e instanceof SmtpError ? e : new SmtpError(`${host}: ${e.message}`, { stage }))));
  });
}

// Receiver domain ke mail servers (priority ke hisaab se)
async function mxHosts(rcptDomain) {
  if (process.env.MAIL_TEST_MX) { const [h, p] = process.env.MAIL_TEST_MX.split(':'); return [{ host: h, port: Number(p) || 25, name: rcptDomain }]; }
  let mx;
  try { mx = await resolver.resolveMx(rcptDomain); }
  catch (e) {
    if (e.code === 'ENOTFOUND') throw new SmtpError(`"${rcptDomain}" naam ka koi domain nahi hai.`, { temp: false, stage: 'dns' });
    if (e.code !== 'ENODATA') throw new SmtpError(`DNS: ${e.code || e.message}`, { stage: 'dns' });
    mx = [];
  }
  if (mx.length === 1 && (mx[0].exchange === '' || mx[0].exchange === '.')) throw new SmtpError(`"${rcptDomain}" mail nahi leta.`, { temp: false, stage: 'dns' });
  const names = mx.length ? mx.sort((a, b) => a.priority - b.priority).map(r => r.exchange.replace(/\.$/, '')) : [rcptDomain];
  const out = [];
  for (const name of names.slice(0, 4)) {
    try { for (const ip of (await resolver.resolve4(name)).slice(0, 2)) out.push({ host: ip, port: 25, name }); } catch {}
  }
  if (!out.length) throw new SmtpError(mx.length ? `"${rcptDomain}" ka mail server nahi mila.` : `"${rcptDomain}" par mail nahi ja sakta (koi mail server nahi).`, { temp: mx.length > 0, stage: 'dns' });
  return out.slice(0, 5);
}

// raw (bina signature ka message) → sign karke deliver. Kamyaab: { response, host, tls }. Warna SmtpError (temp = baad mein dobara try).
async function deliver({ from, to, raw }) {
  const key = privateKey();
  if (!key) throw new SmtpError('DKIM key nahi hai.', { temp: false, stage: 'setup' });
  const rcptDomain = String(to).split('@')[1] || '';
  const hosts = await mxHosts(rcptDomain.toLowerCase());
  const signed = dkim.sign(raw, { domain: domain(), selector: selector(), privateKey: key });
  const helo = state.helo || siteHost() || 'localhost';
  let last;
  for (const h of hosts) {
    try { return await talk({ ...h, helo, from, to, data: signed }); }
    catch (e) {
      last = e;
      // address / message ko saaf mana kiya → doosre server par bhi wahi jawab milega
      if (!e.temp && ['mail from', 'rcpt to', 'data', 'body'].includes(e.stage)) throw e;
    }
  }
  throw last;
}

function start() {
  if (!domain()) return;
  try { ensureKey(); } catch (e) { console.error('[mail] DKIM key nahi bani:', e.message); }
  check(true).catch(() => {});
  setInterval(() => { if (mode() === 'auto' || Date.now() - state.at > 6 * 3600e3) check(true).catch(() => {}); }, 10 * 60e3).unref();
}

module.exports = { ready, mode, check, view, records, deliver, ensureKey, domain, selector, start, SmtpError, privateKey, sget, sset, siteHost, state, talk };
