// SEO: robots.txt, sitemap.xml aur product pages ke liye asli title/description/preview/schema
const zlib = require('node:zlib');
const config = require('../config');
const { db, plain, getSettings } = require('../db');

const base = () => config.PUBLIC_URL || 'https://getitsasta.com';
const INFO_PAGES = ['', 'about', 'contact', 'faq', 'delivery', 'refund', 'terms', 'privacy', 'disclaimer'];
// client wale slug (common.js) jaisa hi
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const productPath = p => `/p/${p.id}-${slug(p.name)}`;
const x = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

function robots() {
  return ['User-agent: *', 'Allow: /api/store', 'Disallow: /api/', 'Disallow: /admin', 'Disallow: /order/', 'Disallow: /account', 'Disallow: /checkout', 'Disallow: /unsubscribe', '', `Sitemap: ${base()}/sitemap.xml`, ''].join('\n');
}

function sitemap() {
  const products = db.prepare('SELECT id, name FROM products WHERE active = 1 ORDER BY sort, id').all().map(plain);
  const urls = [...INFO_PAGES.map(p => `/${p}`), ...products.map(productPath)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${x(base() + u)}</loc></url>`).join('\n')}\n</urlset>\n`;
}

// product.html ke <head> mein us product ki jaankari daalo; product na mile to false (404)
function productHtml(html, id) {
  const p = plain(db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(id));
  if (!p) return null;
  const plans = db.prepare('SELECT price, label FROM plans WHERE product_id = ? ORDER BY price').all(id).map(plain);
  const store = getSettings().store_name || 'Get It Sasta';
  const url = base() + productPath(p);
  const prices = plans.map(q => q.price);
  const from = prices.length ? ` from ₹${Math.min(...prices).toLocaleString('en-IN')}` : '';
  const title = `${p.name}${from} | ${store}`;
  const desc = `${p.description || p.name}. ${plans.map(q => q.label).slice(0, 4).join(', ')}. Official offers, UPI payment, same-day delivery.`.replace(/\.\./g, '.').slice(0, 300);
  const image = /^https:\/\//.test(p.image || '') ? p.image : (p.image || '').startsWith('/') ? base() + p.image : base() + '/assets/art/og.jpg';
  const meta = `<title>${x(title)}</title>
<meta name="description" content="${x(desc)}">
<link rel="canonical" href="${x(url)}">
<meta property="og:title" content="${x(title)}">
<meta property="og:description" content="${x(desc)}">
<meta property="og:type" content="product">
<meta property="og:url" content="${x(url)}">
<meta property="og:image" content="${x(image)}">
<meta name="twitter:card" content="summary_large_image">
${ld({ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description || p.name, category: p.category, image,
  ...(prices.length ? { offers: { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, url } } : {}) })}
${ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
  { '@type': 'ListItem', position: 1, name: 'Home', item: base() + '/' }, { '@type': 'ListItem', position: 2, name: p.name, item: url }] })}`;
  return html.replace(/<title>[\s\S]*?<\/title>/, () => meta);
}

function sendText(req, res, type, body, status = 200) {
  let data = Buffer.from(body);
  const ae = req.headers['accept-encoding'] || '';
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (data.length > 1024 && /\bbr\b/.test(ae)) { data = zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); headers['Content-Encoding'] = 'br'; }
  else if (data.length > 1024 && /\bgzip\b/.test(ae)) { data = zlib.gzipSync(data); headers['Content-Encoding'] = 'gzip'; }
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : data);
  return true;
}

module.exports = { robots, sitemap, productHtml, sendText };
