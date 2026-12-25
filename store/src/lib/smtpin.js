// Aane wale mail ka chhota SMTP server (Admin → Mailbox ke liye). Sirf apne domain ke apne address par mail leta hai —
// kisi aur ke liye relay nahi karta. Chalu karne ke liye: MAIL_IN_PORT=25 (systemd mein CAP_NET_BIND_SERVICE) + DNS mein MX record.
const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('../config');
const { db } = require('../db');
const direct = require('./direct');

const MAX_CONNS = 40, MAX_PER_IP = 5, MAX_RCPT = 10, MAX_MSGS_PER_CONN = 10, MAX_BAD = 10, MAX_LINE = 4096;
const sget = k => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? '';
let server = null, listening = false, secureContext = null;
const conns = new Map();             // ip → khule connections
const recent = new Map();            // ip → [time, …] (10 minute mein kitne mail)
const dnsbl = new Map();             // ip → { bad, at }

const domains = () => new Set([direct.domain(), ...String(process.env.MAIL_ALIAS_DOMAINS || sget('mail_alias_domains')).toLowerCase().split(/[\s,]+/).filter(Boolean)]);
// Mail tabhi "aa sakta hai" jab server sun raha ho, admin ne band na kiya ho aur DNS ka MX hamari taraf ho
const active = () => listening && sget('mail_inbound') !== '0' && !!(direct.state.mx?.ok || process.env.MAIL_TEST_MX);
const status = () => ({ port: config.MAIL_IN_PORT, listening, tls: !!secureContext, mx: !!direct.state.mx?.ok, on: sget('mail_inbound') !== '0', active: active() });

// ---------- TLS (STARTTLS): apna bana certificate; mail servers ke beech itna kaafi hai ----------
function loadTls() {
  const key = path.join(config.DATA_DIR, 'mail-tls.key'), crt = path.join(config.DATA_DIR, 'mail-tls.crt');
  const use = () => { try { secureContext = tls.createSecureContext({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }); return true; } catch { secureContext = null; return false; } };
  if (use()) return;
  const cn = direct.siteHost() || direct.domain() || 'localhost';
  execFile('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '3650', '-subj', `/CN=${cn}`], { timeout: 30000 }, err => {
    if (err) { console.warn('[mail in] TLS certificate nahi bana (openssl):', err.message.split('\n')[0], '— mail bina STARTTLS ke aayenge.'); return; }
    try { fs.chmodSync(key, 0o600); } catch {}
    if (use()) console.log('[mail in] STARTTLS tayyar');
  });
}

// Spam bhejne wale jaane-maane IP (Spamhaus) — connection par hi mana
async function listed(ip) {
  if (sget('mail_dnsbl') === '0' || !net.isIPv4(ip) || process.env.MAIL_TEST_MX) return false;
  const hit = dnsbl.get(ip);
  if (hit && Date.now() - hit.at < 3600e3) return hit.bad;
  let bad = false;
  try {
    const r = await Promise.race([require('./spf').resolver.resolve4(ip.split('.').reverse().join('.') + '.zen.spamhaus.org'), new Promise((_, rej) => setTimeout(() => rej(new Error('t')), 1500))]);
    bad = r.some(a => /^127\.0\.0\.([2-9]|1[01])$/.test(a));   // 127.255.x = unka error jawab, use ignore karo
  } catch {}
  dnsbl.set(ip, { bad, at: Date.now() });
  if (dnsbl.size > 5000) dnsbl.clear();
  return bad;
}

