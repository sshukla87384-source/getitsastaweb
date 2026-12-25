// Account ke mail: OTP, login ki khabar (device + jagah; IP aur network ka naam mail mein nahi dikhate), welcome, password badla.
const config = require('../config');
const { db } = require('../db');
const mailer = require('./mailer');
const { describe } = require('./device');
const geo = require('./geo');

const sget = k => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? '';
const base = () => config.PUBLIC_URL || '';
const hing = lang => lang === 'hinglish' || lang === 'hi';
const langOf = req => String(req?.headers?.['x-lang'] || '').toLowerCase();
const first = name => String(name || '').trim().split(/\s+/)[0] || '';
const ipOf = req => String(req?.ip || '').replace(/^::ffff:/, '');

// ---------- OTP ----------
const OTP_TEXT = {
  en: {
    signup: ['Verify your email', 'Use this code to finish creating your {store} account.'],
    login: ['Your login code', 'Use this code to log in to {store}.'],
    verify: ['Verify your email', 'Use this code to verify your email address on {store}.'],
    reset: ['Reset your password', 'Use this code to set a new password for your {store} account.'],
    valid: 'It is valid for 10 minutes.', subject: '{code} is your {store} code', badge: 'Account',
    noteT: 'Never share this code', note: '{store} will never ask you for an OTP on a call, WhatsApp or email.',
    from: 'Requested from', foot: 'If you did not request this, you can safely ignore this email.', why: 'You got this mail because this address was entered on {host}.',
  },
  hi: {
    signup: ['Apna email verify karo', 'Is code se apna {store} account banana poora karo.'],
    login: ['Aapka login code', 'Is code se {store} mein login karo.'],
    verify: ['Apna email verify karo', 'Is code se {store} par apna email verify karo.'],
    reset: ['Password reset karo', 'Is code se apne {store} account ka naya password banao.'],
    valid: 'Ye 10 minute tak chalega.', subject: '{code} — aapka {store} code', badge: 'Account',
    noteT: 'Ye code kisi ko mat batana', note: '{store} kabhi call, WhatsApp ya email par OTP nahi maangta.',
    from: 'Kahan se maanga gaya', foot: 'Aapne ye nahi maanga? To is mail ko ignore kar do.', why: 'Ye mail isliye aaya kyunki ye address {host} par daala gaya.',
  },
};
// OTP mail ka poora content. sendOtp aur scripts/mail-test.js dono yahi use karte hain, taaki test wahi mail ho jo customer ko jaata hai.
function otpMail({ code, purpose, lang, device }) {
  const T = OTP_TEXT[hing(lang) ? 'hi' : 'en'], store = sget('store_name') || 'Get It Sasta';
  const host = base().replace(/^https?:\/\//, '') || 'getitsasta.com';
  const f = t => t.replace('{store}', store).replace('{code}', code).replace('{host}', host);
  const [title, line] = T[purpose] || T.login;
  const { html, text } = mailer.layout({
    art: 'shield', badge: T.badge, title, intro: `${f(line)} ${T.valid}`, code, codeLabel: 'Code',
    rows: device ? [[T.from, device]] : [],
    blocks: [{ type: 'note', tone: 'warn', title: T.noteT, text: f(T.note) }],
    footer: T.foot, why: f(T.why), lang, lean: true,
  });
  return { subject: f(T.subject), html, text };
}
// purpose: signup | login | verify | reset. true/false ya MailError (badAddress) — mailer.sendMail jaisa
async function sendOtp({ email, code, purpose, req }) {
  const d = req ? describe(req) : null;
  const m = otpMail({ code, purpose, lang: langOf(req), device: d && d.kind !== 'unknown' ? d.label : '' });
  return mailer.sendMail({ to: email, subject: m.subject, html: m.html, text: m.text, kind: 'otp' });
}

// ---------- Login ke baad: session mein device / jagah, aur mail ----------
const HOW = {
  en: { password: 'Password', otp: 'Email OTP', google: 'Google', signup: 'New account', reset: 'Password reset' },
  hi: { password: 'Password', otp: 'Email OTP', google: 'Google', signup: 'Naya account', reset: 'Password reset' },
};
const when = (tz, at = new Date()) => {
  const o = { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' };
  try { return at.toLocaleString('en-IN', { ...o, timeZone: tz || 'Asia/Kolkata' }); } catch { return at.toLocaleString('en-IN', { ...o, timeZone: 'Asia/Kolkata' }); }
};

async function afterLogin({ customerId, token, req, how = 'password', created = false }) {
  const lang = langOf(req), hi = hing(lang), d = describe(req), ip = ipOf(req), at = new Date();
  db.prepare('UPDATE customer_sessions SET ip = ?, device = ?, how = ? WHERE token = ?').run(ip, d.label, how, token);
  const g = await geo.lookup(ip);
  if (g.label) db.prepare('UPDATE customer_sessions SET place = ? WHERE token = ?').run(g.label, token);
  const c = db.prepare('SELECT id, name, email, email_verified FROM customers WHERE id = ?').get(customerId);
  if (!c) return;
  const known = !!db.prepare('SELECT 1 FROM login_log WHERE customer_id = ? AND device = ? AND place = ? AND at > ? LIMIT 1').get(c.id, d.label, g.label, Date.now() - 90 * 86400e3);
  db.prepare('INSERT INTO login_log (customer_id, at, ip, device, place, how) VALUES (?,?,?,?,?,?)').run(c.id, at.getTime(), ip, d.label, g.label, how);
  db.prepare('DELETE FROM login_log WHERE customer_id = ? AND id NOT IN (SELECT id FROM login_log WHERE customer_id = ? ORDER BY id DESC LIMIT 30)').run(c.id, c.id);
  if (created) return welcome(c, lang);
  if (!c.email_verified) return;                                   // bina verify kiye address par kuch mat bhejo
  if (sget('login_alert_mode') === 'new' && known) return;
  const store = sget('store_name') || 'Get It Sasta';
  const rows = [
    [hi ? 'Kab' : 'Time', when(g.tz, at)],
    [hi ? 'Device' : 'Device', [d.device, d.os].filter(Boolean).join(' • ') || '—'],
    [hi ? 'Browser' : 'Browser', d.browser || '—'],
    [hi ? 'Jagah (lagbhag)' : 'Location (approx.)', g.label || (hi ? 'Pata nahi chala' : 'Unknown')],
    [hi ? 'Login ka tareeka' : 'Login method', (HOW[hi ? 'hi' : 'en'][how]) || how],
  ];
  const { html, text } = mailer.layout({
    art: 'shield', badge: 'Login alert', lang, lean: true,
    title: hi ? 'Aapke account mein login hua' : 'New login to your account',
    intro: hi ? `Hi ${first(c.name)}, aapke ${store} account mein abhi login hua. Ye aap hi the to kuch karne ki zaroorat nahi.` : `Hi ${first(c.name)}, your ${store} account was just logged in. If this was you, there is nothing you need to do.`,
    blocks: [
      { type: 'rows', title: hi ? 'Login ki jaankari' : 'Login details', rows },
      { type: 'note', tone: 'danger', title: hi ? 'Ye aap nahi the?' : 'Was this not you?', text: hi ? 'Abhi password badlo aur baaki sab devices se logout karo.' : 'Change your password now and log out of all other devices.', button: { label: hi ? 'Account safe karo' : 'Secure my account', url: `${base()}/account#profile` } },
    ],
    footer: hi ? 'Jagah andaaze se nikaali jaati hai, bilkul sahi na ho aisa ho sakta hai.' : 'The location is an estimate and may not be exact.',
    why: hi ? 'Ye mail aapke account mein login hone par aata hai.' : 'You get this mail when your account is logged in.',
  });
  mailer.queueMail({ to: c.email, toName: c.name, subject: hi ? `${store}: aapke account mein login hua` : `New login to your ${store} account`, html, text, kind: 'login_alert' });
}
// background mein chalao; login kabhi iski wajah se na ruke
const watch = a => { afterLogin(a).catch(e => console.error('[login mail]', e.message)); };

// ---------- Welcome (CEO ki taraf se) ----------
function welcome(c, lang) {
  const hi = hing(lang), store = sget('store_name') || 'Get It Sasta', ceo = sget('ceo_name') || 'Satyam';
  let unsubUrl = '';
  try { unsubUrl = require('./newsletter').unsubUrlFor(c.email); } catch {}
  const { html, text } = mailer.layout({
    art: 'gem', badge: 'Welcome', lang, unsubUrl,
    title: hi ? `${store} mein swagat hai, ${first(c.name)}` : `Welcome to ${store}, ${first(c.name)}`,
    intro: hi
      ? [`Account banane ke liye shukriya. ${store} ek hi soch se shuru hua: premium tools ka daam premium nahi hona chahiye.`, 'Hum sirf company ke official offers bechte hain, aur har order usi din deliver hota hai. Kabhi koi dikkat aaye to is mail ka jawab de dena, wo seedha mere paas aata hai.']
      : [`Thank you for creating your account. I started ${store} with one idea: premium tools should not cost a premium.`, 'Everything we sell comes from official company offers, and every order is delivered the same day. If anything ever goes wrong, just reply to this mail. It comes straight to me.'],
    sign: { name: ceo, role: `CEO, ${store}` },
    button: { label: hi ? 'Shopping shuru karo' : 'Start shopping', url: `${base()}/#shop` },
    button2: { label: hi ? 'Mera account' : 'My account', url: `${base()}/account` },
  });
  mailer.queueMail({ to: c.email, toName: c.name, subject: hi ? `${store} mein swagat hai, ${first(c.name)}` : `Welcome to ${store}, ${first(c.name)}`, html, text, kind: 'account' });
}

// ---------- Password badla ----------
function passwordChanged(c, req) {
  if (!c?.email_verified) return;
  const lang = langOf(req), hi = hing(lang), d = describe(req), store = sget('store_name') || 'Get It Sasta';
  const { html, text } = mailer.layout({
    art: 'shield', badge: 'Account alert', lang, lean: true,
    title: hi ? 'Aapka password badal gaya' : 'Your password was changed',
    intro: hi ? `Hi ${first(c.name)}, aapke ${store} account ka password abhi badla gaya.` : `Hi ${first(c.name)}, the password of your ${store} account was just changed.`,
    rows: [[hi ? 'Kab' : 'Time', when()], ['Device', d.label]],
    blocks: [{ type: 'note', tone: 'danger', title: hi ? 'Ye aapne nahi kiya?' : 'Did not do this?', text: hi ? '"Forgot password" se turant naya password banao, ya WhatsApp par hume batao.' : 'Reset your password right away with "Forgot password", or message us on WhatsApp.', button: { label: hi ? 'Password reset karo' : 'Reset password', url: `${base()}/account` } }],
  });
  mailer.queueMail({ to: c.email, toName: c.name, subject: hi ? `${store}: password badal gaya` : `Your ${store} password was changed`, html, text, kind: 'login_alert' });
}

module.exports = { sendOtp, otpMail, watch, afterLogin, welcome, passwordChanged, langOf };
