// Get It Sasta ke apne 3D models. Koi brand logo nahi, sab original shapes.
// hero.js (live 3D) aur studio.js (product artwork render) dono yahin se lete hain.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const C = {
  ink: 0x1b1240, night: 0x261c55, violet: 0x6d42ff, violetL: 0xa68cff, sasta: 0xffd23f, deal: 0xf2385a,
  white: 0xf6f3ff, mint: 0x2fd39a, green: 0x12a36b, sky: 0x5ab8ff, orange: 0xff8a3d, gold: 0xffbe2e, steel: 0xd6d2ee,
};
export const FONT_D = '"Unbounded","Arial Black",sans-serif';
export const FONT_B = '"Hind",system-ui,sans-serif';

// ---------- material + mesh helpers ----------
export const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .34, clearcoat: .6, clearcoatRoughness: .22, ...o });
export const metal = (color = C.steel, roughness = .24) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });

const gold = (roughness = .24) => Object.assign(metal(0xffd257, roughness), { envMapIntensity: 1.6, emissive: new THREE.Color(0x3a2400) });

export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const box = (w, h, d, r, material, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.02, h / 2.02, d / 2.02)), material, x, y, z);
const sphere = (r, material, x, y, z) => mesh(new THREE.SphereGeometry(r, 32, 22), material, x, y, z);
const cyl = (rt, rb, h, material, x, y, z, seg = 40) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z);
const torus = (R, t, material, x, y, z, arc = Math.PI * 2) => mesh(new THREE.TorusGeometry(R, t, 18, 56, arc), material, x, y, z);

export function extrude(shape, depth, bevel, material) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  return mesh(g, material);
}
export function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export const slab = (w, h, r, d, material, bevel = .03) => extrude(roundRect(w, h, r), d, bevel, material);

