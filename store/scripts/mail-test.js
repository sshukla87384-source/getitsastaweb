// Server par mail ka haal dekhna aur (chaho to) ek test mail seedha bhejna. Queue / log mein kuch nahi likhta.
//   cd /opt/gis/store && sudo -u gis DATA_DIR=/var/lib/gis/store PUBLIC_URL=https://getitsasta.com NODE_ENV=production \
//     /opt/gis/node/bin/node --disable-warning=ExperimentalWarning scripts/mail-test.js [kisko@example.com] [security|orders|support|admin|offers|ceo]
const to = process.argv[2] || '', role = process.argv[3] || 'support';
(async () => {
  const direct = require('../src/lib/direct'), mailer = require('../src/lib/mailer'), mime = require('../src/lib/mime');
  const v = await direct.check(true);
  console.log(`Domain: ${v.domain} | server IP: ${v.ip || '?'} | HELO: ${v.helo} | reverse DNS: ${v.ptr.found || '-'} ${v.ptr.ok ? 'OK' : 'NOT OK'}`);
  for (const r of v.records) console.log(`  ${r.label.padEnd(6)} ${r.ok ? 'OK ' : 'NO '} ${r.ok ? '' : '(chahiye: ' + r.type + ' ' + r.name + ')'} ${r.found ? '| DNS mein: ' + r.found : ''}`);
  console.log(`Mail bhejna: ${v.ready ? 'TAYYAR' : 'abhi nahi'} (mode ${v.mode}, key ${v.has_key ? 'hai' : 'NAHI'})`);
  if (!to) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { console.log('Email sahi nahi: ' + to); process.exit(1); }
  const id = mailer.identity(role);
  const { html, text } = mailer.layout({ art: 'bolt', badge: 'Test', title: 'Test email pahunch gaya', lang: 'hinglish',
    intro: ['Ye Get It Sasta ke server se bheja gaya test mail hai.', 'Agar ye Inbox mein aaya hai to SPF, DKIM aur DMARC sab theek kaam kar rahe hain.'],
    rows: [['Kis address se', id.addr], ['Bheja gaya', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST']] });
  const built = mime.build({ from: { name: id.name, addr: id.addr }, to, subject: 'Test email - Get It Sasta', text, html });
  try { const r = await direct.deliver({ from: id.addr, to, raw: built.raw }); console.log(`BHEJ DIYA → ${to} via ${r.host}${r.tls ? ' (TLS)' : ''}\n  server ka jawab: ${r.response}`); }
  catch (e) { console.log(`NAHI GAYA (${e.temp === false ? 'pakka mana' : 'thodi der ki dikkat'}): ${e.message}`); process.exitCode = 1; }
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => setTimeout(() => process.exit(), 200));
