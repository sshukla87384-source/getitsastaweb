// Support email tabhi dikhao jab uske domain par mail pahunch sakta ho (MX record ho).
// Warna customer ka mail bounce hota hai — tab site sirf WhatsApp dikhati hai. Mailbox banate hi email apne aap wapas aa jaata hai.
const dns = require('dns').promises;
const { getSettings } = require('../db');

let state = { domain: '', ok: true };
const domainOf = e => (String(e || '').split('@')[1] || '').trim().toLowerCase();

async function refresh() {
  const domain = domainOf(getSettings().support_email);
  if (!domain) return;
  try {
    const mx = await dns.resolveMx(domain);
    state = { domain, ok: mx.some(r => r.exchange && r.exchange !== '.') };
  } catch (e) {
    // "record hi nahi" pakka jawab hai; DNS ki temporary dikkat par purani haalat rehne do
    if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') state = { domain, ok: false };
  }
}

function supportEmail() {
  const email = getSettings().support_email || '';
  if (!email) return '';
  if (domainOf(email) !== state.domain) { state = { domain: domainOf(email), ok: true }; refresh(); }
  return state.ok ? email : '';
}

function start() {
  refresh();
  setInterval(refresh, 30 * 60e3).unref();
}

module.exports = { supportEmail, refresh, start };
