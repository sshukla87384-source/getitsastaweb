// Server par mail ka haal dekhna aur (chaho to) test mail seedha bhejna. Queue / log mein kuch nahi likhta.
//   cd /opt/gis/store && sudo -u gis DATA_DIR=/var/lib/gis/store PUBLIC_URL=https://getitsasta.com NODE_ENV=production \
//     /opt/gis/node/bin/node --disable-warning=ExperimentalWarning scripts/mail-test.js [kisko@example.com[,doosra@…]] [role] [namuna] [subject]
//   role:    security | orders | support | admin | offers | ceo        (default support)
//   namuna:  test      chhota test mail (default)
//            otp       wahi OTP mail jo customer ko jaata hai
//            otp-bare  wahi design, par bina photo aur bina link ke
//            otp-text  sirf text, bina HTML ke
//   subject: diya ho to wahi subject jaata hai (Inbox / Spam jaanchne wali services apna code subject mein maangti hain)
const list = (process.argv[2] || '').split(',').map(s => s.trim()).filter(Boolean);
const role = process.argv[3] || 'support', kind = process.argv[4] || 'test', subjectArg = process.argv[5] || '';
(async () => {
  const direct = require('../src/lib/direct'), mailer = require('../src/lib/mailer'), mime = require('../src/lib/mime');
  const v = await direct.check(true);
  console.log(`Domain: ${v.domain} | server IP: ${v.ip || '?'} | HELO: ${v.helo} | reverse DNS: ${v.ptr.found || '-'} ${v.ptr.ok ? 'OK' : 'NOT OK'}`);
  for (const r of v.records) console.log(`  ${r.label.padEnd(6)} ${r.ok ? 'OK ' : 'NO '} ${r.ok ? '' : '(chahiye: ' + r.type + ' ' + r.name + ')'} ${r.found ? '| DNS mein: ' + r.found : ''}`);
  console.log(`Mail bhejna: ${v.ready ? 'TAYYAR' : 'abhi nahi'} (mode ${v.mode}, key ${v.has_key ? 'hai' : 'NAHI'})`);
  if (!list.length) return;
  const bad = list.find(a => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a));
  if (bad) { console.log('Email sahi nahi: ' + bad); process.exit(1); }
  const id = mailer.identity(role);
  let m, headers = {};
  if (kind.startsWith('otp')) {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    m = require('../src/lib/acctmail').otpMail({ code, purpose: 'login', lang: '', device: 'Samsung SM-A515F • Android 13 • Chrome 131' });
    headers = { 'Auto-Submitted': 'auto-generated' };
    if (kind === 'otp-text') m.html = null;
    if (kind === 'otp-bare') m.html = m.html.replace(/ background="[^"]*"/g, '').replace(/background-image:url\('[^']*'\);/g, '').replace(/<a\b[^>]*>([\s\S]*?)<\/a>/g, '$1');
  } else {
    m = mailer.layout({ art: 'bolt', badge: 'Test', title: 'Test email pahunch gaya', lang: 'hinglish',
      intro: ['Ye Get It Sasta ke server se bheja gaya test mail hai.', 'Agar ye Inbox mein aaya hai to SPF, DKIM aur DMARC sab theek kaam kar rahe hain.'],
      rows: [['Kis address se', id.addr], ['Bheja gaya', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST']] });
    m.subject = 'Test email - Get It Sasta';
  }
  const envelope = mailer.inboundOn() ? `bounces@${direct.domain()}` : id.addr;      // asli mail jaisa hi
  console.log(`Namuna: ${kind} | From: ${id.name} <${id.addr}> | envelope: ${envelope} | HTML: ${m.html ? m.html.length + ' bytes' : 'nahi (sirf text)'}`);
  for (const to of list) {
    const built = mime.build({ from: { name: id.name, addr: id.addr }, to, subject: subjectArg || m.subject, text: m.text, html: m.html, headers });
    try { const r = await direct.deliver({ from: envelope, to, raw: built.raw }); console.log(`BHEJ DIYA → ${to} via ${r.host}${r.tls ? ' (TLS)' : ''}\n  server ka jawab: ${r.response}`); }
    catch (e) { console.log(`NAHI GAYA → ${to} (${e.temp === false ? 'pakka mana' : 'thodi der ki dikkat'}): ${e.message}`); process.exitCode = 1; }
  }
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => setTimeout(() => process.exit(), 200));
