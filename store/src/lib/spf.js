// SPF (RFC 7208) jaanch: jis IP se mail aaya, kya bhejne wale domain ne use ijazat di hai? Aaye hue mail ke liye.
const net = require('node:net');
const { Resolver } = require('node:dns').promises;
const resolver = new Resolver({ timeout: 2500, tries: 1 });

const toBig = ip => {
  if (net.isIPv4(ip)) return { bits: 32, v: ip.split('.').reduce((a, o) => (a << 8n) + BigInt(o), 0n) };
  let parts = ip.split('::'), head = parts[0] ? parts[0].split(':') : [], tail = parts.length > 1 && parts[1] ? parts[1].split(':') : [];
  const last = (tail.length ? tail : head).slice(-1)[0] || '';
  if (last.includes('.')) { const v4 = last.split('.').map(Number); (tail.length ? tail : head).splice(-1, 1, ((v4[0] << 8) | v4[1]).toString(16), ((v4[2] << 8) | v4[3]).toString(16)); }
  const full = parts.length > 1 ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return { bits: 128, v: full.reduce((a, h) => (a << 16n) + BigInt(parseInt(h || '0', 16)), 0n) };
};
function inCidr(ip, range) {
  const [addr, len] = range.split('/');
  if (!net.isIP(addr) || net.isIPv4(addr) !== net.isIPv4(ip)) return false;
  const a = toBig(ip), b = toBig(addr), n = len === undefined ? a.bits : Math.min(a.bits, Math.max(0, Number(len)));
  const shift = BigInt(a.bits - n);
  return (a.v >> shift) === (b.v >> shift);
}
const QUAL = { '+': 'pass', '-': 'fail', '~': 'softfail', '?': 'neutral' };

// ip (jahan se connection aaya), domain (envelope sender ka domain, ya HELO) → { result, domain }
async function check(ip, domain, st = { n: 0 }) {
  ip = String(ip).replace(/^::ffff:/, '');
  domain = String(domain || '').toLowerCase().replace(/\.$/, '');
  if (!net.isIP(ip) || !/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(domain)) return { result: 'none', domain };
  let recs;
  try { recs = (await resolver.resolveTxt(domain)).map(p => p.join('')).filter(t => /^v=spf1(\s|$)/i.test(t)); }
  catch (e) { return { result: e.code === 'ENOTFOUND' || e.code === 'ENODATA' ? 'none' : 'temperror', domain }; }
  if (!recs.length) return { result: 'none', domain };
  if (recs.length > 1) return { result: 'permerror', domain };
  const terms = recs[0].split(/\s+/).slice(1).filter(Boolean);
  const redirect = (terms.find(t => /^redirect=/i.test(t)) || '').slice(9);
  const v4 = net.isIPv4(ip);
  const lookup = async fn => { if (++st.n > 10) throw Object.assign(new Error('too many lookups'), { perm: true }); try { return await fn(); } catch (e) { if (e.code === 'ENOTFOUND' || e.code === 'ENODATA') return []; throw e; } };
  try {
    for (const term of terms) {
      if (/^[a-z]+=/i.test(term)) continue;
      const m = term.match(/^([+\-~?])?([a-z0-9]+)(?::([^/]+))?(\/\d+)?(\/\/\d+)?$/i);
      if (!m) return { result: 'permerror', domain };
      const res = QUAL[m[1] || '+'], mech = m[2].toLowerCase(), arg = m[3], c4 = m[4] || '', c6 = (m[5] || '').slice(1);
      const cidr = v4 ? c4 : c6;
      let hit = false;
      if (mech === 'all') hit = true;
      else if (mech === 'ip4' || mech === 'ip6') { const r = term.replace(/^[+\-~?]?ip[46]:/i, ''); hit = (mech === 'ip4') === v4 && inCidr(ip, r); }
      else if (mech === 'a') { const ips = await lookup(() => (v4 ? resolver.resolve4(arg || domain) : resolver.resolve6(arg || domain))); hit = ips.some(x => inCidr(ip, x + cidr)); }
      else if (mech === 'mx') {
        const mx = await lookup(() => resolver.resolveMx(arg || domain));
        for (const r of mx.slice(0, 10)) { const ips = await lookup(() => (v4 ? resolver.resolve4(r.exchange) : resolver.resolve6(r.exchange))); if (ips.some(x => inCidr(ip, x + cidr))) { hit = true; break; } }
      }
      else if (mech === 'include') { if (++st.n > 10) return { result: 'permerror', domain }; const r = await check(ip, arg, st); if (r.result === 'pass') hit = true; else if (r.result === 'temperror' || r.result === 'permerror') return { result: r.result, domain }; }
      else if (mech === 'exists' || mech === 'ptr') continue;   // inka sahaara nahi lete
      else return { result: 'permerror', domain };
      if (hit) return { result: res, domain };
    }
    if (redirect) { if (++st.n > 10) return { result: 'permerror', domain }; const r = await check(ip, redirect, st); return { result: r.result === 'none' ? 'permerror' : r.result, domain }; }
    return { result: 'neutral', domain };
  } catch (e) { return { result: e.perm ? 'permerror' : 'temperror', domain }; }
}

// "mail.shop.co.in" → "shop.co.in" (DMARC ke liye "ek hi sanstha" ka domain)
const TWO = new Set(['co.in', 'net.in', 'org.in', 'gen.in', 'firm.in', 'ind.in', 'ac.in', 'edu.in', 'res.in', 'gov.in', 'nic.in', 'co.uk', 'org.uk', 'me.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'ne.jp', 'or.jp', 'com.br', 'co.za', 'com.sg', 'com.my', 'com.pk', 'com.bd', 'com.np', 'com.cn', 'com.hk', 'com.tr', 'com.mx', 'co.kr', 'co.id', 'co.th', 'com.ph', 'com.vn', 'com.sa', 'com.eg', 'com.ng', 'co.ke', 'com.ar', 'com.co', 'co.il']);
function orgDomain(d) {
  const p = String(d || '').toLowerCase().replace(/\.$/, '').split('.');
  if (p.length <= 2) return p.join('.');
  return TWO.has(p.slice(-2).join('.')) ? p.slice(-3).join('.') : p.slice(-2).join('.');
}

module.exports = { check, inCidr, orgDomain, resolver };