function onConnection(sock) {
  const ip = String(sock.remoteAddress || '').replace(/^::ffff:/, '');
  const n = (conns.get(ip) || 0) + 1;
  let total = 0; for (const v of conns.values()) total += v;
  const host = direct.siteHost() || direct.domain() || 'localhost';
  if (total >= MAX_CONNS || n > MAX_PER_IP) { sock.end('421 4.7.0 Too many connections, try later\r\n'); return; }
  conns.set(ip, n);
  let cur = sock, buf = Buffer.alloc(0), mode = 'cmd', helo = '', from = null, rcpts = [], secure = false, bad = 0, msgs = 0, chunks = [], size = 0, over = false, closed = false, busyData = false;
  const send = line => { try { if (!closed) cur.write(line + '\r\n'); } catch {} };
  const close = line => { if (line) send(line); closed = true; try { cur.end(); } catch {} setTimeout(() => { try { cur.destroy(); } catch {} }, 2000).unref(); };
  const reset = () => { from = null; rcpts = []; chunks = []; size = 0; over = false; };
  const idle = () => { cur.setTimeout(mode === 'data' ? 180000 : 60000); };
  const wire = s => {
    s.on('data', onData); s.on('timeout', () => close('421 4.4.2 Timeout'));
    s.on('error', () => {}); s.on('close', () => { if (s === cur) { closed = true; const k = (conns.get(ip) || 1) - 1; k > 0 ? conns.set(ip, k) : conns.delete(ip); } });
  };

  async function endOfData() {
    busyData = true;
    const raw = Buffer.concat(chunks), mf = from, to = rcpts.slice(), tooBig = over;
    reset(); mode = 'cmd';
    if (tooBig) { send(`552 5.3.4 Message too big (max ${Math.floor(config.MAIL_MAX_BYTES / 1048576)} MB)`); busyData = false; return; }
    const list = (recent.get(ip) || []).filter(t => t > Date.now() - 600e3);
    if (list.length >= 40) { send('451 4.7.1 Too many messages, try later'); busyData = false; return; }
    list.push(Date.now()); recent.set(ip, list); if (recent.size > 5000) recent.clear();
    try {
      await require('./inbox').receive({ raw, mailFrom: mf, rcpts: to, ip, helo, tls: secure });
      msgs++;
      send('250 2.0.0 OK: message accepted');
    } catch (e) { console.error('[mail in]', e.message); send('451 4.3.0 Could not store the message, try later'); }
    busyData = false;
    if (buf.length) onData(Buffer.alloc(0));
  }

  function command(line) {
    const up = line.toUpperCase();
    if (/^(EHLO|HELO)\b/.test(up)) {
      helo = line.slice(5).trim().slice(0, 100); reset();
      if (up.startsWith('HELO')) return send(`250 ${host}`);
      send(`250-${host}`); send(`250-SIZE ${config.MAIL_MAX_BYTES}`); send('250-8BITMIME');
      if (secureContext && !secure) send('250-STARTTLS');
      return send('250 ENHANCEDSTATUSCODES');
    }
    if (up === 'STARTTLS') {
      if (!secureContext || secure) return send('454 4.7.0 TLS not available');
      send('220 2.0.0 Ready to start TLS');
      const plainSock = cur;
      plainSock.removeAllListeners('data'); plainSock.removeAllListeners('timeout');
      const t = new tls.TLSSocket(plainSock, { isServer: true, secureContext });
      cur = t; secure = true; helo = ''; reset(); buf = Buffer.alloc(0);
      wire(t); idle();
      return;
    }
    if (/^MAIL FROM:/.test(up)) {
      if (!helo) return send('503 5.5.1 Say EHLO first');
      if (from !== null) return send('503 5.5.1 Sender already given');
      if (msgs >= MAX_MSGS_PER_CONN) return close('421 4.7.0 Too many messages on this connection');
      const m = line.match(/^MAIL FROM:\s*<([^>]*)>(.*)$/i);
      if (!m || (m[1] && !/^[^\s@<>]+@[^\s@<>]+$/.test(m[1]))) { bad++; return send('501 5.1.7 Bad sender address'); }
      const sz = Number((m[2].match(/\bSIZE=(\d+)/i) || [])[1] || 0);
      if (sz > config.MAIL_MAX_BYTES) return send(`552 5.3.4 Message too big (max ${Math.floor(config.MAIL_MAX_BYTES / 1048576)} MB)`);
      from = m[1].toLowerCase().slice(0, 254);
      return send('250 2.1.0 OK');
    }
    if (/^RCPT TO:/.test(up)) {
      if (from === null) return send('503 5.5.1 Need MAIL FROM first');
      const m = line.match(/^RCPT TO:\s*<([^>]+)>/i);
      const addr = (m ? m[1] : '').toLowerCase().replace(/^postmaster$/, 'postmaster@' + direct.domain());
      const [local, dom] = addr.split('@');
      if (!m || !local || !dom) { bad++; return send('501 5.1.3 Bad recipient address'); }
      if (!domains().has(dom)) { bad++; return send('550 5.7.1 Relaying denied'); }
      if (!require('./mailer').localParts().has(local.split('+')[0])) { bad++; return send('550 5.1.1 No such user here'); }
      if (rcpts.length >= MAX_RCPT) return send('452 4.5.3 Too many recipients');
      rcpts.push(`${local}@${dom}`.slice(0, 254));
      return send('250 2.1.5 OK');
    }
    if (up === 'DATA') {
      if (!rcpts.length) return send('503 5.5.1 Need RCPT TO first');
      mode = 'data'; chunks = []; size = 0; over = false; idle();
      return send('354 End data with <CR><LF>.<CR><LF>');
    }
    if (up === 'RSET') { reset(); return send('250 2.0.0 OK'); }
    if (up === 'NOOP') return send('250 2.0.0 OK');
    if (up === 'QUIT') return close('221 2.0.0 Bye');
    if (/^VRFY\b/.test(up)) return send('252 2.1.5 Send some mail, I will try my best');
    if (/^(AUTH|EXPN|TURN|ETRN)\b/.test(up)) { bad++; return send('502 5.5.1 Not supported'); }
    bad++;
    send('500 5.5.2 Command not recognized');
  }

  function onData(d) {
    if (closed) return;
    if (d.length) buf = buf.length ? Buffer.concat([buf, d]) : d;
    if (busyData) return;   // pichhla mail abhi rakha ja raha hai
    for (;;) {
      if (mode === 'data') {
        // "\r\n.\r\n" tak sab message hai (shuru mein hi ".\r\n" = khaali message)
        let end = -1, skip = 5;
        if (!chunks.length && buf.length >= 3 && buf[0] === 46 && buf[1] === 13 && buf[2] === 10) { end = 0; skip = 3; }
        else end = buf.indexOf('\r\n.\r\n');
        if (end < 0) {
          const keep = Math.min(buf.length, 4);   // terminator do tukdon mein aa sakta hai
          const part = buf.subarray(0, buf.length - keep);
          if (part.length) { size += part.length; if (size > config.MAIL_MAX_BYTES) over = true; else chunks.push(part); buf = buf.subarray(buf.length - keep); }
          return;
        }
        const part = skip === 3 ? Buffer.alloc(0) : buf.subarray(0, end + 2);
        size += part.length; if (size > config.MAIL_MAX_BYTES) over = true; else chunks.push(part);
        buf = buf.subarray(end + skip);
        // dot-stuffing hatao: jis line ke shuru mein "." hai uska pehla "." bhejne wale ne joda tha
        if (!over) { const all = Buffer.concat(chunks).toString('latin1').replace(/(^|\r\n)\./g, '$1'); chunks = [Buffer.from(all, 'latin1')]; }
        endOfData();
        return;
      }
      const i = buf.indexOf('\r\n');
      if (i < 0) { if (buf.length > MAX_LINE) close('500 5.5.2 Line too long'); return; }
      const line = buf.subarray(0, i).toString('latin1'); buf = buf.subarray(i + 2);
      if (line.length > MAX_LINE) { close('500 5.5.2 Line too long'); return; }
      command(line);
      if (closed) return;
      if (bad > MAX_BAD) { close('421 4.7.0 Too many errors'); return; }
    }
  }

  wire(sock); idle();
  listed(ip).then(isBad => {
    if (closed) return;
    if (isBad) return close('554 5.7.1 Your IP is on a spam blocklist (Spamhaus)');
    send(`220 ${host} ESMTP Get It Sasta`);
  });
}

function start() {
  if (server || !config.MAIL_IN_PORT) return;
  server = net.createServer({ pauseOnConnect: false }, onConnection);
  server.on('error', e => {
    listening = false;
    console.error(`[mail in] Port ${config.MAIL_IN_PORT} par nahi sun paya: ${e.code || e.message}${e.code === 'EACCES' ? ' — systemd unit mein AmbientCapabilities=CAP_NET_BIND_SERVICE chahiye' : ''}`);
  });
  server.listen(config.MAIL_IN_PORT, config.MAIL_IN_HOST, () => { listening = true; console.log(`[mail in] Aane wale mail: port ${config.MAIL_IN_PORT} par sun raha hai`); loadTls(); });
}

module.exports = { start, active, status, domains };
