// Product artwork ka "photo studio": models.js ke har model ki transparent photo banata hai.
// render.py ise headless Chrome mein chalata hai. Website par ye file load nahi hoti.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MODELS, priceTag, tagFace, coin, sparkle, headphones, clapperSmall, paletteSmall, C, FONT_D, FONT_B, canvasTex, rrPath } from './models.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const env = pmrem.fromScene(new RoomEnvironment(), .04).texture;

function stage() {
  const scene = new THREE.Scene();
  scene.environment = env; scene.environmentIntensity = .62;
  const key = new THREE.DirectionalLight(0xfff1dd, 1.9); key.position.set(-3.5, 6, 6); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.bias = -.0004; key.shadow.normalBias = .025;
  const rim = new THREE.DirectionalLight(0x9a7bff, 2.4); rim.position.set(5, 2, -4);
  const fill = new THREE.DirectionalLight(0xffc56b, .5); fill.position.set(4, -1, 3);
  scene.add(key, rim, fill);
  return scene;
}

function shadowBlob() {
  const tex = canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(10,4,34,.5)'); r.addColorStop(.55, 'rgba(10,4,34,.22)'); r.addColorStop(1, 'rgba(10,4,34,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

window.renderArt = (name, w, h) => {
  const scene = stage(), obj = MODELS[name](), holder = new THREE.Group();
  holder.add(obj); scene.add(holder);
  const bb = new THREE.Box3().setFromObject(holder), size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
  const k = Math.min(4.7 / size.x, 3.35 / size.y);
  obj.position.sub(mid); holder.scale.setScalar(k); holder.position.y = .12;
  const blob = shadowBlob(); blob.scale.set(Math.min(size.x * k, 4.6) * .95, 2.2, 1); blob.position.y = -size.y * k / 2 - .14; scene.add(blob);
  const cam = new THREE.PerspectiveCamera(27, w / h, .1, 60); cam.position.set(0, 1.5, 9.2); cam.lookAt(0, 0, 0);
  renderer.setSize(w, h, false); renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
};

// WhatsApp / social share wali photo (1200x630)
window.renderOg = async (w, h, logo) => {
  const scene = stage(), root = new THREE.Group(); scene.add(root);
  const tags = [
    { d: { name: 'CapCut Pro', price: '₹469', mrp: '₹599', plan: '1 Month', off: 22 }, color: C.white, dark: false, p: [.5, 1.68, -.9], r: -.13 },
    { d: { name: 'ChatGPT Plus', price: '₹1,559', mrp: '₹1,999', plan: '1 Month', off: 22 }, color: C.violet, dark: true, p: [3.95, 2.42, -.25], r: .1 },
    { d: { name: 'Canva Pro', price: '₹389', mrp: '₹499', plan: '1 Month', off: 22 }, color: C.sasta, dark: false, p: [2.2, .02, .75], r: .04 },
  ];
  for (const t of tags) { const m = priceTag({ color: t.color, face: tagFace(t.d, t.dark) }); m.position.set(...t.p); m.rotation.set(0, -.2, t.r); root.add(m); }
  [[.1, -1.9, .4, .5], [4.6, -1.5, .6, .55], [-.6, 2.5, -1.5, .4], [4.9, .9, -1, .34], [.8, 2.75, -2, .3]].forEach(([x, y, z, r], i) => { const c = coin(r); c.position.set(x, y, z); c.rotation.set(i * .4, i * .7 - 1.4, i * .25); root.add(c); });
  const hp = headphones(); hp.scale.setScalar(.34); hp.position.set(5.0, 2.35, -1.5); root.add(hp);
  const cl = clapperSmall(); cl.scale.setScalar(.3); cl.position.set(.35, -1.75, -.5); root.add(cl);
  const pl = paletteSmall(); pl.scale.setScalar(.32); pl.position.set(4.75, -.45, -1.2); root.add(pl);
  [[-1.05, .7, .3, .2], [3.9, -2.2, .5, .26], [1.9, 2.7, -1, .18]].forEach(([x, y, z, s]) => { const sp = sparkle(s, C.white); sp.position.set(x, y, z); root.add(sp); });
  const cam = new THREE.PerspectiveCamera(30, w / h, .1, 60); cam.position.set(0, 0, 11.2); cam.lookAt(0, 0, 0);
  renderer.setSize(w, h, false); renderer.render(scene, cam);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'), s = w / 1200;
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#120a32'); bg.addColorStop(1, '#2a1670'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w * .74, h * .45, 0, w * .74, h * .45, w * .42); glow.addColorStop(0, 'rgba(255,210,63,.34)'); glow.addColorStop(1, 'rgba(255,210,63,0)'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.drawImage(renderer.domElement, 0, 0);
  g.scale(s, s);
  g.fillStyle = '#f6f3ff'; g.font = `800 62px ${FONT_D}`; g.fillText('Premium', 66, 222); g.fillText('tools.', 66, 298);
  g.fillStyle = '#ffd23f'; rrPath(g, 60, 322, 300, 92, 18); g.fill(); g.fillStyle = '#2b1d00'; g.fillText('Sasta', 76, 390);
  g.fillStyle = '#f6f3ff'; g.fillText('price.', 66, 484);
  let tx = 66;
  if (logo) {
    const im = new Image();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logo.replace('<svg ', '<svg width="256" height="256" '));
    await im.decode(); g.drawImage(im, 62, 56, 66, 66); tx = 142;
  }
  g.font = `700 30px ${FONT_D}`; g.fillText('get it sasta', tx, 100);
  g.font = `600 28px ${FONT_B}`; g.fillStyle = '#c9c2ec'; g.fillText('getitsasta.com  •  Official offers  •  UPI', 66, 562);
  return out.toDataURL('image/png');
};

window.studioReady = Promise.all([`800 40px ${FONT_D}`, `700 40px ${FONT_D}`, `700 40px ${FONT_B}`, `600 40px ${FONT_B}`, `800 40px ${FONT_B}`].map(f => document.fonts.load(f, 'A₹%')));
