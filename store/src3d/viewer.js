// Product page ka live 3D: product ka model ungli / mouse se ghumao. Photo upload ho to photo hi dikhti hai.
// hero.js isi bundle mein initViewer() bulata hai.
/* global GIS */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MODELS, coin, sparkle, canvasTex, FONT_D, FONT_B, C } from './models.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const outBack = t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

export function initViewer() {
  const root = document.querySelector('#product');
  if (!root || !window.WebGL2RenderingContext || typeof GIS === 'undefined') return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const still = !!window.__GIS_STILL;

  let v = null, pending = null, failed = false;

  async function build() {
    await Promise.all([`700 40px ${FONT_D}`, `800 40px ${FONT_D}`, `700 40px ${FONT_B}`, `600 40px ${FONT_B}`].map(f => document.fonts.load(f, 'A₹%')));
    const canvas = document.createElement('canvas');
    canvas.className = 'pd-gl'; canvas.setAttribute('aria-hidden', 'true');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .62; pmrem.dispose();
    const key = new THREE.DirectionalLight(0xfff1dd, 1.9); key.position.set(-3.5, 6, 6); key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -.0004; key.shadow.normalBias = .025;
    const rim = new THREE.DirectionalLight(0x9a7bff, 2.4); rim.position.set(5, 2, -4);
    const fill = new THREE.DirectionalLight(0xffc56b, .5); fill.position.set(4, -1, 3);
    scene.add(key, rim, fill);
    const camera = new THREE.PerspectiveCamera(27, 4 / 3, .1, 60); camera.position.set(0, 1.5, 9.2); camera.lookAt(0, 0, 0);

    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      map: canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(10,4,34,.55)'); r.addColorStop(.55, 'rgba(10,4,34,.22)'); r.addColorStop(1, 'rgba(10,4,34,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }),
    }));
    blob.rotation.x = -Math.PI / 2; scene.add(blob);

    // ₹ coins aur sparkles jo model ke aas-paas tairte hain
    const floaters = [];
    [[-2.45, 1.15, -.8, .3], [2.55, -.95, .3, .34], [2.35, 1.35, -1.2, .22], [-2.3, -1.15, .5, .2]].forEach(([x, y, z, r], i) => {
      const o = coin(r, i === 2 ? '$' : '₹'); o.position.set(x, y, z); scene.add(o);
      floaters.push({ o, y, spin: .8 + i * .3, phase: i * 1.7 });
    });
    [[-1.9, 1.75, .2, .22, C.white], [2.05, .55, .6, .16, C.sasta], [-2.7, .05, -.5, .14, C.violetL]].forEach(([x, y, z, s, c], i) => {
      const o = sparkle(s, c); o.position.set(x, y, z); scene.add(o);
      floaters.push({ o, y, spin: .6, phase: i * 2.3, twinkle: true });
    });

    const spin = new THREE.Group(); scene.add(spin);
    const state = { canvas, renderer, scene, camera, spin, blob, floaters, name: '', T: 0, born: 0, yaw: 0, pitch: 0, vel: 0, drag: null, running: false, visible: true, last: 0, w: 0, h: 0 };
    attachInput(state);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); failed = true; state.running = false; canvas.closest('.pd-media')?.classList.remove('has-3d'); canvas.remove(); });
    new IntersectionObserver(([e]) => { state.visible = e.isIntersecting; sync(); }).observe(canvas);
    new ResizeObserver(() => { resize(); draw(); }).observe(canvas);
    document.addEventListener('visibilitychange', sync);
    return state;
  }

  function setModel(name) {
    if (v.name === name) return;
    v.spin.clear();
    const obj = (MODELS[name] || MODELS.gift)(), holder = new THREE.Group();
    holder.add(obj);
    const bb = new THREE.Box3().setFromObject(holder), size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
    const k = Math.min(4.2 / Math.max(size.x, size.z * .9), 3.1 / size.y);
    obj.position.sub(mid); holder.scale.setScalar(k); holder.position.y = .12;
    v.spin.add(holder);
    v.blob.scale.set(Math.min(size.x * k, 4.4) * .95, 2.1, 1); v.blob.position.y = -size.y * k / 2 - .14;
    v.name = name; v.born = v.T; v.yaw = reduce || still ? 0 : -2.2; v.vel = 0;
  }

  function attachInput(s) {
    const c = s.canvas;
    c.addEventListener('pointerdown', e => {
      if (e.button) return;
      s.drag = { x: e.clientX, y: e.clientY, moved: 0 }; s.vel = 0; c.setPointerCapture?.(e.pointerId); c.classList.add('grabbing');
    });
    c.addEventListener('pointermove', e => {
      if (!s.drag) return;
      const dx = e.clientX - s.drag.x, dy = e.clientY - s.drag.y;
      s.drag.x = e.clientX; s.drag.y = e.clientY; s.drag.moved += Math.abs(dx) + Math.abs(dy);
      s.yaw += dx * .012; s.vel = dx * .012; s.pitch = clamp(s.pitch + dy * .006, -.55, .55);
      if (s.drag.moved > 12) c.closest('.pd-media')?.classList.add('spun');
      if (!s.running) { pose(0); draw(); }
    });
    const end = () => {
      if (!s.drag) return;
      if (s.drag.moved < 8) { s.vel = .32; c.closest('.pd-media')?.classList.add('spun'); }   // tap = ek chakkar
      s.drag = null; c.classList.remove('grabbing');
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  }

  function step(dt) {
    v.T += dt;
    if (!v.drag) {
      v.yaw += v.vel * dt * 60; v.vel *= Math.pow(.93, dt * 60);
      if (Math.abs(v.vel) < .04) {                        // dheere se saamne aa jao, halka jhoomte hue
        const turn = Math.round(v.yaw / (Math.PI * 2)) * Math.PI * 2;
        v.yaw += (turn + Math.sin(v.T * .55) * .42 - v.yaw) * Math.min(1, dt * 1.8);
        v.pitch += (0 - v.pitch) * Math.min(1, dt * 2);
      }
    }
    pose(dt);
  }
  function pose() {
    const age = clamp((v.T - v.born) / .9, 0, 1), k = reduce || still ? 1 : outBack(age);
    v.spin.rotation.set(v.pitch, v.yaw, 0, 'XYZ');
    v.spin.scale.setScalar(Math.max(.01, k));
    v.spin.position.y = reduce ? 0 : Math.sin(v.T * 1.3) * .07;
    v.floaters.forEach(f => {
      f.o.position.y = f.y + (reduce ? 0 : Math.sin(v.T * 1.1 + f.phase) * .12);
      f.o.rotation.y = v.T * f.spin + v.yaw * .6;
      if (f.twinkle) f.o.scale.setScalar(.8 + .3 * Math.sin(v.T * 2.6 + f.phase));
    });
  }

  function resize() {
    const r = v.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    v.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth <= 860 ? 1.7 : 2));
    v.renderer.setSize(r.width, r.height, false);
    v.camera.aspect = r.width / r.height; v.camera.updateProjectionMatrix();
  }
  const draw = () => v && v.renderer.render(v.scene, v.camera);
  function tick(now) {
    if (!v.running) return;
    const dt = Math.min(1 / 30, (now - v.last) / 1000 || 1 / 60);
    v.last = now; step(dt); draw(); requestAnimationFrame(tick);
  }
  function sync() {
    if (!v) return;
    const want = v.visible && !document.hidden && !reduce && !still && v.canvas.isConnected;
    if (want && !v.running) { v.running = true; v.last = performance.now(); requestAnimationFrame(tick); }
    else if (!want) v.running = false;
  }

  async function attach() {
    const box = root.querySelector('.pd-media[data-model]');
    if (!box || failed) { if (v) v.running = false; return; }
    try {
      v ||= await (pending ||= build());
    } catch (e) { failed = true; console.warn('[3d]', e); return; }
    const now = root.querySelector('.pd-media[data-model]');       // build ke beech page dobara bana ho sakta hai
    if (!now) return;
    if (v.canvas.parentElement !== now) {
      now.querySelector('.cover').append(v.canvas);
      now.insertAdjacentHTML('beforeend', `<span class="pd-hint" aria-hidden="true">↻ ${GIS.esc(GIS.t('drag_3d'))}</span>`);
    }
    setModel(now.dataset.model);
    resize(); pose(); draw();
    now.classList.add('has-3d');
    sync();
    if (still) window.__viewer = { frame: s => { for (let i = 0; i < s * 60; i++) step(1 / 60); draw(); }, yaw: () => v.yaw };
  }

  document.addEventListener('gis-pd', attach);
  attach();
}
