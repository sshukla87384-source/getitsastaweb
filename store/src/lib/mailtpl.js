// Email ka design: site jaisa 3D look (3D art, uthe hue card aur button), har mail client mein chalne wala HTML.
// layout({...}) → { html, text }. Purane callers (title, intro, rows, button, footer, unsubUrl) waise hi chalte hain.
// Dhyan: chhupa hua text (display:none, font-size 0/1px, background jaisa rang) kabhi mat daalo — spam filter isi par number kaat-te hain.
// Logo aur 3D art <img> nahi, cell ka background hain: Gmail jab photo rokta hai (Spam, ya naya sender) to <img> ki jagah tooti hui
// tasveer ka dabba dikhta hai, background bas nahi dikhta — mail phir bhi saaf dikhta hai.
// o.lean = true (OTP / login ki khabar): footer mein WhatsApp link aur offers wali line nahi — code wale mail mein sirf kaam ki baat.
const config = require('../config');
const { esc } = require('./util');

const C = {
  bg: '#F1EEFB', card: '#FFFFFF', edge: '#D9D1F8', ink: '#1B1240', soft: '#4A4170', mute: '#8B84AD', line: '#ECE8F8',
  hero: '#1B1240', hero2: '#2E1E73', accent: '#FFD23F', accentInk: '#2B1D00', accentEdge: '#C99A00', violet: '#6C4CFF',
  tile: '#F5F2FF', tileEdge: '#C9BDF9', ok: '#0E9F6E',
};
const FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,'Courier New',monospace";
const ARTS = ['shield', 'bag', 'phone', 'gift', 'bolt', 'chat', 'saving', 'coins', 'gem', 'docs'];
const base = () => config.PUBLIC_URL || '';

// text → paragraphs; khaali line = naya paragraph; link apne aap ban jaate hain
const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)]/g, u => `<a href="${u}" style="color:${C.violet};text-decoration:underline">${u}</a>`);
const paras = (v, style) => (Array.isArray(v) ? v : String(v ?? '').split(/\n\s*\n/)).map(p => String(p).trim()).filter(Boolean)
  .map(p => `<p style="margin:0 0 14px;${style}">${linkify(p).replace(/\n/g, '<br>')}</p>`).join('');

const button = (b, primary = true) => !b?.url ? '' : primary
  ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px"><tr><td align="center" bgcolor="${C.accent}" style="background:${C.accent};border-radius:14px;border-bottom:4px solid ${C.accentEdge}">
<a href="${esc(b.url)}" style="display:inline-block;padding:14px 28px;font:800 16px/1 ${FONT};color:${C.accentInk};text-decoration:none;border-radius:14px">${esc(b.label)} &rarr;</a></td></tr></table>`
  : `<p style="margin:14px 0 0;font:600 14px/1.5 ${FONT}"><a href="${esc(b.url)}" style="color:${C.violet};text-decoration:underline">${esc(b.label)}</a></p>`;

const rowsTable = rows => !rows?.length ? '' : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 16px">${rows.map(([a, b], i) =>
  `<tr><td style="padding:10px 0;${i ? `border-top:1px solid ${C.line};` : ''}color:${C.mute};font:14px/1.45 ${FONT};vertical-align:top">${esc(a)}</td><td align="right" style="padding:10px 0 10px 14px;${i ? `border-top:1px solid ${C.line};` : ''}color:${C.ink};font:600 14px/1.45 ${FONT};vertical-align:top;word-break:break-word">${esc(b)}</td></tr>`).join('')}</table>`;

const TONES = { info: ['#F5F2FF', '#C9BDF9', C.ink], warn: ['#FFF7DB', '#EBC65A', '#5A4300'], danger: ['#FDEEEE', '#F0B4B4', '#8C1D1D'], ok: ['#E9FBF3', '#9FE3C5', '#0B5E41'] };

