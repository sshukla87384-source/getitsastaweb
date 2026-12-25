#!/usr/bin/env node
// Admin password bhool gaye? Server par ye chalao → ek baar chalne wala link milta hai (15 minute tak).
// Link kholo aur naya password khud likho. Purana password kahin dikhaya nahi jaata.
//   node scripts/admin-reset-link.js <db ka path> [site URL] [admin path, jaise shyam] [username]
// Store aur Pay dono ke database par chalta hai.
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const [dbFile, site = 'https://getitsasta.com', adminPath = 'admin', userArg = ''] = process.argv.slice(2);
if (!dbFile) { console.error('Use: node scripts/admin-reset-link.js /var/lib/gis/store/store.db [https://site] [admin-path] [username]'); process.exit(1); }
const db = new DatabaseSync(dbFile);
db.exec('PRAGMA busy_timeout = 5000');
// username na do to pehla (aam taur par akela) admin
const user = userArg || db.prepare('SELECT username FROM admins ORDER BY id LIMIT 1').get()?.username;
if (!user || !db.prepare('SELECT 1 FROM admins WHERE username = ?').get(user)) { console.error(`Admin "${userArg}" nahi mila.`); process.exit(1); }
const token = crypto.randomBytes(32).toString('base64url');
const value = JSON.stringify({ hash: crypto.createHash('sha256').update(token).digest('hex'), exp: Date.now() + 15 * 60e3, user });
db.prepare("INSERT INTO settings (key, value) VALUES ('admin_reset', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(value);
db.close();
// token "#" ke baad hai → server ke access log mein nahi jaata
console.log(`${site.replace(/\/+$/, '')}/${adminPath.replace(/^\/+|\/+$/g, '')}/reset#${token}`);
console.log('15 minute tak, ek hi baar chalega.');
