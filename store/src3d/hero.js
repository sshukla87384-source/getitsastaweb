// Home page ka live 3D hero: jhoolte price tags (asli products + price), ₹ coins, tools ke models.
// Build: ./build.sh  →  public/assets/hero3d.js. WebGL na ho to purane CSS tags hi dikhte hain.
/* global GIS */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { priceTag, tagFace, coin, sparkle, headphones, clapperSmall, paletteSmall, canvasTex, C, FONT_D, FONT_B } from './models.js';
import { initViewer } from './viewer.js';
import { initMail } from './mail.js';

const PPU = 100;                       // 1 world unit = 100 CSS px (z = 0 par)
const FOV = 30;
const TAGS = [                         // cluster ke andar: [x, y (chhed), z], jhukav, rang
  { pos: [-1.84, 1.42, -.55], tilt: -.11, color: C.white, dark: false, len: 4.6 },
  { pos: [1.36, 2.32, -.15], tilt: .09, color: C.violet, dark: true, len: 4.1 },
  { pos: [-.02, -.2, .85], tilt: .03, color: C.sasta, dark: false, len: 5.9 },
];

const hero = document.querySelector('.hero'), stage = document.querySelector('.hero-art');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = !!window.__GIS_STILL;    // testing: loop band, ek-ek frame
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const outCubic = t => 1 - Math.pow(1 - t, 3);
const outBack = t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

function fallback() { hero?.classList.remove('want-3d', 'has-3d'); hero?.querySelector('.hero-gl')?.remove(); if (hero) hero.style.cursor = ''; }