// ---------- canvas textures ----------
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function rrPath(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function decal(w, h, tex, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
  m.position.set(x, y, z);
  return m;
}
const textDecal = (text, w, h, { color = '#fff', size = .72, weight = 800, font = FONT_D } = {}) => decal(w, h, canvasTex(Math.round(256 * w / h), 256, (g, W, H) => {
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = H * size; g.font = `${weight} ${px}px ${font}`;
  const tw = g.measureText(text).width; if (tw > W * .94) g.font = `${weight} ${px * W * .94 / tw}px ${font}`;
  g.fillText(text, W / 2, H / 2 + H * .04);
}));

// ---------- coin ----------
const faces = {};
function coinFace(symbol) {
  if (faces[symbol]) return faces[symbol];
  const draw = bump => canvasTex(256, 256, g => {
    if (bump) { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); }
    else { const gr = g.createLinearGradient(30, 20, 230, 240); gr.addColorStop(0, '#ffe08a'); gr.addColorStop(.55, '#ffbe2e'); gr.addColorStop(1, '#e8960c'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    g.strokeStyle = bump ? '#999' : 'rgba(150,90,0,.55)'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
    g.font = `800 150px ${FONT_B}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!bump) { g.fillStyle = '#fff1bd'; g.fillText(symbol, 125, 137); }
    g.fillStyle = bump ? '#fff' : '#a9660a'; g.fillText(symbol, 129, 141);
  });
  const f = { map: draw(false), bump: draw(true) };
  f.bump.colorSpace = THREE.NoColorSpace;
  return (faces[symbol] = f);
}
let coinGeo, coinBody, faceGeo; const faceMats = {};
export function coin(r = .5, symbol = '₹') {
  if (!coinGeo) {
    const t = .2, pts = [[0, -.07], [.82, -.07], [.85, -.1], [.96, -.1], [1, -.06], [1, .06], [.96, .1], [.85, .1], [.82, .07], [0, .07]].map(p => new THREE.Vector2(p[0], p[1] * t * 5));
    coinGeo = new THREE.LatheGeometry(pts, 48); coinGeo.rotateX(Math.PI / 2);
    coinBody = metal(0xffd257, .22); coinBody.side = THREE.DoubleSide; coinBody.envMapIntensity = 1.6; coinBody.emissive.set(0x3a2400);
    faceGeo = new THREE.CircleGeometry(.83, 48);
  }
  if (!faceMats[symbol]) { const f = coinFace(symbol); faceMats[symbol] = new THREE.MeshStandardMaterial({ map: f.map, bumpMap: f.bump, bumpScale: 3, metalness: .42, roughness: .3, emissive: 0xffffff, emissiveMap: f.map, emissiveIntensity: .16 }); }
  const g = new THREE.Group();
  g.add(mesh(coinGeo, coinBody));
  const a = mesh(faceGeo, faceMats[symbol], 0, 0, .082); const b = mesh(faceGeo, faceMats[symbol], 0, 0, -.082); b.rotation.y = Math.PI;
  g.add(a, b); g.scale.setScalar(r);
  return g;
}

// ---------- sparkle ----------
export function sparkle(size, color = C.sasta) {
  const s = new THREE.Shape(), k = .17;
  s.moveTo(0, size); s.quadraticCurveTo(size * k, size * k, size, 0); s.quadraticCurveTo(size * k, -size * k, 0, -size);
  s.quadraticCurveTo(-size * k, -size * k, -size, 0); s.quadraticCurveTo(-size * k, size * k, 0, size);
  return extrude(s, size * .2, size * .06, mat(color, { emissive: color, emissiveIntensity: .35 }));
}

// ---------- price tag (origin = chhed / hole, taaki wahin se jhoole) ----------
export function tagShape(w, h, hole = .34) {
  const s = new THREE.Shape(), L = -w / 2, R = w / 2, T = hole, B = hole - h, cut = w * .2, r = .16;
  s.moveTo(L + cut, T); s.lineTo(R - cut, T); s.lineTo(R, T - cut); s.lineTo(R, B + r);
  s.quadraticCurveTo(R, B, R - r, B); s.lineTo(L + r, B); s.quadraticCurveTo(L, B, L, B + r);
  s.lineTo(L, T - cut); s.closePath();
  const p = new THREE.Path(); p.absarc(0, 0, .12, 0, Math.PI * 2, true); s.holes.push(p);
  return s;
}
export function priceTag({ w = 2.1, h = 2.75, color = C.white, face } = {}) {
  const g = new THREE.Group();
  g.add(extrude(tagShape(w, h), .1, .035, mat(color, { roughness: .4, clearcoat: .8 })));
  const ring = torus(.17, .034, gold(.2), 0, .03, 0); ring.rotation.y = Math.PI / 2.5; g.add(ring);
  let faceMesh = null;
  if (face) { const fh = h - .56; faceMesh = decal(w * .97, fh, face, 0, .34 - .5 - fh / 2, .092); g.add(faceMesh); }
  g.userData.face = faceMesh;
  return g;
}
export function tagFace({ name, price, mrp, plan, off }, dark) {
  return canvasTex(640, 690, (g, W, H) => {
    const ink = dark ? '#ffffff' : '#1b1240', soft = dark ? 'rgba(255,255,255,.72)' : 'rgba(27,18,64,.6)';
    g.textBaseline = 'alphabetic';
    if (off > 0) {
      g.fillStyle = '#f2385a'; g.beginPath(); g.moveTo(40, 72); g.lineTo(80, 30); g.lineTo(262, 30); g.quadraticCurveTo(276, 30, 276, 44);
      g.lineTo(276, 100); g.quadraticCurveTo(276, 114, 262, 114); g.lineTo(80, 114); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 72, 9, 0, 7); g.fill();
      g.font = `700 56px ${FONT_B}`; g.fillText(`−${off}%`, 104, 92);
    }
    // naam: max 2 line
    g.fillStyle = ink; g.font = `700 60px ${FONT_D}`;
    const lines = [''];
    for (const word of String(name).split(' ')) {
      const i = lines.length - 1, next = lines[i] ? `${lines[i]} ${word}` : word;
      if (g.measureText(next).width > W - 80 && lines[i] && lines.length < 2) lines.push(word); else lines[i] = next;
    }
    lines.forEach((l, i) => g.fillText(l, 40, 200 + i * 72, W - 80));
    g.font = `700 168px ${FONT_B}`; g.fillText(price, 34, 468, W - 68);
    g.font = `600 52px ${FONT_B}`; g.fillStyle = soft; g.fillText(mrp, 42, 556);
    const mw = g.measureText(mrp).width;
    g.strokeStyle = '#f2385a'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(36, 545); g.lineTo(48 + mw, 530); g.stroke();
    g.textAlign = 'right'; g.font = `600 46px ${FONT_B}`; g.fillStyle = soft; g.fillText(plan, W - 40, 556); g.textAlign = 'left';
    g.strokeStyle = dark ? 'rgba(255,255,255,.28)' : 'rgba(27,18,64,.2)'; g.lineWidth = 3; g.setLineDash([12, 12]);
    g.beginPath(); g.moveTo(40, 602); g.lineTo(W - 40, 602); g.stroke(); g.setLineDash([]);
    g.font = `700 36px ${FONT_D}`; g.fillStyle = soft; g.fillText('get it sasta', 40, 662);
  });
}

// =====================================================================
// Product artwork models
// =====================================================================
function bubble(w, h, color) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2, r = h * .38;
  s.moveTo(x + r, y); s.lineTo(x + r * .95, y); s.lineTo(x + r * .5, y - h * .28); s.quadraticCurveTo(x + r * 1.3, y - h * .14, x + r * 1.8, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return extrude(s, .26, .12, mat(color));
}
function chat() {
  const g = new THREE.Group();
  const back = bubble(2.1, 1.45, C.sasta); back.position.set(.95, .75, -.7); back.scale.x = -1; g.add(back);
  const front = bubble(2.55, 1.7, C.white); front.position.set(-.35, -.2, .15); g.add(front);
  for (let i = 0; i < 3; i++) g.add(sphere(.17, mat([C.violet, C.violetL, C.mint][i]), -.95 + i * .6, -.2, .45));
  const a = sparkle(.42, C.white); a.position.set(-1.55, 1.25, .2); g.add(a);
  const b = sparkle(.22, C.sasta); b.position.set(1.75, -.55, .4); g.add(b);
  g.rotation.y = -.25;
  return g;
}
function code() {
  const g = new THREE.Group();
  g.add(slab(3.1, 2.1, .2, .22, mat(C.night), .05));
  const bar = slab(3.02, .42, .14, .06, mat(C.violet), .02); bar.position.set(0, .8, .16); g.add(bar);
  [C.deal, C.sasta, C.mint].forEach((c, i) => g.add(sphere(.085, mat(c), -1.22 + i * .26, .8, .24)));
  const t = textDecal('</>', 2.1, 1.05, { color: '#b9a5ff', size: .8, font: FONT_B, weight: 700 }); t.position.set(-.28, -.18, .18); g.add(t);
  for (let i = 0; i < 4; i++) { const c = coin(.56); c.rotation.x = -Math.PI / 2; c.rotation.z = i * .7; c.position.set(1.3 + (i % 2) * .05, -1.02 + i * .14, .8); g.add(c); }
  const top = coin(.46); top.position.set(1.55, .0, .9); top.rotation.y = -.4; g.add(top);
  g.rotation.y = -.3;
  return g;
}
function gem() {
  const g = new THREE.Group();
  const core = mesh(new THREE.IcosahedronGeometry(1.05, 0), mat(0xc4b5ff, { flatShading: true, roughness: .08, metalness: .18, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7 }));
  core.scale.y = 1.22; core.rotation.set(.25, .5, .1); g.add(core);
  const r1 = torus(1.75, .045, mat(C.white), 0, 0, 0); r1.rotation.set(1.3, .25, 0); g.add(r1);
  const r2 = torus(1.5, .035, mat(C.sasta, { emissive: C.sasta, emissiveIntensity: .3 }), 0, 0, 0); r2.rotation.set(1.75, -.5, 0); g.add(r2);
  g.add(sphere(.17, mat(C.sasta), -1.65, .45, .45), sphere(.11, mat(C.deal), 1.45, -.7, .6));
  const a = sparkle(.36, C.white); a.position.set(1.45, 1.05, .2); g.add(a);
  const b = sparkle(.2, C.white); b.position.set(-1.2, -1.05, .5); g.add(b);
  return g;
}
const lines = (accent, kind) => canvasTex(384, 512, (g, W, H) => {
  g.fillStyle = accent; g.fillRect(34, 36, W - 68, 56);
  g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(54, 56, 130, 16);
  g.fillStyle = '#c6c1e0';
  if (kind === 'grid') {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) { g.fillStyle = (r === 0 || (r * 3 + c) % 7 === 0) ? accent : '#dcd8f0'; rrPath(g, 34 + c * 82, 126 + r * 50, 72, 38, 6); g.fill(); }
  } else if (kind === 'chart') {
    [130, 200, 160, 280].forEach((h, i) => { g.fillStyle = i === 3 ? accent : '#c9c3ea'; rrPath(g, 52 + i * 74, 470 - h, 52, h, 10); g.fill(); });
    g.fillStyle = '#dcd8f0'; rrPath(g, 34, 126, 200, 24, 12); g.fill();
  } else {
    [300, 270, 316, 220, 300, 250, 180].forEach((w, i) => { rrPath(g, 34, 130 + i * 50, w, 22, 11); g.fill(); });
  }
});
function page(accent, kind, w = 1.7, h = 2.25) {
  const g = new THREE.Group();
  g.add(slab(w, h, .12, .07, mat(C.white, { roughness: .55, clearcoat: .25 }), .02));
  g.add(decal(w, h, lines(accent, kind), 0, 0, .062));
  return g;
}
function magnifier() {
  const g = new THREE.Group();
  g.add(torus(.82, .15, metal(C.steel, .2), 0, 0, 0));
  g.add(torus(.66, .045, mat(C.sasta), 0, 0, .06));
  const lens = mesh(new THREE.CircleGeometry(.72, 48), mat(0x9fe8ff, { transparent: true, opacity: .34, roughness: .02, clearcoat: 1 })); lens.castShadow = false; g.add(lens);
  const glint = torus(.5, .035, mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: .5 }), 0, 0, .05, Math.PI * .4); glint.rotation.z = Math.PI * .55; g.add(glint);
  const h = new THREE.Group(); h.rotation.z = Math.PI / 4;
  h.add(cyl(.11, .11, .4, metal(C.steel, .25), 0, -1.08, 0), cyl(.19, .17, .95, mat(C.ink), 0, -1.7, 0), sphere(.18, mat(C.sasta), 0, -2.18, 0));
  g.add(h);
  return g;
}
function search() {
  const g = new THREE.Group();
  const a = page('#20808d', 'text'); a.position.set(-.75, .15, -.55); a.rotation.z = .12; g.add(a);
  const b = page('#6d42ff', 'chart', 1.45, 1.9); b.position.set(.45, .3, -.85); b.rotation.z = -.14; g.add(b);
  const m = magnifier(); m.position.set(.35, .05, .55); m.rotation.y = -.2; g.add(m);
  const s = sparkle(.3, C.sasta); s.position.set(1.55, 1.25, .2); g.add(s);
  return g;
}
const stripes = () => canvasTex(1024, 128, (g, W, H) => {
  g.fillStyle = '#f6f3ff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1b1240'; for (let x = -100; x < W; x += 190) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 78, 0); g.lineTo(x + 176, 0); g.lineTo(x + 98, H); g.closePath(); g.fill(); }
});
function clapBar() {
  const g = new THREE.Group();
  g.add(box(2.7, .42, .34, .06, mat(C.ink), 0, 0, 0), decal(2.6, .34, stripes(), 0, 0, .176));
  return g;
}
function clapper() {
  const g = new THREE.Group();
  g.add(box(2.7, 1.65, .3, .1, mat(0x3b2d7a), 0, -.72, 0));
  g.add(decal(2.5, 1.5, canvasTex(750, 450, c => {
    c.fillStyle = '#ffffff'; c.font = `700 66px ${FONT_D}`; c.fillText('SASTA CUT', 34, 110);
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 5; [160, 290].forEach(y => { c.beginPath(); c.moveTo(24, y); c.lineTo(726, y); c.stroke(); });
    c.beginPath(); c.moveTo(270, 160); c.lineTo(270, 430); c.moveTo(505, 160); c.lineTo(505, 430); c.stroke();
    c.font = `600 38px ${FONT_B}`; c.fillStyle = '#c9bdff'; ['SCENE', 'TAKE', 'ROLL'].forEach((t, i) => c.fillText(t, 40 + i * 236, 218));
    c.font = `800 62px ${FONT_D}`; c.fillStyle = '#ffd23f'; ['12', '01', '4K'].forEach((t, i) => c.fillText(t, 40 + i * 236, 360));
  }), 0, -.73, .157));
  const low = clapBar(); low.position.set(0, .32, 0); g.add(low);
  const hinge = new THREE.Group(); hinge.position.set(-1.33, .56, 0); hinge.rotation.z = .3;
  const up = clapBar(); up.position.set(1.33, .22, 0); hinge.add(up); g.add(hinge);
  const pin = cyl(.13, .13, .42, mat(C.sasta, { emissive: 0x4a3400 }), -1.22, .5, .02); pin.rotation.x = Math.PI / 2; g.add(pin);
  const s = sparkle(.36, C.sasta); s.position.set(1.7, 1.2, .2); g.add(s);
  const t = sparkle(.2, C.white); t.position.set(-1.75, -1.35, .4); g.add(t);
  g.rotation.y = -.28;
  return g;
}
function ribbon(curve, width, segs, material) {
  const pos = [], uv = [], idx = [], z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPointAt(t), side = new THREE.Vector3().crossVectors(curve.getTangentAt(t), z).normalize();
    for (const k of [.5, -.5]) { const v = p.clone().addScaledVector(side, width * k); pos.push(v.x, v.y, v.z); uv.push(t, k + .5); }
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return mesh(geo, material);
}
function reel() {
  const g = new THREE.Group(), wheel = new THREE.Group();
  const flange = () => {
    const s = new THREE.Shape(); s.absarc(0, 0, 1.3, 0, Math.PI * 2, false);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3, p = new THREE.Path(); p.absarc(Math.cos(a) * .75, Math.sin(a) * .75, .33, 0, Math.PI * 2, true); s.holes.push(p); }
    return extrude(s, .07, .035, metal(C.steel, .3));
  };
  const f = flange(); f.position.z = .22; const b = flange(); b.position.z = -.22;
  const film = cyl(1.02, 1.02, .34, mat(0x2a1d2e, { roughness: .55 }), 0, 0, 0); film.rotation.x = Math.PI / 2;
  const hub = cyl(.27, .27, .62, mat(C.sasta), 0, 0, 0); hub.rotation.x = Math.PI / 2;
  wheel.add(f, b, film, hub, sphere(.13, mat(C.ink), 0, 0, .34)); wheel.position.set(-.45, .25, 0); g.add(wheel);
  const tex = canvasTex(1024, 160, (c, W, H) => {
    c.fillStyle = '#1b1240'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#f6f3ff'; for (let x = 8; x < W; x += 44) { c.fillRect(x, 10, 22, 18); c.fillRect(x, H - 28, 22, 18); }
    ['#ff8a3d', '#6d42ff', '#2fd39a', '#f2385a', '#ffd23f', '#5ab8ff'].forEach((col, i) => { c.fillStyle = col; rrPath(c, 14 + i * 170, 40, 150, 80, 8); c.fill(); });
  });
  const curve = new THREE.CatmullRomCurve3([[-.5, -.78, .25], [.45, -1.12, .55], [1.25, -.85, .2], [1.55, -.15, .5], [2.15, .1, .9]].map(p => new THREE.Vector3(...p)));
  g.add(ribbon(curve, .56, 80, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: .4 })));
  const s = sparkle(.34, C.white); s.position.set(1.45, 1.15, .1); g.add(s);
  g.rotation.y = -.35;
  return g;
}
function palette() {
  const g = new THREE.Group(), p = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(0, 1.15); s.bezierCurveTo(1, 1.2, 1.68, .55, 1.62, -.15); s.bezierCurveTo(1.56, -.8, .95, -.78, .62, -.66); s.bezierCurveTo(.22, -.52, -.02, -.76, .12, -1.02);
  s.bezierCurveTo(.3, -1.38, -.55, -1.32, -1.05, -.9); s.bezierCurveTo(-1.78, -.22, -1.72, .55, -1.16, .9); s.bezierCurveTo(-.76, 1.13, -.4, 1.14, 0, 1.15);
  const hole = new THREE.Path(); hole.absellipse(.62, -.2, .25, .2, 0, Math.PI * 2, true, 0); s.holes.push(hole);
  p.add(extrude(s, .18, .07, mat(C.white, { roughness: .45 })));
  [[-1.05, .15, C.deal], [-.68, .66, C.orange], [-.02, .82, C.sasta], [.66, .66, C.mint], [1.1, .2, C.sky], [-.82, -.46, C.violet]].forEach(([x, y, c]) => { const b = sphere(.23, mat(c, { roughness: .12, clearcoat: 1 }), x, y, .17); b.scale.z = .42; p.add(b); });
  g.add(p);
  const br = new THREE.Group();
  br.add(cyl(.08, .13, 2.1, mat(C.orange), 0, -.35, 0), sphere(.13, mat(C.orange), 0, -1.4, 0), cyl(.13, .1, .42, metal(C.steel, .25), 0, .9, 0));
  const tip = mesh(new THREE.ConeGeometry(.17, .55, 32), mat(C.ink, { roughness: .6 }), 0, 1.38, 0); br.add(tip, sphere(.09, mat(C.deal), 0, 1.62, 0));
  br.position.set(.75, -.05, .62); br.rotation.z = -.72; g.add(br);
  const sp = sparkle(.32, C.sasta); sp.position.set(-1.6, 1.2, .2); g.add(sp);
  g.rotation.set(-.12, -.22, 0);
  return g;
}
function layers() {
  const g = new THREE.Group(), stack = new THREE.Group();
  [[C.ink, -.72], [C.white, 0], [C.sasta, .72]].forEach(([c, y]) => { const l = slab(2.1, 2.1, .34, .14, mat(c), .05); l.rotation.x = -Math.PI / 2; l.position.y = y; stack.add(l); });
  stack.rotation.y = Math.PI / 4;
  const tilt = new THREE.Group(); tilt.rotation.x = .42; tilt.add(stack); g.add(tilt);
  const n = new THREE.Shape(); n.moveTo(0, -.9); n.lineTo(.52, .06); n.quadraticCurveTo(.56, .28, .3, .52); n.lineTo(.3, .8); n.lineTo(-.3, .8); n.lineTo(-.3, .52); n.quadraticCurveTo(-.56, .28, -.52, .06); n.closePath();
  const h = new THREE.Path(); h.absarc(0, -.02, .12, 0, Math.PI * 2, true); n.holes.push(h);
  const nib = new THREE.Group();
  nib.add(extrude(n, .14, .045, metal(C.steel, .18)), box(.035, .72, .2, .01, mat(C.ink), 0, -.48, 0), box(.72, .3, .26, .08, mat(C.violet), 0, .93, 0));
  nib.position.set(.95, 1.0, 1.1); nib.rotation.set(0, -.3, .62); g.add(nib);
  const s = sparkle(.32, C.white); s.position.set(-1.6, 1.2, .3); g.add(s);
  return g;
}
export function checkShape(k = 1) {
  const s = new THREE.Shape();
  s.moveTo(-.62 * k, .02 * k); s.lineTo(-.4 * k, .25 * k); s.lineTo(-.14 * k, -.01 * k); s.lineTo(.44 * k, .54 * k); s.lineTo(.67 * k, .31 * k); s.lineTo(-.14 * k, -.5 * k); s.closePath();
  return s;
}
function writing() {
  const g = new THREE.Group();
  const p = page('#15a87f', 'text', 2, 2.6); p.position.set(0, .05, -.2); p.rotation.z = .05; g.add(p);
  const badge = new THREE.Group();
  const d = cyl(.72, .72, .24, mat(C.green), 0, 0, 0); d.rotation.x = Math.PI / 2;
  const rim = torus(.72, .08, mat(C.white), 0, 0, .1);
  const ck = extrude(checkShape(.78), .12, .035, mat(C.white)); ck.position.z = .2;
  badge.add(d, rim, ck); badge.position.set(1.0, -.82, .5); g.add(badge);
  const pen = new THREE.Group();
  pen.add(cyl(.15, .15, 1.9, mat(C.sasta), 0, 0, 0, 6), cyl(.155, .155, .16, metal(C.steel), 0, 1.02, 0), cyl(.15, .15, .24, mat(C.deal), 0, 1.22, 0));
  const wood = mesh(new THREE.ConeGeometry(.15, .42, 6), mat(0xe9b87c), 0, -1.16, 0); wood.rotation.x = Math.PI;
  const lead = mesh(new THREE.ConeGeometry(.055, .15, 6), mat(C.ink), 0, -1.31, 0); lead.rotation.x = Math.PI;
  pen.add(wood, lead); pen.position.set(-1.15, -.1, .55); pen.rotation.z = -.42; g.add(pen);
  const s = sparkle(.3, C.white); s.position.set(1.4, 1.2, .2); g.add(s);
  g.rotation.y = -.22;
  return g;
}
function docs() {
  const g = new THREE.Group();
  const a = page('#2b6bd6', 'text'); a.position.set(-.9, -.05, -.35); a.rotation.z = .24;
  const b = page('#12875a', 'grid'); b.position.set(0, .14, 0);
  const c = page('#e0661c', 'chart'); c.position.set(.9, -.05, .35); c.rotation.z = -.24;
  g.add(a, b, c);
  const s = sparkle(.32, C.sasta); s.position.set(1.55, 1.45, .4); g.add(s);
  const t = sparkle(.18, C.white); t.position.set(-1.65, 1.2, .2); g.add(t);
  g.rotation.y = -.2;
  return g;
}
function note(color) {
  const g = new THREE.Group();
  const head = sphere(.2, mat(color), 0, 0, 0); head.scale.set(1.2, .85, 1); head.rotation.z = .4;
  const flag = box(.34, .14, .1, .05, mat(color), .33, .76, 0); flag.rotation.z = -.55;
  g.add(head, cyl(.048, .048, .82, mat(color), .19, .4, 0), flag);
  return g;
}
export function headphones() {
  const g = new THREE.Group(), set = new THREE.Group();
  set.add(torus(1.16, .12, mat(C.white), 0, .18, 0, Math.PI));
  const pad = torus(1.16, .18, mat(C.ink, { roughness: .7, clearcoat: .1 }), 0, .18, 0, Math.PI * .46); pad.rotation.z = Math.PI * .27; set.add(pad);
  for (const s of [-1, 1]) {
    const cup = new THREE.Group(); cup.position.set(s * 1.16, -.45, 0); cup.rotation.z = s * .08;
    const shell = cyl(.66, .66, .34, mat(C.white), s * .04, 0, 0); shell.rotation.z = Math.PI / 2;
    const edge = torus(.56, .11, mat(C.white), s * .18, 0, 0); edge.rotation.y = Math.PI / 2;
    const dome = sphere(.56, mat(C.white), s * .16, 0, 0); dome.scale.x = .34;
    const accent = torus(.3, .06, mat(C.sasta), s * .36, 0, 0); accent.rotation.y = Math.PI / 2;
    const cushion = torus(.45, .21, mat(C.ink, { roughness: .75, clearcoat: .1 }), -s * .24, 0, 0); cushion.rotation.y = Math.PI / 2;
    cup.add(shell, edge, dome, accent, cushion, box(.14, .62, .24, .06, metal(C.steel, .3), 0, .62, 0));
    set.add(cup);
  }
  set.rotation.y = -.5; g.add(set);
  const a = note(C.sasta); a.position.set(1.85, .75, .3); a.rotation.z = -.15; g.add(a);
  const b = note(C.ink); b.position.set(-1.95, -.1, .5); b.rotation.z = .2; b.scale.setScalar(.82); g.add(b);
  return g;
}
function tv() {
  const g = new THREE.Group(), set = new THREE.Group();
  set.add(box(2.6, 1.85, .9, .22, mat(C.white), 0, 0, 0));
  const scr = canvasTex(512, 384, (c, W, H) => {
    rrPath(c, 0, 0, W, H, 54); c.clip();
    const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#2a1a68'); sky.addColorStop(.6, '#8d4bff'); sky.addColorStop(1, '#ff8a3d'); c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(330, 190, 66, 0, 7); c.fill();
    c.fillStyle = '#3a1f86'; c.beginPath(); c.moveTo(0, 384); c.lineTo(150, 190); c.lineTo(285, 384); c.fill();
    c.fillStyle = '#261466'; c.beginPath(); c.moveTo(170, 384); c.lineTo(365, 232); c.lineTo(540, 384); c.fill();
    c.fillStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(190, 0); c.lineTo(0, 210); c.fill();
  });
  set.add(box(1.86, 1.5, .08, .04, mat(C.ink), -.26, 0, .45), decal(1.76, 1.38, scr, -.26, 0, .497));
  for (const y of [.42, .02]) { const k = cyl(.13, .13, .12, mat(y > .2 ? C.sasta : C.deal), 1.0, y, .48); k.rotation.x = Math.PI / 2; set.add(k); }
  for (let i = 0; i < 3; i++) set.add(box(.34, .045, .03, .015, mat(C.ink), 1.0, -.34 - i * .12, .46));
  for (const s of [-1, 1]) {
    const a = cyl(.026, .026, 1.0, metal(C.steel), s * .34, 1.35, 0); a.rotation.z = -s * .62; set.add(a, sphere(.1, mat(C.sasta), s * .63, 1.76, 0));
    set.add(cyl(.09, .06, .24, mat(C.ink), s * .85, -1.02, 0));
  }
  set.position.set(-.35, .1, -.2); set.rotation.y = .1; g.add(set);
  const cup = new THREE.Group();
  const st = canvasTex(512, 64, (c, W, H) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#f6f3ff' : '#f2385a'; c.fillRect(i * 32, 0, 32, H); } });
  cup.add(mesh(new THREE.CylinderGeometry(.56, .4, 1.0, 48, 1, false), [mat(0xffffff, { map: st }), mat(C.white), mat(C.white)], 0, 0, 0));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const corn = [mat(0xfff0bd, { roughness: .7, clearcoat: 0 }), mat(0xffd96a, { roughness: .7, clearcoat: 0 })];
  for (let i = 0; i < 46; i++) { const a = rnd() * 7, r = Math.sqrt(rnd()) * .48; const k = mesh(new THREE.IcosahedronGeometry(.1 + rnd() * .06, 1), corn[i % 2], Math.cos(a) * r, .52 + (1 - r / .48) * .26 * rnd() + .02, Math.sin(a) * r); cup.add(k); }
  cup.position.set(1.35, -.62, .85); cup.rotation.z = -.08; g.add(cup);
  g.rotation.y = -.25;
  return g;
}
function chip() {
  const g = new THREE.Group();
  g.add(slab(2.1, 2.1, .3, .22, mat(C.night), .06));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const p = -.66 + i * .33;
    g.add(box(.13, .34, .09, .03, gold(), p, s * 1.24, 0), box(.34, .13, .09, .03, gold(), s * 1.24, p, 0));
  }
  const core = slab(1.18, 1.18, .2, .1, mat(C.violet, { emissive: C.violet, emissiveIntensity: .35 }), .04); core.position.z = .2; g.add(core);
  const t = textDecal('AI', .95, .7); t.position.z = .3; g.add(t);
  const a = sparkle(.4, C.sasta); a.position.set(1.55, 1.35, .3); g.add(a);
  const b = sparkle(.24, C.white); b.position.set(-1.65, -1.05, .4); g.add(b);
  g.rotation.set(-.08, -.34, .1);
  return g;
}
export function clapperSmall() { return clapper(); }
export function paletteSmall() { return palette(); }

// ---------- "Why" / "How" section ----------
function saving() {
  const g = new THREE.Group();
  const face = canvasTex(640, 690, c => {
    c.fillStyle = '#2b1d00'; c.textAlign = 'center'; c.font = `800 330px ${FONT_D}`; c.fillText('%', 320, 420); c.font = `800 74px ${FONT_D}`; c.fillText('SASTA', 320, 590);
  });
  const t = priceTag({ color: C.sasta, face }); t.position.set(-.15, .9, .2); t.rotation.z = -.18; g.add(t);
  const a = coin(.62); a.position.set(1.25, -1.1, .65); a.rotation.y = -.4; g.add(a);
  const b = coin(.4); b.position.set(1.35, .75, -.2); b.rotation.set(.3, .5, 0); g.add(b);
  g.rotation.y = -.22;
  return g;
}
function bolt() {
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(.36, 1.55); s.lineTo(-.9, -.18); s.lineTo(-.1, -.18); s.lineTo(-.38, -1.55); s.lineTo(.92, .22); s.lineTo(.12, .22); s.closePath();
  g.add(extrude(s, .42, .09, mat(C.sasta, { emissive: 0xffa800, emissiveIntensity: .22, roughness: .2 })));
  [[-1.35, .55, .8], [-1.55, .08, 1.05], [-1.3, -.42, .65]].forEach(([x, y, l]) => { const c = mesh(new THREE.CapsuleGeometry(.075, l, 6, 16), mat(C.white), x, y, -.1); c.rotation.z = Math.PI / 2; g.add(c); });
  const a = sparkle(.34, C.white); a.position.set(1.35, 1.15, .2); g.add(a);
  g.rotation.set(0, -.36, -.06);
  return g;
}
function shield() {
  const g = new THREE.Group();
  const shape = k => { const s = new THREE.Shape(); s.moveTo(0, 1.35 * k); s.quadraticCurveTo(.55 * k, 1.05 * k, 1.16 * k, .95 * k); s.lineTo(1.16 * k, .05 * k); s.bezierCurveTo(1.16 * k, -.7 * k, .6 * k, -1.16 * k, 0, -1.42 * k); s.bezierCurveTo(-.6 * k, -1.16 * k, -1.16 * k, -.7 * k, -1.16 * k, .05 * k); s.lineTo(-1.16 * k, .95 * k); s.quadraticCurveTo(-.55 * k, 1.05 * k, 0, 1.35 * k); return s; };
  g.add(extrude(shape(1), .32, .09, mat(C.white)));
  const inner = extrude(shape(.82), .12, .05, mat(C.green)); inner.position.z = .24; g.add(inner);
  const ck = extrude(checkShape(1.05), .14, .045, mat(C.white)); ck.position.set(0, -.02, .42); g.add(ck);
  const a = sparkle(.36, C.sasta); a.position.set(1.45, 1.1, .2); g.add(a);
  const b = sparkle(.22, C.white); b.position.set(-1.45, -.8, .3); g.add(b);
  g.rotation.y = -.32;
  return g;
}
function coins() {
  const g = new THREE.Group();
  const a = coin(1.15, '₹'); a.position.set(-.55, -.15, .4); a.rotation.set(0, .3, .08); g.add(a);
  const b = coin(.95, '$'); b.position.set(.95, .35, -.35); b.rotation.set(0, -.35, -.12); g.add(b);
  const c = coin(.42, '₹'); c.position.set(1.45, -.9, .5); c.rotation.set(.5, -.5, .2); g.add(c);
  const d = coin(.32, '$'); d.position.set(-1.35, 1.15, -.1); d.rotation.set(-.3, .6, -.2); g.add(d);
  const s = sparkle(.3, C.white); s.position.set(.2, 1.35, .2); g.add(s);
  return g;
}
function bag() {
  const g = new THREE.Group();
  const body = new RoundedBoxGeometry(2.2, 1.95, 1.0, 4, .12);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 - .14 * ((p.getY(i) + .975) / 1.95); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  body.computeVertexNormals();
  g.add(mesh(body, mat(C.violet), 0, -.45, 0));
  g.add(torus(.46, .07, mat(C.sasta), 0, .52, .36, Math.PI), torus(.46, .07, mat(C.sasta), 0, .52, -.36, Math.PI));
  const card = slab(.8, 1.1, .1, .08, mat(C.white), .02); card.position.set(-.5, .72, -.05); card.rotation.z = .22; g.add(card);
  g.add(box(.62, .62, .5, .1, mat(C.sasta), .48, .68, -.04), sphere(.3, mat(C.mint), .05, .62, .05));
  const tag = priceTag({ w: .82, h: 1.05, color: C.white }); tag.position.set(.55, -.05, .62); tag.rotation.z = -.28; g.add(tag);
  const pct = textDecal('%', .6, .6, { color: '#f2385a' }); pct.position.set(.47, -.42, .73); pct.rotation.z = -.28; g.add(pct);
  const s = sparkle(.34, C.sasta); s.position.set(-1.5, 1.15, .3); g.add(s);
  g.rotation.y = -.3;
  return g;
}
function phone() {
  const g = new THREE.Group(), ph = new THREE.Group();
  ph.add(slab(1.62, 3.1, .28, .18, mat(C.ink), .05));
  const scr = canvasTex(480, 940, (c, W, H) => {
    rrPath(c, 0, 0, W, H, 56); const gr = c.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#7d55ff'); gr.addColorStop(1, '#3b1fb0'); c.fillStyle = gr; c.fill();
    c.fillStyle = '#1b1240'; rrPath(c, 165, 18, 150, 34, 17); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = `600 40px ${FONT_B}`; c.fillText('Scan & pay', W / 2, 142); c.font = `700 92px ${FONT_B}`; c.fillText('₹469', W / 2, 240);
    rrPath(c, 60, 290, 360, 360, 34); c.fill();
    c.fillStyle = '#1b1240'; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 17; y++) for (let x = 0; x < 17; x++) if (rnd() > .52 && !((x < 6 && y < 6) || (x > 10 && y < 6) || (x < 6 && y > 10))) c.fillRect(87 + x * 18, 317 + y * 18, 18, 18);
    for (const [x, y] of [[87, 317], [303, 317], [87, 533]]) { c.fillRect(x, y, 90, 90); c.fillStyle = '#fff'; c.fillRect(x + 15, y + 15, 60, 60); c.fillStyle = '#1b1240'; c.fillRect(x + 30, y + 30, 30, 30); }
    c.fillStyle = '#ffd23f'; rrPath(c, 60, 722, 360, 104, 52); c.fill(); c.fillStyle = '#2b1d00'; c.font = `700 44px ${FONT_B}`; c.fillText('I have paid', W / 2, 790);
  });
  ph.add(decal(1.5, 2.94, scr, 0, 0, .15)); ph.rotation.set(0, -.32, -.12); g.add(ph);
  const a = coin(.52); a.position.set(1.35, .75, .5); a.rotation.y = -.5; g.add(a);
  const b = coin(.36); b.position.set(-1.3, -.85, .6); b.rotation.set(.3, .5, .2); g.add(b);
  const ck = new THREE.Group(); const d = cyl(.42, .42, .18, mat(C.mint), 0, 0, 0); d.rotation.x = Math.PI / 2; const m = extrude(checkShape(.46), .08, .025, mat(C.white)); m.position.z = .14; ck.add(d, m); ck.position.set(1.15, -.85, .75); g.add(ck);
  const s = sparkle(.3, C.sasta); s.position.set(-1.35, 1.2, .2); g.add(s);
  return g;
}
export function gift() {
  const g = new THREE.Group();
  const wrap = mat(C.violet), rib = mat(C.sasta, { roughness: .25 });
  g.add(box(2.0, 1.4, 2.0, .1, wrap, 0, -.6, 0), box(.36, 1.42, 2.04, .03, rib, 0, -.6, 0), box(2.04, 1.42, .36, .03, rib, 0, -.6, 0));
  const lid = new THREE.Group();
  lid.add(box(2.22, .42, 2.22, .09, wrap, 0, 0, 0), box(.38, .44, 2.26, .03, rib, 0, 0, 0), box(2.26, .44, .38, .03, rib, 0, 0, 0));
  for (const s of [-1, 1]) { const loop = torus(.32, .1, rib, s * .3, .42, 0); loop.rotation.set(0, 0, s * .6); loop.scale.y = .72; lid.add(loop); }
  lid.add(sphere(.17, rib, 0, .3, 0)); lid.position.set(-.28, .72, 0); lid.rotation.z = .26; g.add(lid);
  [[.55, .55, .9, .4], [1.35, 1.0, .2, .3], [-1.5, .2, .9, .27]].forEach(([x, y, z, r], i) => { const c = coin(r); c.position.set(x, y, z); c.rotation.set(.3 * i, .5 - i * .5, .2 * i); g.add(c); });
  [[1.55, .15, .7, .3, C.white], [-1.45, 1.35, .2, .38, C.sasta], [.55, 1.55, -.2, .22, C.white]].forEach(([x, y, z, r, c]) => { const s = sparkle(r, c); s.position.set(x, y, z); g.add(s); });
  g.rotation.set(.08, -.55, 0);
  return g;
}

export const MODELS = { chat, code, gem, search, clapper, reel, palette, layers, writing, docs, headphones, tv, chip, saving, bolt, shield, coins, bag, phone, gift };
