// IP se lagbhag jagah (sheher, state, desh) — login alert ke liye. Ek free lookup, nateeja 7 din yaad rehta hai.
// Sirf IP address bheja jaata hai, aur kuch nahi. Settings mein "geo_lookup" = 0 karke band kar sakte ho.
const net = require('node:net');
const { db } = require('../db');

const APIS = (process.env.GEO_API ? [process.env.GEO_API] : ['https://get.geojs.io/v1/ip/geo/{ip}.json', 'https://ipwho.is/{ip}']);
const TTL = 7 * 86400e3;
const s = v => String(v ?? '').replace(/[^\p{L}\p{N} .,'()\-]/gu, '').trim().slice(0, 60);

function isPublic(ip) {
  if (!net.isIP(ip)) return false;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224);
  }
  return !/^(::1$|fe80:|fc|fd|::ffff:(10|127|192\.168)\.)/i.test(ip);
}
const label = g => [g.city, g.region && g.region !== g.city ? g.region : '', g.country].filter(Boolean).join(', ');

async function lookup(ip) {
  ip = String(ip || '').replace(/^::ffff:/, '');
  const none = { ip, city: '', region: '', country: '', org: '', label: '', tz: '' };
  if (!isPublic(ip)) return none;
  if ((db.prepare("SELECT value FROM settings WHERE key = 'geo_lookup'").get()?.value ?? '1') === '0') return none;
  const hit = db.prepare('SELECT data, at FROM geo_cache WHERE ip = ?').get(ip);
  if (hit && Date.now() - hit.at < TTL) { try { return JSON.parse(hit.data); } catch {} }
  for (const api of APIS) {
    try {
      const r = await fetch(api.replace('{ip}', encodeURIComponent(ip)), { signal: AbortSignal.timeout(2500), headers: { 'User-Agent': 'GetItSasta-Store/1.0', Accept: 'application/json' } });
      if (!r.ok) continue;
      const d = await r.json();
      if (d.success === false) continue;
      const g = { ip, city: s(d.city), region: s(d.region || d.stateProv || d.region_name), country: s(d.country || d.country_name || d.countryName),
        org: s(d.organization_name || d.connection?.isp || d.org || d.isp).replace(/\b(Limited|Ltd\.?|Pvt\.?|Private|Infocomm|Inc\.?|LLC|Corporation)\b/gi, '').replace(/\s+/g, ' ').trim() };
      const tz = String(d.timezone?.id || d.timezone || '');
      g.tz = /^[A-Za-z_]+\/[A-Za-z0-9_\/+-]+$/.test(tz) ? tz : '';
      g.label = label(g);
      if (!g.label) continue;
      db.prepare('INSERT INTO geo_cache (ip, data, at) VALUES (?,?,?) ON CONFLICT(ip) DO UPDATE SET data = excluded.data, at = excluded.at').run(ip, JSON.stringify(g), Date.now());
      db.prepare('DELETE FROM geo_cache WHERE at < ?').run(Date.now() - 30 * 86400e3);
      return g;
    } catch {}
  }
  return none;
}

module.exports = { lookup, isPublic };