function block(b) {
  if (!b) return '';
  if (b.type === 'p') return paras(b.text, `color:${C.soft};font:16px/1.6 ${FONT}`);
  if (b.type === 'rows') return (b.title ? `<p style="margin:6px 0 2px;color:${C.ink};font:800 13px/1.4 ${FONT};letter-spacing:.06em;text-transform:uppercase">${esc(b.title)}</p>` : '') + rowsTable(b.rows);
  if (b.type === 'note') {
    const [bg, edge, ink] = TONES[b.tone] || TONES.info;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 16px"><tr><td bgcolor="${bg}" style="background:${bg};border:1px solid ${edge};border-bottom-width:3px;border-radius:14px;padding:14px 16px;color:${ink};font:14px/1.55 ${FONT}">
${b.title ? `<strong style="display:block;margin:0 0 4px;font:800 15px/1.4 ${FONT}">${esc(b.title)}</strong>` : ''}${linkify(b.text || '').replace(/\n/g, '<br>')}${b.button?.url ? `<br><a href="${esc(b.button.url)}" style="display:inline-block;margin-top:10px;color:${ink};font-weight:800;text-decoration:underline">${esc(b.button.label)} &rarr;</a>` : ''}</td></tr></table>`;
  }
  if (b.type === 'coupon') return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 16px"><tr><td align="center" bgcolor="${C.hero}" style="background:${C.hero};border-radius:16px;border-bottom:5px solid #0E0827;padding:18px 16px">
<span style="display:block;color:#C8BEF5;font:600 12px/1.4 ${FONT};letter-spacing:.14em;text-transform:uppercase">${esc(b.label || 'Your code')}</span>
<span style="display:inline-block;margin:8px 0 2px;padding:8px 18px;border:2px dashed ${C.accent};border-radius:12px;color:${C.accent};font:800 24px/1.2 ${MONO};letter-spacing:.08em">${esc(b.code)}</span>
${b.text ? `<span style="display:block;margin-top:8px;color:#E7E1FF;font:14px/1.5 ${FONT}">${esc(b.text)}</span>` : ''}</td></tr></table>`;
  if (b.type === 'pre') return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 16px"><tr><td bgcolor="${C.tile}" style="background:${C.tile};border:1px solid ${C.tileEdge};border-bottom-width:4px;border-radius:14px;padding:14px 16px">
${b.title ? `<strong style="display:block;margin:0 0 8px;color:${C.ink};font:800 14px/1.4 ${FONT}">${esc(b.title)}</strong>` : ''}<div style="color:${C.ink};font:14px/1.6 ${MONO};white-space:pre-wrap;word-break:break-word">${esc(b.text).replace(/\n/g, '<br>')}</div></td></tr></table>`;
  if (b.type === 'items') return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 16px">${b.items.map((it, i) =>
    `<tr><td style="padding:12px 0;${i ? `border-top:1px solid ${C.line};` : ''}vertical-align:top"><strong style="display:block;color:${C.ink};font:700 15px/1.4 ${FONT}">${esc(it.name)}</strong>${it.meta ? `<span style="color:${C.mute};font:13px/1.5 ${FONT}">${esc(it.meta)}</span>` : ''}</td>
<td align="right" style="padding:12px 0 12px 14px;${i ? `border-top:1px solid ${C.line};` : ''}color:${C.ink};font:700 15px/1.4 ${FONT};white-space:nowrap;vertical-align:top">${esc(it.price)}</td></tr>`).join('')}
${(b.extra || []).map(([a, v]) => `<tr><td style="padding:8px 0;border-top:1px solid ${C.line};color:${C.mute};font:14px/1.4 ${FONT}">${esc(a)}</td><td align="right" style="padding:8px 0 8px 14px;border-top:1px solid ${C.line};color:${C.soft};font:600 14px/1.4 ${FONT};white-space:nowrap">${esc(v)}</td></tr>`).join('')}
${b.total ? `<tr><td style="padding:12px 0 0;border-top:2px solid ${C.ink};color:${C.ink};font:800 16px/1.4 ${FONT}">${esc(b.total[0])}</td><td align="right" style="padding:12px 0 0 14px;border-top:2px solid ${C.ink};color:${C.ink};font:800 18px/1.4 ${FONT};white-space:nowrap">${esc(b.total[1])}</td></tr>` : ''}</table>`;
  if (b.type === 'image' && /^https:\/\//.test(b.src || '')) {
    const img = `<img src="${esc(b.src)}" alt="${esc(b.alt || '')}" width="504" style="display:block;width:100%;max-width:504px;height:auto;border:0;border-radius:14px">`;
    return `<p style="margin:4px 0 16px">${b.href ? `<a href="${esc(b.href)}">${img}</a>` : img}</p>`;
  }
  return '';
}
function blockText(b) {
  if (!b) return '';
  if (b.type === 'p') return String(b.text);
  if (b.type === 'rows') return (b.title ? b.title + '\n' : '') + b.rows.map(([a, v]) => `${a}: ${v}`).join('\n');
  if (b.type === 'note') return (b.title ? b.title + '\n' : '') + (b.text || '') + (b.button?.url ? `\n${b.button.label}: ${b.button.url}` : '');
  if (b.type === 'coupon') return `${b.label || 'Code'}: ${b.code}${b.text ? '\n' + b.text : ''}`;
  if (b.type === 'pre') return (b.title ? b.title + '\n' : '') + b.text;
  if (b.type === 'items') return [...b.items.map(it => `${it.name}${it.meta ? ' (' + it.meta + ')' : ''}: ${it.price}`), ...(b.extra || []).map(([a, v]) => `${a}: ${v}`), b.total ? `${b.total[0]}: ${b.total[1]}` : ''].filter(Boolean).join('\n');
  return '';
}

// tay size ka cell jiska background ek tasveer hai. cls = phone par chhota karne wali class.
const pic = (url, w, h, { cls = '', bg = '', radius = 0 } = {}) =>
  `<td${cls ? ` class="${cls}"` : ''} width="${w}" height="${h}"${bg ? ` bgcolor="${bg}"` : ''} background="${esc(url)}" style="width:${w}px;height:${h}px;${bg ? `background-color:${bg};` : ''}background-image:url('${esc(url)}');background-size:${w}px ${h}px;background-position:center;background-repeat:no-repeat;${radius ? `border-radius:${radius}px;` : ''}font:16px/${h}px ${FONT}">&nbsp;</td>`;

// 6 digit ka code: uthi hui tiles
const codeTiles = code => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:6px auto 10px"><tr>${String(code).split('').map(d =>
  `<td class="digit" align="center" width="44" bgcolor="${C.tile}" style="width:44px;height:56px;background:${C.tile};border:1px solid ${C.tileEdge};border-bottom:5px solid ${C.tileEdge};border-radius:12px;color:${C.ink};font:800 28px/56px ${MONO}">${esc(d)}</td><td width="6" style="width:6px"></td>`).join('')}</tr></table>`;

function layout(o) {
  const s = o.settings || {};
  const store = o.storeName || s.store_name || 'Get It Sasta';
  const site = base();
  const art = ARTS.includes(o.art) ? o.art : 'coins';
  const hi = o.lang === 'hi' || o.lang === 'hinglish';
  const blocks = [...(o.blocks || [])];
  const host = site.replace(/^https?:\/\//, '') || 'getitsasta.com';
  const foot = [];
  if (o.footer) foot.push(esc(o.footer));
  const official = hi ? 'Sirf official offers — company ke coupons, promos aur special prices.' : 'Only official offers — company coupons, promos and special prices.';

  const html = `<!doctype html>