async function init() {
  if (!hero || !stage || typeof GIS === 'undefined' || !window.WebGL2RenderingContext) return fallback();
  const [data] = await Promise.all([
    GIS.storeData,
    document.fonts.load(`700 40px ${FONT_D}`), document.fonts.load(`700 40px ${FONT_B}`, '₹'), document.fonts.load(`600 40px ${FONT_B}`, '₹'),
  ]);
  const all = data.products.filter(p => p.plans.length);
  const picks = ['CapCut Pro', 'ChatGPT Plus', 'Canva Pro'].map(n => all.find(p => p.name === n)).filter(Boolean);
  for (const p of [...all.filter(p => p.tag), ...all]) if (picks.length < 3 && !picks.includes(p)) picks.push(p);
  if (!picks.length) return fallback();

  const canvas = document.createElement('canvas');
  canvas.className = 'hero-gl'; canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  const small = () => innerWidth <= 860;
  let dpr = Math.min(devicePixelRatio || 1, small() ? 1.6 : 1.75);
  hero.prepend(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; fallback(); });

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .6; pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff1dd, 1.8); key.position.set(-3.5, 6, 7);
  const rim = new THREE.DirectionalLight(0x9a7bff, 2.6); rim.position.set(6, 2, -3);
  const warm = new THREE.DirectionalLight(0xffc56b, .55); warm.position.set(4, -2, 4);
  scene.add(key, rim, warm);
  const camera = new THREE.PerspectiveCamera(FOV, 1, .1, 200);

  // ---------- tags ----------
  const cluster = new THREE.Group(); scene.add(cluster);
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xbfb4ee, transparent: true, opacity: .55 });
  const stringGeo = new THREE.CylinderGeometry(.009, .009, 1, 6);
  const faceData = p => {
    const pl = p.plans.find(x => x.in_stock) || p.plans[0];
    return { name: p.name, price: GIS.money(pl.price, pl.usd), mrp: GIS.money(pl.mrp, pl.usd_mrp), plan: pl.label, off: Math.round((1 - pl.price / pl.mrp) * 100) };
  };
  const tags = picks.map((p, i) => {
    const cfg = TAGS[i], g = priceTag({ color: cfg.color, face: tagFace(faceData(p), cfg.dark) });
    const string = new THREE.Mesh(stringGeo, stringMat);
    cluster.add(g, string);
    g.userData.index = i;
    return { p, cfg, g, string, a: 0, av: 0, r: 0, rv: 0, y: 0, yv: 0, hover: 0 };
  });

  // ---------- coins, sparkles, tools ----------
  const floaters = [];
  const float = (obj, o) => { const f = { obj, spin: [0, 0, 0], bob: .09, speed: 1, phase: Math.random() * 7, delay: .15 + Math.random() * .5, rot: [0, 0, 0], ...o }; floaters.push(f); scene.add(obj); return f; };
  // cluster ke aas-paas (reference stage units)
  [[-2.75, -1.35, .5, .42], [2.45, -1.55, .9, .5], [2.75, .55, -1.2, .32], [-2.2, 1.95, -1.4, .3], [1.3, -2.25, -.4, .27], [-1.75, -2.3, 1.2, .2]]
    .forEach(([x, y, z, r], i) => float(coin(r), { at: [x, y, z], spin: [0, .5 + i * .12, 0], rot: [.35 - i * .12, i, .2 * (i % 3) - .2], near: true }));
  [[headphones, .46, [3.15, 2.35, -2.2], [.15, -.3, .18]], [clapperSmall, .4, [-3.15, -1.0, -2.4], [.1, .4, -.16]], [paletteSmall, .42, [3.0, -.9, -1.9], [.1, -.35, .2]]]
    .forEach(([make, k, at, rot]) => { const o = make(); o.scale.setScalar(k); float(o, { at, rot, bob: .16, speed: .7, near: true, sway: true }); });
  [[-.3, 2.35, -.3, .2, C.white], [2.35, 1.0, .8, .14, C.sasta], [-3.2, 1.45, .6, .12, C.sasta], [.6, -2.45, .7, .12, C.white], [1.9, 2.45, -1, .1, C.white], [-1.7, -1.6, -.6, .14, C.violetL]]
    .forEach(([x, y, z, s, c]) => float(sparkle(s, c), { at: [x, y, z], near: true, twinkle: true, spin: [0, .8, 0] }));
  // poore hero mein door wale coins (screen fraction mein); phone par sirf beech wale, taaki upar/neeche ke text par na aayein
  [[.025, .02, -5, .34], [.47, .05, -6, .36], [.455, .93, -4, .26], [.965, .14, -5, .4], [.36, .015, -3, .26], [.55, .52, -7, .34], [.93, .9, -6, .34], [.22, .02, -8, .4]]
    .forEach(([fx, fy, z, r], i) => (innerWidth > 860 || (fy > .1 && fy < .8)) && float(coin(r, i % 3 === 2 ? '$' : '₹'), { frac: [fx, fy], z, spin: [.18, .4 + (i % 4) * .15, .08], rot: [i, i * 2, i * .5], bob: .2, speed: .55, far: true }));

  // ---------- gehrai wale chamakte kan (depth particles) ----------
  const dotTex = canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(214,204,255,.75)'); r.addColorStop(1, 'rgba(214,204,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const COUNT = innerWidth <= 860 ? 90 : 210, dots = new Float32Array(COUNT * 3);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < COUNT; i++) dots.set([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], i * 3);
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: dotTex, size: .085, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  dust.frustumCulled = false; scene.add(dust);

  // ---------- layout: DOM ki jagah ko 3D mein badlo ----------
  let W = 0, H = 0, center = new THREE.Vector3(), scale = 1, camZ = 10;
  function layout() {
    const r = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width; H = r.height;
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camZ = (H / PPU / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.updateProjectionMatrix();
    center.set((s.left + s.width / 2 - r.left - W / 2) / PPU, -(s.top + s.height / 2 - r.top - H / 2) / PPU, 0);
    scale = clamp(Math.min(s.width / PPU / 5.7, s.height / PPU / 5.15), .5, 1.15);
    dust.scale.set(W / PPU * .66, H / PPU * .56, 5); dust.position.z = -3;
  }

  // ---------- input ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const ptr = { x: 0, y: 0, sx: 0, sy: 0, lastX: null };
  let drag = null;
  const setNdc = e => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); };
  const hit = e => {
    if (e.target.closest('a,button,input,summary')) return null;
    setNdc(e); ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(tags.map(t => t.g), true)[0];
    if (!h) return null;
    let o = h.object; while (o && o.userData.index === undefined) o = o.parent;
    return o ? tags[o.userData.index] : null;
  };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch') { ptr.x = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); ptr.y = clamp(e.clientY / innerHeight * 2 - 1, -1, 1); }
    if (drag) {
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, e.clientY - drag.y));
      drag.tag.a = clamp(drag.a0 + dx / PPU / drag.tag.cfg.len / scale, -.42, .42); drag.tag.av = 0;
      drag.tag.yv += (e.clientX - drag.lx) * .02; drag.vx = e.clientX - drag.lx; drag.lx = e.clientX;
      return;
    }
    if (!running || !hero.contains(e.target)) return;
    const t = e.pointerType === 'touch' ? null : hit(e);
    tags.forEach(x => { x.hover = x === t ? 1 : 0; });
    hero.style.cursor = t ? 'grab' : '';
    if (t && ptr.lastX !== null) { const dx = clamp(e.clientX - ptr.lastX, -30, 30); t.av += dx * .0016; t.yv += dx * .012; }
    ptr.lastX = e.clientX;
  }, { passive: true });
  hero.addEventListener('pointerdown', e => {
    const t = e.button === 0 ? hit(e) : null;
    if (!t) return;
    drag = { tag: t, x: e.clientX, y: e.clientY, lx: e.clientX, vx: 0, a0: t.a, moved: 0, at: performance.now() };
    if (e.pointerType !== 'touch') { e.preventDefault(); hero.style.cursor = 'grabbing'; }
  });
  const release = (e, cancelled) => {
    if (!drag) return;
    const d = drag; drag = null; hero.style.cursor = '';
    d.tag.av = clamp(d.vx * .012, -.6, .6);
    if (!cancelled && d.moved < 8 && performance.now() - d.at < 500) location.href = GIS.productUrl(d.tag.p);
  };
  if (matchMedia('(pointer: coarse)').matches) addEventListener('deviceorientation', e => {
    if (e.gamma == null || e.beta == null || drag) return;
    ptr.x = clamp(e.gamma / 22, -1, 1); ptr.y = clamp((e.beta - 45) / 28, -1, 1);
  }, { passive: true });
  addEventListener('pointerup', e => release(e, false));
  addEventListener('pointercancel', e => release(e, true));

  // ---------- simulation ----------
  let T = 0, scrollP = 0;
  function step(dt) {
    T += dt;
    scrollP = clamp(scrollY / Math.max(1, hero.offsetHeight));
    ptr.sx += (ptr.x - ptr.sx) * Math.min(1, dt * 4); ptr.sy += (ptr.y - ptr.sy) * Math.min(1, dt * 4);
    camera.position.set(ptr.sx * .55, -ptr.sy * .35, camZ);
    camera.lookAt(0, 0, 0);
    dust.rotation.set(ptr.sy * .05, Math.sin(T * .11) * .12 + ptr.sx * .1, 0);
    dust.position.y = scrollP * 1.6 + Math.sin(T * .23) * .12;
    cluster.position.set(center.x, center.y - scrollP * .5, 0);
    cluster.scale.setScalar(scale);
    tags.forEach((t, i) => {
      const { cfg, g, string } = t, L = cfg.len;
      if (drag?.tag !== t) {
        t.av += (-(9 / L) * Math.sin(t.a) - .55 * t.av + .012 * Math.sin(T * .9 + i * 2.1)) * dt;
        t.a += t.av * dt;
      }
      t.rv += (-22 * (t.r - t.a * 1.6) - 3.2 * t.rv) * dt; t.r += t.rv * dt;
      const idle = .2 * Math.sin(T * .65 + i * 1.9) + ptr.sx * .22;
      t.yv += (-7 * (t.y - idle) - 2.1 * t.yv) * dt; t.y += t.yv * dt;
      const k = clamp((T - i * .16) / 1.25), drop = (1 - (k ? outBack(k) : 0)) * 7;
      const ax = cfg.pos[0], ay = cfg.pos[1] + L + drop;
      const x = ax + Math.sin(t.a) * L, y = ay - Math.cos(t.a) * L;
      g.position.set(x, y, cfg.pos[2] + scrollP * (i - 1) * .9);
      g.rotation.set(-ptr.sy * .14 - scrollP * .35, t.y + scrollP * (i - 1) * .5, cfg.tilt + t.r);
      const s = g.scale.x + ((t.hover ? 1.06 : 1) - g.scale.x) * Math.min(1, dt * 10); g.scale.setScalar(s);
      const up = 14;                                      // dhaaga: chhed se upar, screen ke bahar tak
      string.scale.y = up;
      string.position.set(x - Math.sin(t.a) * up / 2, y + .14 + Math.cos(t.a) * up / 2, g.position.z - .02);
      string.rotation.z = t.a;
    });
    const halfH = H / PPU / 2, halfW = W / PPU / 2;
    floaters.forEach(f => {
      const k = outCubic(clamp((T - f.delay) / 1.3)), o = f.obj;
      let x, y, z;
      if (f.near) {
        x = center.x + f.at[0] * scale * (k + scrollP * .35); y = center.y + f.at[1] * scale * (k + scrollP * .35); z = f.at[2];
      } else {
        const depth = (camZ - f.z) / camZ;                 // door ki cheez bhi usi screen jagah par dikhe
        x = (f.frac[0] * 2 - 1) * halfW * depth; y = -(f.frac[1] * 2 - 1) * halfH * depth; z = f.z;
        x = x * k; y = y * k + scrollP * 2.2;
      }
      o.position.set(x, y + Math.sin(T * f.speed + f.phase) * f.bob, z);
      if (f.sway) o.rotation.set(f.rot[0] + Math.sin(T * .5 + f.phase) * .12, f.rot[1] + Math.sin(T * .4 + f.phase) * .35, f.rot[2]);
      else o.rotation.set(f.rot[0] + T * f.spin[0], f.rot[1] + T * f.spin[1] + scrollP * 3, f.rot[2] + T * f.spin[2]);
      if (f.near && !f.base) f.base = o.scale.x;
      if (f.base) o.scale.setScalar(f.base * scale * (f.twinkle ? .8 + .3 * Math.sin(T * 2.4 + f.phase) : 1) * (.2 + .8 * k));
    });
  }

  // ---------- loop ----------
  let running = false, visible = true, last = 0, frames = 0, slow = 0;
  const draw = () => renderer.render(scene, camera);
  function tick(now) {
    if (!running) return;
    const dt = Math.min(1 / 30, (now - last) / 1000 || 1 / 60);
    if (frames > 20 && frames < 90) slow += now - last;
    if (++frames === 90 && slow / 69 > 28) {              // kamzor phone: resolution aur door wale coins kam
      dpr = 1; floaters.filter(f => f.far).forEach((f, i) => { if (i % 2) f.obj.visible = false; }); layout();
    }
    last = now; step(dt); draw();
    requestAnimationFrame(tick);
  }
  const sync = () => {
    const want = visible && !document.hidden && !reduce && !still;
    if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
    else if (!want) running = false;
  };
  const settle = seconds => { for (let i = 0; i < seconds * 60; i++) step(1 / 60); draw(); };

  layout();
  new ResizeObserver(() => { layout(); if (!running) settle(still ? 0 : 4); }).observe(hero);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(hero);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('gis-locale', () => {
    tags.forEach(t => { const m = t.g.userData.face.material; m.map.dispose(); m.map = tagFace(faceData(t.p), t.cfg.dark); });
    if (!running) draw();
  });
  if (reduce) settle(5); else { step(0); draw(); }        // reduced motion: ek theheri hui 3D photo
  hero.classList.add('has-3d');
  if (still) window.__hero = { frame: s => settle(s), tags: () => tags.map(t => { const v = t.g.position.clone().add(new THREE.Vector3(0, -1, 0)).multiplyScalar(scale).add(cluster.position).project(camera); const r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }) };
  sync();
}

const start = () => { init().catch(e => { console.warn('[3d]', e); fallback(); }); initViewer(); initMail(); };
if (still) start();
else if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 1200 });
else setTimeout(start, 200);
