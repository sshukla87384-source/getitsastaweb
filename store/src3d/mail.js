// Contact page ka live 3D lifafa: aap jo likhte ho woh chitthi par dikhta hai; Send par lifafa band
// hokar paper plane ban jaata hai aur ud jaata hai. hero.js isi bundle mein initMail() bulata hai.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { coin, sparkle, canvasTex, mat, mesh, extrude, FONT_D, FONT_B, C } from './models.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outBack = t => 1 + 2.6 * Math.pow(t - 1, 3) + 1.6 * Math.pow(t - 1, 2);
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };

const W = 3.5, H = 2.25;                       // lifafa
const LW = 3.08, LH = 2.02;                    // chitthi

function tri(points, material, z) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const m = extrude(s, .014, .006, material);
  m.position.z = z;
  return m;
}

function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width <= maxW) { line = test; continue; }
      if (line) out.push(line);
      line = word;
      while (g.measureText(line).width > maxW && line.length > 1) {
        let i = line.length - 1;
        while (i > 1 && g.measureText(line.slice(0, i)).width > maxW) i--;
        out.push(line.slice(0, i)); line = line.slice(i);
      }
    }
    out.push(line);
  }
  return out;
}

const PX = 1024, PY = Math.round(1024 * LH / LW);
function paintLetter(g, data) {
  g.clearRect(0, 0, PX, PY);
  g.fillStyle = '#fffdf8'; g.fillRect(0, 0, PX, PY);
  const bar = g.createLinearGradient(0, 0, PX, 0); bar.addColorStop(0, '#5a2df4'); bar.addColorStop(1, '#9d7bff');
  g.fillStyle = bar; g.fillRect(0, 0, PX, 18);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = '#5a2df4'; g.font = `800 50px ${FONT_D}`; g.fillText('To: Get It Sasta', 52, 100);
  // topic ki lal mohar
  if (data.topic) {
    g.save(); g.translate(PX - 190, 92); g.rotate(-.12);
    g.strokeStyle = 'rgba(242,56,90,.85)'; g.lineWidth = 6; g.font = `800 34px ${FONT_D}`;
    const label = data.topic.toUpperCase(), tw = Math.min(300, g.measureText(label).width);
    g.strokeRect(-tw / 2 - 18, -40, tw + 36, 58);
    g.fillStyle = '#f2385a'; g.textAlign = 'center'; g.fillText(label, 0, 2, 300);
    g.restore();
  }
  g.fillStyle = '#6b6488'; g.font = `600 36px ${FONT_B}`; g.fillText(`From: ${data.name || '…'}`, 52, 160, PX - 104);
  g.strokeStyle = '#ebe6fa'; g.lineWidth = 3;
  const top = 236, step = 60, rows = Math.floor((PY - top - 20) / step) + 1;
  for (let i = 0; i < rows; i++) { const y = top + i * step + 14; g.beginPath(); g.moveTo(52, y); g.lineTo(PX - 52, y); g.stroke(); }
  if (!data.message) {
    g.fillStyle = '#a49ec0'; g.font = `600 40px ${FONT_B}`;
    g.fillText('Type your message — it appears here', 52, top);
    return;
  }
  g.fillStyle = '#1b1240'; g.font = `500 40px ${FONT_B}`;
  const lines = wrapLines(g, data.message, PX - 110).slice(-rows);
  lines.forEach((l, i) => g.fillText(l, 52, top + i * step));
  const last = lines[lines.length - 1] || '';
  g.fillStyle = '#5a2df4'; g.fillRect(56 + g.measureText(last).width, top + (lines.length - 1) * step - 34, 5, 42);
}

