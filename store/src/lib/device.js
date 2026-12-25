// Request se device ka naam: browser ke "client hints" (Chrome/Android phone ka model batata hai) + User-Agent.
const BRANDS = [
  [/^(SM-|GT-|SAMSUNG)/i, 'Samsung'], [/^Pixel/i, 'Google'], [/^(Redmi|POCO|Mi |M2\d{3}|2[1-5]\d{5,}|MI )/i, 'Xiaomi'], [/^CPH\d/i, 'OPPO'], [/^RMX\d/i, 'realme'],
  [/^(vivo|V[12]\d{3})/i, 'vivo'], [/^I[12]\d{3}/i, 'iQOO'], [/^(moto|XT\d)/i, 'Motorola'], [/^(ONEPLUS|NE2|LE2|IN2|KB2|CPH2[4-6])/i, 'OnePlus'],
  [/^Infinix/i, 'Infinix'], [/^TECNO/i, 'TECNO'], [/^itel/i, 'itel'], [/^Nokia/i, 'Nokia'], [/^(LAVA|Lava)/, 'Lava'], [/^A0\d{2}/, 'Nothing'], [/^(HUAWEI|HONOR)/i, 'Huawei'],
];
const unq = v => String(v || '').trim().replace(/^"|"$/g, '').slice(0, 60);
const clean = v => String(v || '').replace(/[^\w .()+\-/]/g, '').trim().slice(0, 60);

function describe(req) {
  const h = req?.headers || {};
  const ua = String(h['user-agent'] || '').slice(0, 400);
  let model = clean(unq(h['sec-ch-ua-model']));
  const chPlatform = clean(unq(h['sec-ch-ua-platform'])), chVer = clean(unq(h['sec-ch-ua-platform-version']));
  let os = '', device = '', browser = '', kind = 'desktop', m;

  if (/Android/i.test(ua) || chPlatform === 'Android') {
    kind = /Mobile/i.test(ua) || h['sec-ch-ua-mobile'] === '?1' ? 'phone' : 'tablet';
    const v = chVer.split('.')[0] || (ua.match(/Android (\d+)/) || [])[1] || '';
    const reduced = !chVer && /Android 10; K\)/.test(ua);   // naya Chrome asli version chhupata hai (hamesha "Android 10; K")
    os = 'Android' + (v && !reduced ? ' ' + v : '');
    if (!model) { m = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\)|;)/); if (m && m[1].trim() !== 'K' && !/^[a-z]{2}-[a-z]{2}$/i.test(m[1].trim())) model = clean(m[1]); }
    if (model) { const b = BRANDS.find(([re]) => re.test(model)); device = b && !model.toLowerCase().startsWith(b[1].toLowerCase()) ? `${b[1]} ${model}` : model; }
    else device = kind === 'tablet' ? 'Android tablet' : 'Android phone';
  } else if ((m = ua.match(/\b(iPhone|iPad|iPod)\b/))) {
    kind = m[1] === 'iPad' ? 'tablet' : 'phone'; device = m[1];
    const v = (ua.match(/OS (\d+[_\d]*) like Mac/) || [])[1]; os = (m[1] === 'iPad' ? 'iPadOS' : 'iOS') + (v ? ' ' + v.replace(/_/g, '.').replace(/^(\d+\.\d+).*/, '$1') : '');
  } else if (/Windows/i.test(ua) || chPlatform === 'Windows') {
    device = 'Windows PC'; const major = Number(chVer.split('.')[0]);
    os = chVer ? (major >= 13 ? 'Windows 11' : 'Windows 10') : /Windows NT 10/.test(ua) ? 'Windows 10/11' : 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua) || chPlatform === 'macOS') {
    device = 'Mac'; os = 'macOS' + (chVer ? ' ' + chVer.split('.')[0] : '');
  } else if (/CrOS/.test(ua)) { device = 'Chromebook'; os = 'ChromeOS'; }
  else if (/Linux/i.test(ua) || chPlatform === 'Linux') { device = 'Linux PC'; os = 'Linux'; }
  else { device = ua ? 'Unknown device' : 'Unknown device'; kind = 'unknown'; }

  const B = [[/EdgA?\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'], [/CriOS\/(\d+)/, 'Chrome'],
    [/Chrome\/(\d+)/, 'Chrome'], [/Version\/(\d+)[\d.]* .*Safari/, 'Safari'], [/Safari\/(\d+)/, 'Safari']];
  for (const [re, name] of B) { const x = ua.match(re); if (x) { browser = `${name}${name === 'Safari' && re.source.startsWith('Safari') ? '' : ' ' + x[1]}`; break; } }
  if (!browser) browser = /bot|crawl|spider|curl|wget|python|node/i.test(ua) ? 'Script / bot' : 'Browser';
  return { device, os, browser, kind, label: [device, os, browser].filter(Boolean).join(' • ').slice(0, 120) };
}

// Browser se phone ka model maango (agli request se headers mein aata hai)
const ACCEPT_CH = 'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version';

module.exports = { describe, ACCEPT_CH };
