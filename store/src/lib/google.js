// "Continue with Google": browser mein Google ek signed ID token (JWT) deta hai; yahan use Google ki public
// keys se jaanchte hain. Koi client secret nahi lagta — sirf Client ID (Admin → Settings).
const crypto = require('node:crypto');

const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
let keys = new Map(), expires = 0, lastFetch = 0, fetching = null;

async function loadKeys() {
  lastFetch = Date.now();
  const r = await fetch(CERTS, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Google certs HTTP ' + r.status);
  const maxAge = Number((r.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  const { keys: list = [] } = await r.json();
  keys = new Map(list.filter(k => k.kty === 'RSA' && k.kid).map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })]));
  expires = Date.now() + maxAge * 1000;
}

async function keyFor(kid) {
  const stale = Date.now() > expires || (!keys.has(kid) && Date.now() - lastFetch > 60e3);
  if (stale) await (fetching ||= loadKeys().finally(() => { fetching = null; }));
  return keys.get(kid);
}

const json = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

// Sahi token → payload, warna null. Google tak pahunch na ho to error throw hota hai.
async function verifyIdToken(token, clientId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || !clientId) return null;
  let head, body;
  try { head = json(parts[0]); body = json(parts[1]); } catch { return null; }
  if (head?.alg !== 'RS256' || !head.kid || !body) return null;
  const key = await keyFor(head.kid);
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))) return null;
  const now = Date.now() / 1000;
  if (body.aud !== clientId) return null;
  if (body.iss !== 'https://accounts.google.com' && body.iss !== 'accounts.google.com') return null;
  if (!(body.exp > now - 60) || (body.iat && body.iat > now + 300)) return null;
  if (!body.sub || !body.email || !(body.email_verified === true || body.email_verified === 'true')) return null;
  return body;
}

module.exports = { verifyIdToken };