export function initMail() {
  const box = document.querySelector('#mail3d');
  if (!box || !window.WebGL2RenderingContext) return;
  const form = document.querySelector('#contactForm');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const still = !!window.__GIS_STILL;
  build().catch(e => console.warn('[3d]', e));

  async function build() {
    await Promise.all([`800 50px ${FONT_D}`, `800 34px ${FONT_D}`, `600 40px ${FONT_B}`, `500 40px ${FONT_B}`, `800 150px ${FONT_B}`].map(f => document.fonts.load(f, 'A₹अ')));
    const canvas = document.createElement('canvas');
    canvas.className = 'mail-gl'; canvas.setAttribute('aria-hidden', 'true');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .62; pmrem.dispose();
    const key = new THREE.DirectionalLight(0xfff1dd, 1.7); key.position.set(-3.5, 6, 6); key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -.0004; key.shadow.normalBias = .025;
    const rim = new THREE.DirectionalLight(0x9a7bff, 2.2); rim.position.set(5, 2, -4);
    const fill = new THREE.DirectionalLight(0xffc56b, .45); fill.position.set(4, -1, 3);
    scene.add(key, rim, fill);
    const camera = new THREE.PerspectiveCamera(30, 1.4, .1, 80);

    // ---------- lifafa ----------
    const paper = mat(0xf2efff, { roughness: .5, clearcoat: .35 }), paperB = mat(0xe4ddff, { roughness: .52, clearcoat: .3 });
    const paperC = mat(0xfaf8ff, { roughness: .48, clearcoat: .35 }), liner = mat(C.violet, { roughness: .42 });
    const env = new THREE.Group(); scene.add(env);
    env.add(tri([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], paperB, -.09));
    env.add(tri([[-W / 2 + .08, -H / 2 + .08], [W / 2 - .08, -H / 2 + .08], [W / 2 - .08, H / 2 - .04], [-W / 2 + .08, H / 2 - .04]], liner, -.074));
    env.add(tri([[-W / 2, -H / 2], [-W / 2, H / 2 - .06], [-.02, -.1]], paper, .05));
    env.add(tri([[W / 2, -H / 2], [.02, -.1], [W / 2, H / 2 - .06]], paper, .05));
    env.add(tri([[-W / 2, -H / 2], [W / 2, -H / 2], [0, .08]], paperC, .068));

    // upar wala flap: bahar cream, andar violet
    const hinge = new THREE.Group(); hinge.position.set(0, H / 2, .1); env.add(hinge);
    const flapShape = new THREE.Shape();
    flapShape.moveTo(-W / 2, 0); flapShape.lineTo(W / 2, 0); flapShape.lineTo(.14, -H * .6 + .08);
    flapShape.quadraticCurveTo(0, -H * .6 - .02, -.14, -H * .6 + .08); flapShape.lineTo(-W / 2, 0);
    const flapGeo = new THREE.ShapeGeometry(flapShape, 16);
    const flapOut = new THREE.Mesh(flapGeo, mat(0xf6f3ff, { roughness: .48, clearcoat: .35 }));
    const flapIn = new THREE.Mesh(flapGeo, mat(C.violetL, { roughness: .45, side: THREE.BackSide }));
    flapOut.position.z = .006; flapIn.position.z = -.006; flapOut.castShadow = flapIn.castShadow = true;
    hinge.add(flapOut, flapIn);
    const seal = coin(.3); seal.position.set(0, -H * .6 + .14, .07); seal.scale.setScalar(.001); hinge.add(seal);

    // ---------- chitthi ----------
    const letter = new THREE.Group(); env.add(letter);
    const tex = canvasTex(PX, PY, () => {});
    const face = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.z = .012;
    const sheet = mesh(new THREE.BoxGeometry(LW, LH, .018), mat(0xfffdf8, { roughness: .6, clearcoat: 0 }));
    letter.add(sheet, face);

    // ---------- paper plane ----------
    const planeGeo = new THREE.BufferGeometry();
    const N = [1.25, 0, 0], L = [-.95, .08, .82], R = [-.95, .08, -.82], Cc = [-.72, .02, 0], K = [-.8, -.42, 0];
    planeGeo.setAttribute('position', new THREE.Float32BufferAttribute([...N, ...L, ...Cc, ...N, ...Cc, ...R, ...N, ...Cc, ...K], 3));
    planeGeo.computeVertexNormals();
    const plane = new THREE.Group();
    const wing = new THREE.Mesh(planeGeo, mat(0xf6f3ff, { side: THREE.DoubleSide, flatShading: true, roughness: .45 }));
    wing.castShadow = true; plane.add(wing);
    const stripe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([.55, .03, .06, -.9, .1, .55, -.9, .1, .36], 3)), mat(C.violet, { side: THREE.DoubleSide, flatShading: true }));
    stripe.geometry.computeVertexNormals(); plane.add(stripe);
    plane.visible = false; scene.add(plane);

    const trail = Array.from({ length: 28 }, (_, i) => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), new THREE.MeshBasicMaterial({ color: i % 3 ? C.sasta : C.violetL, transparent: true, toneMapped: false }));
      d.visible = false; d.userData.life = 0; scene.add(d); return d;
    });
    const burst = Array.from({ length: 12 }, (_, i) => {
      const o = i % 3 === 2 ? sparkle(.13, i % 2 ? C.white : C.sasta) : coin(.16);
      o.visible = false; scene.add(o); return { o, v: new THREE.Vector3(), life: 0 };
    });

    const blob = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.7), new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      map: canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(8,3,30,.6)'); r.addColorStop(.6, 'rgba(8,3,30,.2)'); r.addColorStop(1, 'rgba(8,3,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }),
    }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = -H / 2 - .35; scene.add(blob);

    const floaters = [];
    [[-2.55, 1.35, -.6, .27, '₹'], [2.6, -.55, .2, .3, '₹'], [2.35, 1.85, -1.4, .2, '₹'], [-2.45, -.85, .4, .18, '$']].forEach(([x, y, z, r, s], i) => {
      const o = coin(r, s); o.position.set(x, y, z); scene.add(o); floaters.push({ o, y, spin: .9 + i * .25, phase: i * 1.6 });
    });
    [[-2.1, 2.05, .1, .2, C.white], [2.15, .75, .5, .15, C.sasta], [-2.75, .25, -.4, .13, C.violetL]].forEach(([x, y, z, s, c], i) => {
      const o = sparkle(s, c); o.position.set(x, y, z); scene.add(o); floaters.push({ o, y, spin: .6, phase: i * 2.1, twinkle: true });
    });

    // ---------- state ----------
    const data = { name: '', message: '', topic: '' };
    const S = { T: 0, mode: 'write', t: 0, rise: .2, riseTo: .2, open: 1, sealK: 0, shake: 0, yawOff: 0, vel: 0, px: 0, py: 0, drag: null, running: false, visible: true, last: 0, flown: false, emit: 0 };

    const read = () => {
      if (!form) return;
      data.name = (form.elements.name?.value || '').trim().slice(0, 40);
      data.message = (form.elements.message?.value || '').slice(0, 2000);
      const t = form.querySelector('input[name=topic]:checked');
      data.topic = t ? t.dataset.label || t.value : '';
      S.riseTo = data.message ? clamp(.36 + data.message.length / 150, .36, 1) : data.name ? .3 : .2;
    };
    let queued = false;
    const repaint = () => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; read(); paintLetter(tex.image.getContext('2d'), data); tex.needsUpdate = true; if (!S.running) { S.rise = S.riseTo; pose(); draw(); } });
    };
    form?.addEventListener('input', repaint);
    form?.addEventListener('change', repaint);

    function mode(m) {
      S.mode = m; S.t = 0;
      if (m === 'write') { env.visible = true; plane.visible = false; }
      if (m === 'fly') { S.flown = false; fire(); }
    }
    document.addEventListener('gis-mail', e => {
      const type = e.detail?.type;
      if (type === 'send') mode('seal');
      else if (type === 'sent') mode('fly');
      else if (type === 'error') { mode('write'); S.shake = 1; }
      else if (type === 'reset') { mode('drop'); env.visible = true; plane.visible = false; S.open = 1; S.sealK = 0; repaint(); }
      if (reduce || still) {
        if (type === 'send') { S.open = 0; S.sealK = 1; S.rise = 0; }
        if (type === 'sent') { env.visible = false; document.dispatchEvent(new CustomEvent('gis-mail-flown')); }
        if (type === 'error' || type === 'reset') { S.open = 1; S.sealK = 0; }
      }
      if (!S.running) { pose(); draw(); }
    });

    function fire() {
      burst.forEach((b, i) => {
        const a = (i / burst.length) * Math.PI * 2;
        b.o.position.set(Math.cos(a) * .4, .2 + Math.sin(a) * .3, .3);
        b.v.set(Math.cos(a) * (2 + (i % 3)), Math.sin(a) * 2 + 2.2, (i % 2 ? 1 : -.4));
        b.life = 1; b.o.visible = true;
      });
    }

    // paper plane ka raasta
    const path = new THREE.CubicBezierCurve3(new THREE.Vector3(0, .15, .2), new THREE.Vector3(-.4, -.5, 2.2), new THREE.Vector3(1.4, 1.2, 2), new THREE.Vector3(6.8, 3.4, -3));
    const fwd = new THREE.Vector3(1, 0, 0), tan = new THREE.Vector3();

    function step(dt) {
      S.T += dt; S.t += dt;
      if (!S.drag) { S.yawOff += S.vel * dt * 60; S.vel *= Math.pow(.9, dt * 60); S.yawOff *= Math.pow(.95, dt * 60); }
      S.shake = Math.max(0, S.shake - dt * 1.6);
      if (S.mode === 'write') {
        S.rise += (S.riseTo - S.rise) * Math.min(1, dt * 6);
        S.open += (1 - S.open) * Math.min(1, dt * 5);
        S.sealK = Math.max(0, S.sealK - dt * 4);
      } else if (S.mode === 'seal') {
        S.rise = Math.max(0, S.rise - dt * 2.4);
        S.open = 1 - ease(clamp((S.t - .34) / .46));
        S.sealK = clamp((S.t - .8) / .35);
      } else if (S.mode === 'fly') {
        S.open = Math.max(0, S.open - dt * 6); S.rise = Math.max(0, S.rise - dt * 6); S.sealK = 1;
        const morph = clamp(S.t / .42);
        env.visible = morph < 1;
        plane.visible = S.t > .2 && S.t < 2.1;
        const u = ease(clamp((S.t - .34) / 1.5));
        path.getPoint(u, plane.position);
        path.getTangent(Math.min(.999, u + .001), tan).normalize();
        plane.quaternion.setFromUnitVectors(fwd, tan);
        plane.rotateX(Math.sin(S.t * 5) * .25 + .25);
        plane.scale.setScalar(Math.max(.001, outBack(clamp((S.t - .2) / .4)) * lerp(1, .55, u)));
        S.emit += dt;
        while (S.emit > .045) {
          S.emit -= .045;
          const d = trail.find(x => x.userData.life <= 0);
          if (d && plane.visible && u > .02) { d.position.copy(plane.position).addScaledVector(tan, -.9 * plane.scale.x); d.userData.life = 1; d.visible = true; }
        }
        if (S.t > 1.75 && !S.flown) { S.flown = true; document.dispatchEvent(new CustomEvent('gis-mail-flown')); }
        if (S.t > 2.6) mode('gone');
      } else if (S.mode === 'drop' && S.t > .9) mode('write');
      trail.forEach(d => { if (d.userData.life > 0) { d.userData.life -= dt * 1.5; d.material.opacity = Math.max(0, d.userData.life); d.scale.setScalar(.4 + d.userData.life); d.visible = d.userData.life > 0; } });
      burst.forEach(b => {
        if (b.life <= 0) return;
        b.life -= dt * .75; b.v.y -= 6 * dt;
        b.o.position.addScaledVector(b.v, dt); b.o.rotation.x += dt * 6; b.o.rotation.y += dt * 4;
        b.o.visible = b.life > 0;
      });
      pose();
    }

    function pose() {
      const t = S.T, idle = reduce || still ? 0 : 1;
      let y = Math.sin(t * 1.2) * .07 * idle - .28, sc = 1, spin = 0;
      if (S.mode === 'drop') { const k = clamp(S.t / .9); y += (1 - outBack(k)) * 4.2; }
      if (S.mode === 'fly') { const m = clamp(S.t / .42); sc = 1 - ease(m); spin = ease(m) * Math.PI * 1.5; y += m * .4; }
      if (S.mode === 'gone') sc = 0;
      env.position.set(Math.sin(t * 40) * .09 * S.shake, y, 0);
      env.rotation.set(-.05 + S.py * .12, -.26 + Math.sin(t * .55) * .12 * idle + S.px * .26 + S.yawOff + spin, Math.sin(t * .8) * .025 * idle);
      env.scale.setScalar(Math.max(.001, sc));
      blob.material.opacity = sc;
      letter.position.set(0, lerp(-.11, 1.02, S.rise), -.012);
      hinge.rotation.x = -Math.PI * clamp(S.open);
      hinge.position.z = lerp(.1, -.11, smooth(.55, 1, S.open));
      seal.scale.setScalar(Math.max(.001, .3 * outBack(S.sealK) * (S.sealK > 0 ? 1 : 0)));
      floaters.forEach(f => {
        f.o.position.y = f.y + Math.sin(t * 1.1 + f.phase) * .12 * idle;
        f.o.rotation.y = t * f.spin * idle + S.px;
        if (f.twinkle) f.o.scale.setScalar(.8 + .3 * Math.sin(t * 2.6 + f.phase) * idle);
      });
    }

    function resize() {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth <= 860 ? 1.7 : 2));
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / r.height;
      const d = 9 * Math.max(1, 1.34 / camera.aspect);   // patle box mein camera door
      camera.position.set(0, 1.25, d); camera.lookAt(0, .42, 0);
      camera.updateProjectionMatrix();
    }
    const draw = () => renderer.render(scene, camera);
    function tick(now) {
      if (!S.running) return;
      const dt = Math.min(1 / 30, (now - S.last) / 1000 || 1 / 60);
      S.last = now; step(dt); draw(); requestAnimationFrame(tick);
    }
    function sync() {
      const want = S.visible && !document.hidden && !reduce && !still && canvas.isConnected;
      if (want && !S.running) { S.running = true; S.last = performance.now(); requestAnimationFrame(tick); }
      else if (!want) S.running = false;
    }

    // ghumao: khींचो, chhodo to wapas
    canvas.addEventListener('pointerdown', e => { if (e.button) return; S.drag = e.clientX; S.vel = 0; canvas.setPointerCapture?.(e.pointerId); canvas.classList.add('grabbing'); });
    canvas.addEventListener('pointermove', e => { if (S.drag === null) return; const dx = e.clientX - S.drag; S.drag = e.clientX; S.yawOff = clamp(S.yawOff + dx * .01, -1.3, 1.3); S.vel = dx * .006; if (!S.running) { pose(); draw(); } });
    const end = () => { S.drag = null; canvas.classList.remove('grabbing'); };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    if (matchMedia('(pointer:fine)').matches && !reduce) window.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      S.px = clamp((e.clientX - (r.left + r.width / 2)) / innerWidth * 1.6, -1, 1);
      S.py = clamp((e.clientY - (r.top + r.height / 2)) / innerHeight * 1.6, -1, 1);
    }, { passive: true });

    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); S.running = false; box.classList.remove('has-3d'); canvas.remove(); });
    box.append(canvas);
    read(); paintLetter(tex.image.getContext('2d'), data); tex.needsUpdate = true;
    S.rise = S.riseTo;
    resize(); pose(); draw();
    box.classList.add('has-3d');
    new IntersectionObserver(([e]) => { S.visible = e.isIntersecting; sync(); }).observe(canvas);
    new ResizeObserver(() => { resize(); draw(); }).observe(canvas);
    document.addEventListener('visibilitychange', sync);
    sync();
    if (still) window.__mail = { frame: s => { for (let i = 0; i < Math.round(s * 60); i++) step(1 / 60); draw(); }, mode: () => S.mode, state: () => ({ rise: S.rise, open: S.open }) };
  }
}