<html lang="${hi ? 'hi' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(o.title)}</title>
<style>
body{margin:0;padding:0}img{border:0}
@media only screen and (max-width:600px){.px{padding-left:20px!important;padding-right:20px!important}.hero-art{width:104px!important}.art{width:104px!important;height:78px!important;line-height:78px!important;background-size:104px 78px!important}.h1{font-size:22px!important}.digit{width:38px!important;font-size:24px!important}.out{padding:18px 10px!important}}
</style></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td class="out" align="center" style="padding:28px 14px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">
<tr><td style="padding:0 4px 16px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:10px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${pic(`${site}/icon-192.png`, 38, 38, { bg: C.hero2, radius: 10 })}</tr></table></td>
    <td><a href="${esc(site || '#')}" style="text-decoration:none;color:${C.ink};font:800 19px/1 ${FONT}">get it <span style="background:${C.accent};color:${C.accentInk};padding:3px 8px;border-radius:7px">sasta</span></a></td>
  </tr></table>
</td></tr>
<tr><td bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.edge};border-bottom:6px solid ${C.edge};border-radius:22px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr><td class="px" bgcolor="${C.hero}" style="background:${C.hero};background-image:linear-gradient(135deg,${C.hero2} 0%,${C.hero} 62%);border-radius:21px 21px 0 0;padding:18px 24px 18px 28px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td valign="middle">
        ${o.badge ? `<span style="display:inline-block;background:${C.accent};color:${C.accentInk};font:800 11px/1 ${FONT};letter-spacing:.12em;text-transform:uppercase;padding:6px 10px;border-radius:99px">${esc(o.badge)}</span>` : ''}
        <h1 class="h1" style="margin:${o.badge ? '12px' : '0'} 0 0;color:#FFFFFF;font:800 25px/1.22 ${FONT}">${esc(o.title)}</h1>
      </td>
      <td class="hero-art" width="156" align="right" valign="middle" style="width:156px;padding-left:10px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right"><tr>${pic(`${site}/assets/mail/${art}.png`, 156, 117, { cls: 'art' })}</tr></table></td>
    </tr></table>
  </td></tr>
  <tr><td class="px" style="padding:26px 28px 24px">
    ${paras(o.intro, `color:${C.soft};font:16px/1.6 ${FONT}`)}
    ${o.code ? codeTiles(o.code) + `<p style="margin:0 0 16px;text-align:center;color:${C.mute};font:14px/1.5 ${FONT}">${esc(o.codeLabel || 'Code')}: <strong style="color:${C.ink};font:800 16px/1.5 ${MONO};letter-spacing:.12em">${esc(o.code)}</strong></p>` : ''}
    ${rowsTable(o.rows)}
    ${blocks.map(block).join('\n')}
    ${button(o.button)}
    ${button(o.button2, false)}
    ${o.sign ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0"><tr><td style="border-left:4px solid ${C.accent};padding:2px 0 2px 14px"><strong style="display:block;color:${C.ink};font:800 16px/1.4 ${FONT}">${esc(o.sign.name)}</strong><span style="color:${C.mute};font:14px/1.4 ${FONT}">${esc(o.sign.role || '')}</span></td></tr></table>` : ''}
    ${foot.length ? `<p style="margin:20px 0 0;padding-top:16px;border-top:1px solid ${C.line};color:${C.mute};font:13px/1.6 ${FONT}">${foot.join('<br>')}</p>` : ''}
  </td></tr>
  </table>
</td></tr>
<tr><td align="center" style="padding:20px 14px 6px;color:${C.mute};font:12px/1.7 ${FONT}">
  <strong style="color:${C.soft}">${esc(store)}</strong> &bull; <a href="${esc(site || '#')}" style="color:${C.mute};text-decoration:underline">${esc(host)}</a>
  ${o.lean ? '' : `<br>${esc(official)}`}
  ${s.whatsapp && !o.lean ? `<br>WhatsApp <a href="https://wa.me/${esc(s.whatsapp)}" style="color:${C.mute};text-decoration:underline">+${esc(s.whatsapp)}</a>` : ''}
  ${o.why ? `<br>${esc(o.why)}` : ''}
  ${o.unsubUrl ? `<br><a href="${esc(o.unsubUrl)}" style="color:${C.mute};text-decoration:underline">${hi ? 'Offers wale mail band karo' : 'Unsubscribe from offers'}</a>` : ''}
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    o.title, '',
    Array.isArray(o.intro) ? o.intro.join('\n\n') : String(o.intro || ''), '',
    o.code ? `${o.codeLabel || 'Code'}: ${o.code}\n` : '',
    ...(o.rows || []).map(([a, b]) => `${a}: ${b}`), o.rows?.length ? '' : null,
    ...blocks.map(b => blockText(b) + '\n'),
    o.button?.url ? `${o.button.label}: ${o.button.url}` : '',
    o.button2?.url ? `${o.button2.label}: ${o.button2.url}` : '',
    o.sign ? `\n— ${o.sign.name}${o.sign.role ? ', ' + o.sign.role : ''}` : '',
    o.footer ? '\n' + o.footer : '',
    `\n--\n${store} • ${host}${o.lean ? '' : '\n' + official}`,
    s.whatsapp && !o.lean ? `WhatsApp +${s.whatsapp}` : '',
    o.why || '',
    o.unsubUrl ? `Unsubscribe: ${o.unsubUrl}` : '',
  ].filter(x => x !== null && x !== undefined && !(x === '' && false)).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { html, text };
}

module.exports = { layout, ARTS };
