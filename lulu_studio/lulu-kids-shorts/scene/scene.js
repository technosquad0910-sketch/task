// Lulu kids' Shorts — deterministic 3D scene: window.renderAt(t) draws the frame at time t (s).
// Reads /work/timing.json (from voice.py + music_mix.py) and /work/song.json (the song spec).
import * as THREE from 'three';
const T = await (await fetch('/work/timing.json')).json();
const SONG = await (await fetch('/work/song.json')).json();
const BEAT = T.beat, INTRO = T.introBeats * BEAT;

// ---------------------------------------------------------------- setup
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1080, 1920, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1080 / 1920, 0.1, 400);

// ---------------------------------------------------------------- theme (place) — song.json "scene": meadow | night | beach
const THEME = ['meadow', 'night', 'beach', 'jungle'].includes(SONG.scene) ? SONG.scene : 'meadow';
const TH = {
  meadow: { sky: ['#3fa9ff', '#8fd6ff', '#e8f8ff'], fog: '#cfefff', hemi: ['#ffffff', '#7cc46a', 1.6], key: ['#fff3d6', 2.6], ground: '#6fd16a',
            hills: ['#5cc25c', '#64c96a', '#7fd67a'], leaves: ['#3fb44a', '#4fc955', '#37a443'] },
  night:  { sky: ['#0b1240', '#26246b', '#5a3f8f'], fog: '#2a2a66', hemi: ['#9fb4ff', '#1c2a4a', 1.25], key: ['#d6deff', 1.7], ground: '#2f6a52',
            hills: ['#24524a', '#2b5c52', '#346a5c'], leaves: ['#2f7d5c', '#3a8f6a', '#2a6e52'] },
  beach:  { sky: ['#2fb3ff', '#7fd8ff', '#dff7ff'], fog: '#d8f4ff', hemi: ['#ffffff', '#f2d49a', 1.6], key: ['#fff0d0', 2.7], ground: '#f3d9a0',
            hills: ['#efcf8f', '#f5dca8', '#ead095'], leaves: ['#3fb44a', '#55c95a', '#2f9e45'] },
  jungle: { sky: ['#4fb0ff', '#a6dcff', '#ffe9c2'], fog: '#e9f1d2', hemi: ['#ffffff', '#6aa84f', 1.6], key: ['#fff0c8', 2.6], ground: '#7cc35a',
            hills: ['#5a9e48', '#6aaa52', '#7fb85e'], leaves: ['#3c9a3f', '#4fb04a', '#2f8a3a'] },
}[THEME];
{
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, TH.sky[0]); gr.addColorStop(0.55, TH.sky[1]); gr.addColorStop(1, TH.sky[2]);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  scene.background = tx;
}
scene.fog = new THREE.Fog(TH.fog, 60, 160);
scene.add(new THREE.HemisphereLight(TH.hemi[0], TH.hemi[1], TH.hemi[2]));
const sunL = new THREE.DirectionalLight(TH.key[0], TH.key[1]);
sunL.position.set(12, 22, 14); sunL.castShadow = true;
sunL.shadow.mapSize.set(2048, 2048);
Object.assign(sunL.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
sunL.shadow.radius = 4; sunL.shadow.bias = -0.0005;
scene.add(sunL);
if (THEME === 'night') { const fill = new THREE.PointLight('#ffd9a0', 30, 14, 1.5); fill.position.set(-2, 4.5, 6); scene.add(fill); }

const SPEAKERS_USED = new Set((SONG.lines || []).map((l) => l.who || 'lulu'));
const DUO = SPEAKERS_USED.has('bobo') || SPEAKERS_USED.has('both');
const ANIMAL_KINDS = ['cow', 'duck', 'pig', 'sheep'], FRUIT_KINDS = ['banana', 'orange', 'strawberry', 'pear'], DINO_KINDS = ['trex', 'triceratops', 'stegosaurus', 'longneck'];
const GROUND_KINDS = [...ANIMAL_KINDS, ...FRUIT_KINDS, ...DINO_KINDS];
const hasKind = (list) => (SONG.items || []).some((it) => list.includes(it.kind));
const hasGround = hasKind(GROUND_KINDS), hasAnimals = hasGround;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });
const fur = mat('#fff6ee', { roughness: 0.75 }), pink = mat('#ffb3c7', { roughness: 0.6 }), dress = mat('#7ec8ff', { roughness: 0.6 }), dark = mat('#1d1b2e', { roughness: 0.15 });
const sph = (r, m, seg = 40) => { const x = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m); x.castShadow = true; x.receiveShadow = true; return x; };
const cap = (r, l, m) => { const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 10, 24), m); x.castShadow = true; return x; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const glow = (color, size, opacity = 1) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(size); return sp; };

// ---------------------------------------------------------------- landscape
const ground = new THREE.Mesh(new THREE.SphereGeometry(120, 96, 48, 0, Math.PI * 2, 0, 0.5), mat(TH.ground, { roughness: 0.9 }));
ground.position.y = -120 + 0.0; ground.receiveShadow = true; scene.add(ground);
TH.hills.forEach((c, i) => { const [x, z, r] = [[-40, -70, 38], [35, -80, 45], [0, -110, 60]][i];
  const h = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), mat(c, { roughness: 0.95 })); h.position.set(x, -r * (THEME === 'beach' ? 0.85 : 0.72), z); scene.add(h); });
// ground decorations: flowers (meadow), glowing flowers + mushrooms (night), shells + starfish (beach)
const flowerCols = THEME === 'night' ? ['#ff9ad5', '#9fe8ff', '#ffe27a', '#c9a8ff'] : ['#ff7eb6', '#ffd23f', '#ffffff', '#b98cff', '#ff8a4d'];
const petal = new THREE.SphereGeometry(0.16, 10, 8), center = new THREE.SphereGeometry(0.12, 10, 8), stemG = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6);
const flowers = [];
for (let i = 0; i < 90; i++) {
  const a = rnd() * Math.PI * 2, d = 4 + rnd() * 26;
  const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.8 - 2;
  if (Math.hypot(x + 2.5, z - 1) < 2.6 || Math.hypot(x - 4, z + 3) < 3) continue;
  if (THEME === 'beach' && z < -6) continue;              // no shells in the sea
  if (DUO && Math.hypot(x + 1.2, z - 1.8) < 3.4) continue;
  if (hasGround && x > 1.2 && x < 9 && z > -3.5 && z < 3.6) continue;
  const f = new THREE.Group(); const col = flowerCols[i % flowerCols.length];
  if (THEME === 'jungle') {
    if (i % 4 === 0) { const r = sph(0.35, mat(['#9a9488', '#b0a898'][i % 2], { roughness: 1 }), 12); r.scale.set(1.3, 0.6, 1); r.position.y = 0.12; f.add(r); }
    else { const fm = mat(['#3c9a3f', '#4fb04a', '#2f8a3a'][i % 3], { roughness: 0.8 });
      for (let k = 0; k < 6; k++) { const lf = sph(0.32, fm, 10); lf.scale.set(0.35, 0.12, 1.6); lf.geometry.translate(0, 0, 0); const pv = new THREE.Group(); pv.rotation.y = k * 1.05; lf.position.z = 0.42; lf.rotation.x = -0.5; pv.add(lf); f.add(pv); } }
  } else if (THEME === 'beach') {
    if (i % 3 === 0) { // starfish
      for (let k = 0; k < 5; k++) { const arm = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 8), mat(['#ff8a5c', '#ff6f91', '#ffb347'][i % 3])); arm.rotation.z = Math.PI / 2; arm.rotation.y = k * 1.257; arm.position.set(Math.cos(k * 1.257) * 0.2, 0.06, -Math.sin(k * 1.257) * 0.2); f.add(arm); }
    } else { const sh = sph(0.2, mat(['#fff3e6', '#ffd9e6', '#ffe9b8'][i % 3], { roughness: 0.4 }), 14); sh.scale.set(1, 0.45, 0.8); sh.position.y = 0.06; f.add(sh); }
  } else {
    const s = new THREE.Mesh(stemG, mat('#3a9a3a')); s.position.y = 0.25; f.add(s);
    const pm = THEME === 'night' ? mat(col, { emissive: col, emissiveIntensity: 0.55 }) : mat(col);
    for (let k = 0; k < 5; k++) { const p = new THREE.Mesh(petal, pm); p.position.set(Math.cos(k * 1.257) * 0.17, 0.52, Math.sin(k * 1.257) * 0.17); p.scale.y = 0.5; f.add(p); }
    const c = new THREE.Mesh(center, mat('#ffcc00', THEME === 'night' ? { emissive: '#ffcc00', emissiveIntensity: 0.6 } : {})); c.position.y = 0.55; f.add(c);
  }
  f.position.set(x, 0, z); f.scale.setScalar(0.8 + rnd() * 0.6); f.userData.ph = rnd() * 6;
  scene.add(f); flowers.push(f);
}
if (THEME === 'night') { // glowing mushrooms
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group(); const c = ['#7ff0ff', '#ff9af0', '#b8ff7a'][i % 3];
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.45, 10), mat('#f3ead8')); st.position.y = 0.22; g.add(st);
    const capM = sph(0.32, mat(c, { emissive: c, emissiveIntensity: 0.9 }), 18); capM.scale.y = 0.55; capM.position.y = 0.5; g.add(capM);
    const gl = glow(c, 1.6, 0.5); gl.position.y = 0.55; g.add(gl);
    const a = -0.4 + i * 0.55, d = 5 + (i % 3) * 2.5; g.position.set(Math.cos(a) * d - 1, 0, Math.sin(a) * d * 0.6 + 2); g.scale.setScalar(0.9 + (i % 2) * 0.5);
    scene.add(g);
  }
}
// clouds (not at night)
const clouds = [];
for (let i = 0; i < (THEME === 'night' ? 0 : 7); i++) {
  const g = new THREE.Group(); const m = mat('#ffffff', { roughness: 1, emissive: '#dfefff', emissiveIntensity: 0.25 });
  for (let k = 0; k < 5; k++) { const b = sph(1.2 + rnd() * 1.2, m, 20); b.castShadow = false; b.position.set(k * 1.5 - 3, rnd() * 0.8, rnd() * 0.6); g.add(b); }
  g.position.set(-40 + i * 13 + rnd() * 5, 14 + rnd() * 9, -40 - rnd() * 20); g.userData.v = 0.4 + rnd() * 0.5;
  scene.add(g); clouds.push(g);
}
// smiling sun (day) or sleepy moon (night)
const sun = new THREE.Group();
{
  const night = THEME === 'night';
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshBasicMaterial({ color: night ? '#fff6cf' : '#ffe23d' })); sun.add(disc);
  const rays = new THREE.Group();
  if (!night) for (let k = 0; k < 12; k++) { const r = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 3), new THREE.MeshBasicMaterial({ color: '#ffc21a' })); r.position.set(Math.cos(k * Math.PI / 6) * 5.3, Math.sin(k * Math.PI / 6) * 5.3, -0.05); r.rotation.z = k * Math.PI / 6 - Math.PI / 2; rays.add(r); }
  else { const halo = glow('#fff2b0', 22, 0.45); halo.position.z = -0.2; sun.add(halo);
         for (const [x, y, r] of [[-1.8, 1.6, 0.5], [2.0, -1.9, 0.6], [1.5, 2.2, 0.35]]) { const cr = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: '#efe2ad' })); cr.position.set(x, y, 0.01); sun.add(cr); } }
  sun.add(rays); sun.userData.rays = rays;
  const eyeM = new THREE.MeshBasicMaterial({ color: '#5a3a10' });
  for (const s of [-1, 1]) {
    if (night) { const e = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.12, 6, 16, Math.PI), eyeM); e.rotation.z = Math.PI; e.position.set(s * 1.4, 0.9, 0.02); sun.add(e); }
    else { const e = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), eyeM); e.position.set(s * 1.4, 0.8, 0.02); e.scale.y = 1.3; sun.add(e); }
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(night ? 1.2 : 1.7, 0.2, 8, 30, Math.PI), eyeM); smile.rotation.z = Math.PI; smile.position.set(0, -0.2, 0.02); sun.add(smile);
  for (const s of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: night ? '#ffc9a8' : '#ff9a5a' })); ch.position.set(s * 2.4, -0.4, 0.01); sun.add(ch); }
  sun.position.set(14, 31, -45); scene.add(sun);
}
// night sky: twinkling stars + fireflies
const skyStars = [], fireflies = [];
if (THEME === 'night') {
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2, el = 0.15 + rnd() * 1.2, R = 120;
    const st = glow(['#ffffff', '#fff3b0', '#b8d8ff'][i % 3], 1.2 + rnd() * 2.2, 0.9);
    st.position.set(Math.cos(a) * Math.cos(el) * R, 8 + Math.sin(el) * R * 0.7, -Math.abs(Math.sin(a)) * Math.cos(el) * R - 20);
    st.userData = { ph: rnd() * 6, sp: 1 + rnd() * 3 }; scene.add(st); skyStars.push(st);
  }
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Group(); g.add(glow('#d8ff7a', 0.9, 0.9)); const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#f6ffb0' })); g.add(core);
    g.userData = { x: (rnd() - 0.5) * 16, y: 0.8 + rnd() * 4, z: (rnd() - 0.5) * 8 - 1, ph: rnd() * 6, r: 0.6 + rnd() * 1.2 }; scene.add(g); fireflies.push(g);
  }
}
// beach: animated sea, seagulls, beach ball, sand castle
let sea = null; const gulls = [];
if (THEME === 'beach') {
  const geo = new THREE.PlaneGeometry(400, 140, 100, 28); geo.rotateX(-Math.PI / 2);
  sea = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#27a8e8', roughness: 0.25, metalness: 0.1 })); sea.position.set(0, 0.12, -78); sea.receiveShadow = true; scene.add(sea);
  sea.userData.base = Float32Array.from(geo.attributes.position.array);
  const foam = new THREE.Mesh(new THREE.BoxGeometry(400, 0.08, 0.9), mat('#ffffff', { roughness: 0.6 })); foam.position.set(0, 0.16, -8.2); scene.add(foam); sea.userData.foam = foam;
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); const wm = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.25), wm); w.position.x = s * 0.5; g.add(w); g.userData['w' + s] = w; }
    g.userData.ph = i * 1.7; scene.add(g); gulls.push(g);
  }
  const ballTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); ['#ff4d5e', '#ffffff', '#3fa9ff', '#ffffff', '#ffd23f', '#ffffff'].forEach((col, k) => { g.fillStyle = col; g.fillRect(k * 256 / 6, 0, 256 / 6 + 1, 64); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const ball = sph(0.55, new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.35 }), 32); ball.position.set(-4.6, 0.55, 3.2); scene.add(ball); sea.userData.ball = ball;
  const castle = new THREE.Group(); const sand = mat('#e8c27a', { roughness: 1 });
  for (const [x, z, h] of [[0, 0, 1.0], [-0.9, 0.2, 0.7], [0.9, 0.2, 0.7]]) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, h, 14), sand); tw.position.set(x, h / 2, z); tw.castShadow = true; castle.add(tw);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 14), sand); rf.position.set(x, h + 0.25, z); castle.add(rf); }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshBasicMaterial({ color: '#ff4d5e', side: THREE.DoubleSide })); flag.position.set(0.2, 1.75, 0); castle.add(flag);
  castle.position.set(5.2, 0, 2.4); castle.scale.setScalar(1.1); scene.add(castle);
}
// jungle: a friendly volcano with puffing smoke
const smoke = [];
if (THEME === 'jungle') {
  const v = new THREE.Group(); v.position.set(-15, 0, -48); v.scale.setScalar(0.62); scene.add(v);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 20, 24, 40, 1, true), mat('#8a6a55', { roughness: 1 })); cone.position.y = 10; v.add(cone);
  const lava = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.6, 32), mat('#ff7a1f', { emissive: '#ff5a00', emissiveIntensity: 1.2 })); lava.position.y = 22.2; v.add(lava);
  for (let k = 0; k < 5; k++) { const a = -0.9 + k * 0.45; const st = sph(1, mat('#ff8a2a', { emissive: '#ff5a00', emissiveIntensity: 0.9 }), 12); st.scale.set(0.9, 6 - k % 2 * 2, 0.5);
    st.position.set(Math.sin(a) * 6.5, 17 - (k % 2) * 2, Math.cos(a) * 6.5); st.rotation.set(0.3 * Math.cos(a), 0, -0.35 * Math.sin(a)); v.add(st); }
  for (let k = 0; k < 7; k++) { const p = sph(2.2, mat('#f2eee8', { roughness: 1, transparent: true, opacity: 0.9 }), 16); p.castShadow = false; p.userData.k = k; v.add(p); smoke.push(p); }
}
// meadow: butterflies
const butterflies = [];
if (THEME === 'meadow' || THEME === 'jungle') {
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); const c = ['#ff9ad5', '#ffd23f', '#9fd8ff', '#c9a8ff'][i];
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.5 })); w.geometry.translate(0.26, 0, 0); w.scale.y = 0.8; const pv = new THREE.Group(); pv.add(w); pv.scale.x = s; g.add(pv); g.userData['w' + s] = pv; }
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 8), mat('#3a2a2a')); body.rotation.z = Math.PI / 2; g.add(body);
    g.userData.ph = i * 1.9; scene.add(g); butterflies.push(g);
  }
}

// ---------------------------------------------------------------- tree: apple tree (meadow), magic tree (night), palm (beach)
const PALM = THEME === 'beach' || THEME === 'jungle';
const CANOPY = PALM
  ? [[0, 8.4, 0.2, 1.4], [-1.6, 8.0, 0.3, 1.1], [1.6, 8.0, 0.3, 1.1], [0, 8.2, 1.2, 1.0]]
  : [[0, 7.2, 0, 3.0], [-2.2, 6.3, 0.4, 2.2], [2.2, 6.4, 0.3, 2.3], [-1.1, 8.6, -0.3, 2.1], [1.3, 8.5, 0.2, 2.0], [0, 6.0, 1.4, 2.2], [0.1, 9.3, 0.4, 1.5]];
const tree = new THREE.Group(); tree.position.set(2.7, 0, -2.6); scene.add(tree);
if (PALM) {
  const bark = mat('#a8794a', { roughness: 0.9 }), ring = mat('#8f6438', { roughness: 0.9 });
  for (let k = 0; k < 9; k++) { const y = 0.45 + k * 0.88, bend = Math.pow(k / 8, 1.6) * 1.1;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.36 - k * 0.018, 0.42 - k * 0.018, 0.9, 16), k % 2 ? bark : ring); seg.position.set(-bend, y, 0); seg.rotation.z = 0.06 + k * 0.012; seg.castShadow = true; tree.add(seg); }
  const fr = mat('#36b04a', { roughness: 0.7 });
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const fg = new THREE.Group(); fg.position.set(-1.1, 8.3, 0); fg.rotation.y = a;
    for (let j = 0; j < 6; j++) { const lf = sph(0.8 - j * 0.08, fr, 16); lf.scale.set(1.5, 0.28, 0.95); lf.position.set(0.75 + j * 0.95, -0.1 * j * j * 0.6, 0); lf.rotation.z = -0.12 * j; fg.add(lf); }
    fg.rotation.z = -0.15;
    tree.add(fg); }
  for (const [x, z] of [[-0.85, 0.4], [-1.35, 0.35], [-1.1, -0.1]]) { const co = sph(0.3, mat('#6b4a2a', { roughness: 0.8 }), 16); co.position.set(x, 7.85, z); tree.add(co); }
  CANOPY.forEach((c) => { c[0] -= 1.1; });
  if (THEME === 'jungle') for (const [x, z, sc, ry] of [[-9, -9, 1.1, 0.6], [11, -12, 1.25, 2.2], [-15, -4, 0.95, 4], [16, -3, 0.9, 1]]) { const p2 = tree.clone(); p2.position.set(x, 0, z); p2.scale.setScalar(sc); p2.rotation.y = ry; scene.add(p2); }
} else {
  const bark = mat(THEME === 'night' ? '#5e4a6b' : '#8a5a2b', { roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 5, 20), bark); trunk.position.y = 2.5; trunk.castShadow = true; tree.add(trunk);
  for (const [a, l] of [[0.7, 2], [-0.8, 1.7]]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, l, 12), bark); br.position.set(Math.sin(a) * 0.7, 4.6, 0); br.rotation.z = -a; br.castShadow = true; tree.add(br); }
  const leaf = TH.leaves.map((c) => mat(c, { roughness: 0.8, ...(THEME === 'night' ? { emissive: '#1b4d3a', emissiveIntensity: 0.35 } : {}) }));
  for (const [x, y, z, r] of CANOPY) {
    const b = sph(r, leaf[Math.round(Math.abs(x * 3 + y)) % 3], 32); b.position.set(x, y, z); tree.add(b);
  }
}
// put each apple on the outside of the foliage: walk outward from the crown centre until clear of every leaf ball
const appleSpots = [[-0.45, -0.3, 0.84], [0.55, -0.15, 0.82], [0.0, 0.3, 0.95], [-0.8, 0.15, 0.58], [0.8, 0.4, 0.45], [-0.3, 0.6, 0.7], [0.4, -0.45, 0.75], [-0.95, -0.35, 0.45], [0.95, -0.1, 0.4], [0.2, 0.75, 0.6]].map((d) => {
  const n = Math.hypot(...d), dir = d.map((v) => v / n);
  const [cx, cy, cz] = CANOPY[0];
  for (let r = 0.5; r < 7; r += 0.05) {
    const p = [cx + dir[0] * r, cy + dir[1] * r, cz + dir[2] * r];
    if (CANOPY.every(([x, y, z, rr]) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) > rr + 0.3)) return p;
  }
  return [0, 7, 3];
});

function animalEyes(g, y, z, dx, size = 0.13) {
  for (const s of [-1, 1]) {
    const e = sph(size, dark, 16); e.scale.set(1, 1.2, 0.6); e.position.set(s * dx, y, z); g.add(e);
    const h = new THREE.Mesh(new THREE.SphereGeometry(size * 0.35, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' })); h.position.set(s * dx + 0.04, y + 0.05, z + size * 0.55); g.add(h);
  }
}
function makeAnimal(kind) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  if (kind === 'cow') {
    const white = mat('#ffffff', { roughness: 0.7 }), blk = mat('#2a2a33', { roughness: 0.7 });
    const b = sph(0.95, white, 32); b.scale.set(1.25, 0.85, 0.9); b.position.y = 1.25; body.add(b);
    for (const [x, y, z, r] of [[0.5, 1.6, 0.55, 0.32], [-0.6, 1.3, 0.62, 0.28], [0.1, 1.0, 0.75, 0.2], [-0.2, 1.75, -0.3, 0.35]]) { const sp = sph(r, blk, 16); sp.scale.set(1, 0.8, 0.35); sp.position.set(x, y, z); body.add(sp); }
    for (const [x, z] of [[-0.6, 0.35], [0.6, 0.35], [-0.6, -0.35], [0.6, -0.35]]) { const l = cap(0.17, 0.5, white); l.position.set(x, 0.45, z); body.add(l); const h = sph(0.19, blk, 12); h.scale.y = 0.6; h.position.set(x, 0.12, z); body.add(h); }
    const head = new THREE.Group(); head.position.set(0, 2.05, 0.75); body.add(head);
    head.add(sph(0.62, white, 32));
    const snout = sph(0.42, mat('#ffb6c4', { roughness: 0.6 }), 24); snout.scale.set(1.2, 0.8, 0.8); snout.position.set(0, -0.3, 0.45); head.add(snout);
    for (const s of [-1, 1]) { const n = sph(0.07, mat('#c95a76'), 8); n.position.set(s * 0.16, -0.25, 0.8); head.add(n); }
    for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 12), mat('#f2e2b8')); h.position.set(s * 0.35, 0.6, 0); h.rotation.z = -s * 0.4; head.add(h); const ear = sph(0.18, blk, 12); ear.scale.set(1.6, 0.6, 0.6); ear.position.set(s * 0.65, 0.2, 0); head.add(ear); }
    animalEyes(head, 0.15, 0.5, 0.24); g.userData.head = head;
  } else if (kind === 'duck') {
    const yel = mat('#ffd93b', { roughness: 0.5 }), org = mat('#ff9a1f', { roughness: 0.5 });
    const b = sph(0.75, yel, 32); b.scale.set(1.1, 0.85, 1); b.position.y = 0.75; body.add(b);
    for (const s of [-1, 1]) { const w = sph(0.38, yel, 16); w.scale.set(0.4, 0.75, 1.1); w.position.set(s * 0.78, 0.85, -0.05); w.rotation.z = s * 0.3; body.add(w); const f = sph(0.18, org, 12); f.scale.set(1.2, 0.3, 1.5); f.position.set(s * 0.3, 0.05, 0.25); body.add(f); }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 12), yel); tail.position.set(0, 1.0, -0.8); tail.rotation.x = -2.2; body.add(tail);
    const head = new THREE.Group(); head.position.set(0, 1.7, 0.3); body.add(head);
    head.add(sph(0.5, yel, 32));
    const beak = sph(0.26, org, 16); beak.scale.set(1.3, 0.45, 1.2); beak.position.set(0, -0.08, 0.5); head.add(beak);
    animalEyes(head, 0.15, 0.4, 0.2, 0.1); g.userData.head = head;
  } else if (kind === 'pig') {
    const pk = mat('#ffb0c4', { roughness: 0.6 }), dpk = mat('#f58aa6', { roughness: 0.6 });
    const b = sph(0.9, pk, 32); b.scale.set(1.2, 0.9, 0.95); b.position.y = 1.0; body.add(b);
    for (const [x, z] of [[-0.55, 0.35], [0.55, 0.35], [-0.55, -0.35], [0.55, -0.35]]) { const l = cap(0.17, 0.3, pk); l.position.set(x, 0.3, z); body.add(l); }
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 16, Math.PI * 1.6), pk); tail.position.set(0, 1.2, -0.9); body.add(tail);
    const head = new THREE.Group(); head.position.set(0, 1.55, 0.75); body.add(head);
    head.add(sph(0.62, pk, 32));
    const sn = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.2, 24), dpk); sn.rotation.x = Math.PI / 2; sn.position.set(0, -0.12, 0.6); head.add(sn);
    for (const s of [-1, 1]) { const n = sph(0.06, mat('#c4506e'), 8); n.position.set(s * 0.09, -0.12, 0.7); head.add(n); const ear = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.35, 3), dpk); ear.position.set(s * 0.38, 0.55, 0); ear.rotation.z = -s * 0.35; head.add(ear); }
    animalEyes(head, 0.18, 0.5, 0.24, 0.11); g.userData.head = head;
  } else { // sheep
    const wool = mat('#fbfaf5', { roughness: 1 }), face = mat('#3b3540', { roughness: 0.7 });
    for (let k = 0; k < 9; k++) { const a = k * 0.7, w = sph(0.48, wool, 16); w.position.set(Math.cos(a) * 0.55, 1.2 + Math.sin(k * 1.7) * 0.25, Math.sin(a) * 0.4); body.add(w); }
    const core = sph(0.8, wool, 24); core.scale.set(1.2, 0.85, 0.9); core.position.y = 1.2; body.add(core);
    for (const [x, z] of [[-0.45, 0.3], [0.45, 0.3], [-0.45, -0.3], [0.45, -0.3]]) { const l = cap(0.12, 0.45, face); l.position.set(x, 0.35, z); body.add(l); }
    const head = new THREE.Group(); head.position.set(0, 1.75, 0.85); body.add(head);
    const hd = sph(0.45, face, 24); hd.scale.set(0.9, 1.1, 0.9); head.add(hd);
    for (let k = 0; k < 4; k++) { const w = sph(0.22, wool, 12); w.position.set((k - 1.5) * 0.22, 0.45, -0.05); head.add(w); }
    for (const s of [-1, 1]) { const ear = sph(0.15, face, 12); ear.scale.set(1.8, 0.6, 0.6); ear.position.set(s * 0.5, 0.15, 0); head.add(ear); }
    for (const s of [-1, 1]) { const e = sph(0.11, mat('#ffffff'), 12); e.scale.set(1, 1.15, 0.5); e.position.set(s * 0.17, 0.12, 0.38); head.add(e); const p = sph(0.065, dark, 8); p.position.set(s * 0.17, 0.11, 0.44); head.add(p); }
    g.userData.head = head;
  }
  g.userData.body = body;
  return g;
}

// friendly cartoon dinosaurs (original designs): big heads, big eyes, smiles
function makeDino(kind) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const C = { trex: ['#5cc46a', '#c9f0a8'], triceratops: ['#ff6b5a', '#ffd0a8'], stegosaurus: ['#9b7bff', '#e0d4ff'], longneck: ['#3fb0e8', '#c8ecff'] }[kind];
  const skin = mat(C[0], { roughness: 0.55 }), belly = mat(C[1], { roughness: 0.6 });
  const smile = (head, y, z, r = 0.22) => { const sm = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 8, 20, Math.PI), mat('#3a1a1a')); sm.rotation.z = Math.PI; sm.position.set(0, y, z); head.add(sm); };
  const legs = (pts, r = 0.32, l = 0.6) => pts.forEach(([x, z]) => { const lg = cap(r, l, skin); lg.position.set(x, 0.45, z); body.add(lg); for (let k = -1; k <= 1; k++) { const cl = sph(0.07, mat('#ffffff'), 8); cl.position.set(x + k * 0.13, 0.08, z + r); body.add(cl); } });
  const tail = (x0, y0, len, r0) => { for (let k = 0; k < 6; k++) { const tt = sph(r0 * (1 - k * 0.14), skin, 16); tt.position.set(x0 - k * len / 6, y0 - k * 0.06, -0.1 - k * 0.12); body.add(tt); } };
  let head;
  if (kind === 'trex') {
    const b = sph(0.95, skin, 32); b.scale.set(0.95, 1.15, 0.9); b.position.y = 1.65; body.add(b);
    const bl = sph(0.7, belly, 24); bl.scale.set(0.9, 1.1, 0.5); bl.position.set(0, 1.55, 0.5); body.add(bl);
    legs([[-0.5, 0.1], [0.5, 0.1]], 0.36, 0.5); tail(-0.6, 1.2, 2.4, 0.55);
    for (const s of [-1, 1]) { const ar = cap(0.1, 0.25, skin); ar.position.set(s * 0.65, 1.95, 0.65); ar.rotation.x = -1.1; body.add(ar); }
    head = new THREE.Group(); head.position.set(0, 3.05, 0.35); body.add(head);
    const hd = sph(0.8, skin, 32); hd.scale.set(1.0, 0.85, 1.15); head.add(hd);
    const jaw = sph(0.6, belly, 24); jaw.scale.set(1.1, 0.5, 1.1); jaw.position.set(0, -0.35, 0.35); head.add(jaw);
    for (let k = -2; k <= 2; k++) { const th = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), mat('#ffffff')); th.rotation.x = Math.PI; th.position.set(k * 0.14, -0.15, 1.02 - Math.abs(k) * 0.08); head.add(th); }
    animalEyes(head, 0.3, 0.72, 0.34, 0.15); smile(head, -0.08, 0.95, 0.3);
  } else if (kind === 'triceratops') {
    const b = sph(1.0, skin, 32); b.scale.set(1.35, 0.85, 1.0); b.position.y = 1.1; body.add(b);
    legs([[-0.75, 0.45], [0.75, 0.45], [-0.75, -0.45], [0.75, -0.45]], 0.3, 0.35); tail(-1.0, 1.0, 1.6, 0.4);
    head = new THREE.Group(); head.position.set(0, 1.35, 1.05); body.add(head);
    const hd = sph(0.68, skin, 32); hd.scale.set(1, 0.9, 1.1); head.add(hd);
    const frill = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.12, 28, 1, false, -Math.PI / 2 - 1.3, 2.6), belly); frill.rotation.x = Math.PI / 2 - 0.35; frill.position.set(0, 0.45, -0.35); head.add(frill);
    for (const [x, y, z, rx, l] of [[-0.35, 0.55, 0.35, -0.6, 0.6], [0.35, 0.55, 0.35, -0.6, 0.6], [0, -0.05, 0.78, -1.2, 0.35]]) { const hn = new THREE.Mesh(new THREE.ConeGeometry(0.1, l, 12), mat('#fff3d6')); hn.position.set(x, y, z); hn.rotation.x = rx; head.add(hn); }
    animalEyes(head, 0.18, 0.62, 0.3, 0.13); smile(head, -0.25, 0.7, 0.2);
  } else if (kind === 'stegosaurus') {
    const b = sph(1.0, skin, 32); b.scale.set(1.4, 0.85, 0.9); b.position.y = 1.2; body.add(b);
    legs([[-0.7, 0.4], [0.7, 0.4], [-0.7, -0.4], [0.7, -0.4]], 0.28, 0.4); tail(-1.1, 1.05, 1.8, 0.4);
    for (let k = 0; k < 6; k++) { const pl = new THREE.Mesh(new THREE.ConeGeometry(0.42 - Math.abs(k - 2.5) * 0.06, 0.8 - Math.abs(k - 2.5) * 0.12, 4), mat('#ffb347', { roughness: 0.5 })); pl.scale.z = 0.25; pl.position.set(-1.05 + k * 0.42, 2.05 - Math.abs(k - 2.5) * 0.08, 0); pl.rotation.y = Math.PI / 4; body.add(pl); }
    head = new THREE.Group(); head.position.set(0, 1.25, 1.1); body.add(head);
    const hd = sph(0.55, skin, 32); hd.scale.set(1, 0.85, 1.15); head.add(hd);
    animalEyes(head, 0.15, 0.48, 0.24, 0.12); smile(head, -0.18, 0.58, 0.17);
  } else { // longneck (brachiosaurus)
    const b = sph(1.1, skin, 32); b.scale.set(1.35, 0.95, 1.0); b.position.y = 1.35; body.add(b);
    legs([[-0.75, 0.45], [0.75, 0.45], [-0.75, -0.45], [0.75, -0.45]], 0.32, 0.55); tail(-1.1, 1.2, 2.0, 0.45);
    for (let k = 0; k < 7; k++) { const nk = sph(0.42 - k * 0.025, skin, 16); nk.position.set(0, 2.0 + k * 0.42, 0.55 + k * 0.08); body.add(nk); }
    head = new THREE.Group(); head.position.set(0, 5.1, 1.2); body.add(head);
    const hd = sph(0.55, skin, 32); hd.scale.set(1, 0.85, 1.2); head.add(hd);
    for (let k = 0; k < 4; k++) { const sp = sph(0.12, belly, 10); sp.position.set(0, 1.5 + k * 0.5, 1.0 + k * 0.06); sp.scale.z = 0.5; body.add(sp); }
    animalEyes(head, 0.15, 0.5, 0.24, 0.12); smile(head, -0.18, 0.6, 0.17);
  }
  g.userData.head = head; g.userData.body = body;
  return g;
}
const DINO_SPOTS = [[3.1, 0.8], [5.0, 0.2], [6.9, 0.9], [5.6, -2.4]];
const FRUIT_SPOTS = [[3.4, 0.9], [4.6, 0.2], [5.7, 0.9], [6.8, 0.2], [4.0, -0.9], [6.2, -0.9]];
const ANIMAL_SPOTS = [[3.0, 0.6], [4.3, -0.2], [5.6, 0.6], [6.8, -0.2], [3.7, -1.4], [6.2, -1.5]];
function makeItem(it, i) {
  if (GROUND_KINDS.includes(it.kind)) {
    const fr = FRUIT_KINDS.includes(it.kind), dn = DINO_KINDS.includes(it.kind);
    const g = fr ? makeFruit(it.kind) : dn ? makeDino(it.kind) : makeAnimal(it.kind);
    const [x, z] = (fr ? FRUIT_SPOTS : dn ? DINO_SPOTS : ANIMAL_SPOTS)[i % 4];
    g.position.set(x, 0, z); g.rotation.y = -0.25; g.scale.setScalar(0); scene.add(g); g.userData.base = g.position.clone(); g.userData.ground = true;
    return g;
  }
  const g = new THREE.Group(); const color = it.color || '#ff2d3f';
  if (it.kind === 'balloon') {
    const body = sph(0.75, mat(color, { roughness: 0.25 }), 32); body.scale.set(0.9, 1.1, 0.9); g.add(body);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 10), mat(color)); knot.position.y = -0.86; knot.rotation.x = Math.PI; g.add(knot);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 6), mat('#ffffff')); str.position.y = -2.0; g.add(str);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 })); hl.position.set(-0.28, 0.35, 0.55); hl.scale.set(1, 1.5, 0.4); g.add(hl);
  } else if (it.kind === 'star') {
    const sh = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.32 : 0.75, a = k * Math.PI / 5 + Math.PI / 2; k ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3 }); geo.center();
    const m = new THREE.Mesh(geo, mat(color || '#ffd23f', { roughness: 0.3, emissive: color || '#ffd23f', emissiveIntensity: THEME === 'night' ? 0.7 : 0.25 })); m.castShadow = true; g.add(m);
    if (THEME === 'night') g.add(glow(color || '#ffd23f', 2.6, 0.55));
  } else { // apple (default)
    const body = sph(0.62, mat(color, { roughness: 0.3 }), 32); body.scale.set(1, 0.92, 1); g.add(body);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 })); hl.position.set(-0.25, 0.25, 0.48); hl.scale.set(1, 1.4, 0.4); g.add(hl);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.35, 8), mat('#6b3e14')); st.position.y = 0.62; g.add(st);
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), mat('#3fbf4a')); lf.scale.set(1, 0.3, 0.55); lf.position.set(0.22, 0.7, 0); lf.rotation.z = -0.5; g.add(lf);
  }
  if (it.kind === 'balloon') { // float above and around the tree
    const n = SONG.items.length, u = n > 1 ? i / (n - 1) - 0.5 : 0;   // spread left..right in front of the crown
    g.position.set(u * 6.2, 8.4 + (i % 2) * 0.9 + Math.cos(u * 3) * 0.3, 3.4 + (i % 2) * 0.4);
  } else {
    const [x, y, z] = appleSpots[i % appleSpots.length]; g.position.set(x, y, z);
  }
  g.scale.setScalar(0); tree.add(g); g.userData.base = g.position.clone();
  return g;
}
if (hasAnimalsEarly()) {
  const wood = mat('#c98a4b', { roughness: 0.9 });
  for (let k = 0; k < 9; k++) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), wood); post.position.set(1.0 + k * 1.05, 0.75, -2.3 + (k > 4 ? 0.0 : 0)); post.castShadow = true; scene.add(post); }
  for (const y of [0.55, 1.15]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 0.1), wood); rail.position.set(5.2, y, -2.2); rail.castShadow = true; scene.add(rail); }
}
function hasAnimalsEarly() { return (SONG.items || []).some((it) => ['cow', 'duck', 'pig', 'sheep'].includes(it.kind)); }
if ((SONG.items || []).some((it) => ['banana', 'orange', 'strawberry', 'pear'].includes(it.kind))) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g2 = c.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g2.fillStyle = (i + j) % 2 ? '#ffffff' : '#ff5a6a'; g2.fillRect(i * 32, j * 32, 32, 32); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 2);
  const bl = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.6), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9 }));
  bl.rotation.x = -Math.PI / 2; bl.rotation.z = 0.05; bl.position.set(4.9, 0.03, 0.2); bl.receiveShadow = true; scene.add(bl);
}
const items = (SONG.items || []).map(makeItem);

// ---------------------------------------------------------------- effects: sparkle bursts on items, music notes from Lulu
const SPARK_COLS = ['#ffffff', '#fff3a0', '#ffd0f0', '#bfe8ff'];
const sparks = items.map((_, i) => Array.from({ length: 12 }, (__, k) => { const sp = glow(SPARK_COLS[k % 4], 0.5, 0); sp.userData = { a: k / 12 * Math.PI * 2 + i, b: (k % 3) * 0.7 - 0.7, v: 1.6 + (k % 4) * 0.5 }; scene.add(sp); return sp; }));
const noteTex = ['♪', '♫'].map((ch) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.font = 'bold 104px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = '#ffffff'; g.strokeText(ch, 64, 70); g.fillStyle = '#ff5fa8'; g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; });
const notes = Array.from({ length: 7 }, (_, k) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex[k % 2], transparent: true, opacity: 0, depthWrite: false })); sp.scale.setScalar(0.7); scene.add(sp); return sp; });
const _v = new THREE.Vector3();

// ---------------------------------------------------------------- characters (original designs)
// SONG.cast: who is on screen. Default: Lulu alone. With Bobo, the two friends stand side by side.
function addEyes(head, R, s, z, y, size = 0.27) {
  const eye = new THREE.Group(); eye.position.set(s * 0.45, y, z); head.add(eye); R['eye' + s] = eye;
  const ball = sph(size, dark, 24); ball.scale.set(1, 1.2, 0.6); eye.add(ball);
  const sh = new THREE.Mesh(new THREE.SphereGeometry(size * 0.33, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff' })); sh.position.set(0.08, 0.12, 0.16); eye.add(sh);
  const sh2 = new THREE.Mesh(new THREE.SphereGeometry(size * 0.17, 10, 6), new THREE.MeshBasicMaterial({ color: '#fff' })); sh2.position.set(-0.07, -0.1, 0.16); eye.add(sh2);
}
function buildLulu() {   // Lulu the bunny
  const g = new THREE.Group(); const L = { g };
  const body = sph(1.15, dress, 40); body.scale.set(1, 1.08, 0.95); body.position.y = 1.55; g.add(body); L.body = body; L.bodyScale = [1, 1.08, 0.95];
  const belly = sph(0.75, fur, 32); belly.position.set(0, 1.5, 0.62); belly.scale.set(1, 1.1, 0.5); g.add(belly);
  for (const s of [-1, 1]) { const btn = sph(0.1, mat('#ffd23f'), 12); btn.position.set(s * 0.45, 2.1, 0.95); g.add(btn); }
  for (const s of [-1, 1]) { const ft = sph(0.42, fur, 24); ft.scale.set(1, 0.55, 1.5); ft.position.set(s * 0.55, 0.25, 0.35); g.add(ft); const pad = sph(0.18, pink, 12); pad.position.set(s * 0.55, 0.25, 0.95); pad.scale.set(1, 0.8, 0.3); g.add(pad); }
  const tail = sph(0.32, fur, 16); tail.position.set(0, 1.0, -1.05); g.add(tail);
  const head = new THREE.Group(); head.position.y = 3.25; g.add(head); L.head = head;
  const skull = sph(1.25, fur, 48); skull.scale.set(1.08, 0.98, 1); head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(s * 0.55, 1.0, -0.1); head.add(ear);
    const outer = cap(0.3, 1.5, fur); outer.position.y = 1.0; outer.scale.set(1, 1, 0.6); ear.add(outer);
    const inner = cap(0.17, 1.2, pink); inner.position.set(0, 1.0, 0.13); inner.scale.set(1, 1, 0.4); ear.add(inner);
    ear.rotation.z = -s * 0.18; L['ear' + s] = ear; L.earSwing = 0.12; L.earBase = 0.18;
    addEyes(head, L, s, 1.08, 0.15);
    const cheek = sph(0.24, mat('#ff9ab5', { roughness: 0.8, transparent: true, opacity: 0.85 }), 16); cheek.position.set(s * 0.82, -0.35, 0.9); cheek.scale.set(1, 0.6, 0.3); head.add(cheek);
    const arm = new THREE.Group(); arm.position.set(s * 1.0, 2.3, 0.1); g.add(arm); L['arm' + s] = arm;
    const a = cap(0.22, 0.75, fur); a.position.y = -0.5; arm.add(a);
    const paw = sph(0.27, fur, 16); paw.position.y = -0.98; arm.add(paw);
  }
  const nose = sph(0.14, mat('#ff6f91', { roughness: 0.3 }), 16); nose.scale.set(1.3, 0.9, 0.8); nose.position.set(0, -0.15, 1.22); head.add(nose);
  const muzzle = sph(0.45, fur, 24); muzzle.scale.set(1.2, 0.75, 0.6); muzzle.position.set(0, -0.38, 1.0); head.add(muzzle);
  const mouth = sph(0.22, mat('#c9324f', { roughness: 0.6 }), 20); mouth.position.set(0, -0.62, 1.12); mouth.scale.set(1, 0.15, 0.4); head.add(mouth); L.mouth = mouth;
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.05), mat('#ffffff')); tooth.position.set(0, -0.5, 1.22); head.add(tooth); L.tooth = tooth; L.toothY = -0.5;
  const bow = new THREE.Group(); bow.position.set(0.7, 1.0, 0.4); head.add(bow);
  for (const s of [-1, 1]) { const w = sph(0.28, mat('#ff4d8d'), 16); w.scale.set(1.2, 0.8, 0.5); w.position.x = s * 0.3; bow.add(w); }
  bow.add(sph(0.13, mat('#ff7aa8'), 12));
  return L;
}
function buildBobo() {   // Bobo the bear cub: brown fur, orange T-shirt, red cap
  const g = new THREE.Group(); const B = { g };
  const bfur = mat('#b0743f', { roughness: 0.8 }), light = mat('#f3d3a6', { roughness: 0.8 }), shirt = mat('#ffa53a', { roughness: 0.6 }), red = mat('#e8343f', { roughness: 0.5 });
  const body = sph(1.2, shirt, 40); body.scale.set(1.05, 1.02, 0.95); body.position.y = 1.5; g.add(body); B.body = body; B.bodyScale = [1.05, 1.02, 0.95];
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.14 : 0.32, a = k * Math.PI / 5 + Math.PI / 2; k ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const st = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.06, bevelEnabled: false }), mat('#ffffff')); st.position.set(0, 1.75, 1.12); st.rotation.x = -0.15; g.add(st);
  for (const s of [-1, 1]) { const leg = sph(0.48, bfur, 24); leg.scale.set(1, 0.6, 1.3); leg.position.set(s * 0.55, 0.28, 0.3); g.add(leg); const pad = sph(0.2, light, 12); pad.position.set(s * 0.55, 0.28, 0.92); pad.scale.set(1, 0.85, 0.3); g.add(pad); }
  const head = new THREE.Group(); head.position.y = 3.2; g.add(head); B.head = head;
  const skull = sph(1.3, bfur, 48); skull.scale.set(1.1, 0.97, 1); head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(s * 1.0, 0.95, -0.1); head.add(ear);
    const o = sph(0.42, bfur, 24); o.scale.set(1, 1, 0.6); ear.add(o);
    const i = sph(0.25, light, 16); i.scale.set(1, 1, 0.4); i.position.z = 0.15; ear.add(i);
    B['ear' + s] = ear; B.earSwing = 0.06; B.earBase = 0;
    addEyes(head, B, s, 1.1, 0.2, 0.25);
    const cheek = sph(0.22, mat('#ff9a7a', { roughness: 0.8, transparent: true, opacity: 0.7 }), 16); cheek.position.set(s * 0.85, -0.3, 0.92); cheek.scale.set(1, 0.6, 0.3); head.add(cheek);
    const arm = new THREE.Group(); arm.position.set(s * 1.05, 2.25, 0.1); g.add(arm); B['arm' + s] = arm;
    const sl = sph(0.32, shirt, 16); sl.position.y = -0.1; arm.add(sl);
    const a = cap(0.24, 0.7, bfur); a.position.y = -0.5; arm.add(a);
    const paw = sph(0.29, bfur, 16); paw.position.y = -0.95; arm.add(paw);
  }
  const muzzle = sph(0.55, light, 24); muzzle.scale.set(1.15, 0.8, 0.65); muzzle.position.set(0, -0.35, 1.0); head.add(muzzle);
  const nose = sph(0.17, mat('#3a2418', { roughness: 0.25 }), 16); nose.scale.set(1.35, 0.9, 0.8); nose.position.set(0, -0.12, 1.36); head.add(nose);
  const mouth = sph(0.22, mat('#a8283a', { roughness: 0.6 }), 20); mouth.position.set(0, -0.62, 1.2); mouth.scale.set(1, 0.15, 0.4); head.add(mouth); B.mouth = mouth;
  // red cap with a brim, turned slightly
  const capG = new THREE.Group(); capG.position.set(0, 0.75, 0.05); capG.rotation.set(-0.12, 0.25, 0); head.add(capG);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.05, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), red); dome.scale.set(1.08, 0.75, 1.05); dome.castShadow = true; capG.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 32, 1, false, -Math.PI / 2, Math.PI), red); brim.position.set(0, 0.04, 0.85); brim.scale.set(1.1, 1, 0.9); brim.castShadow = true; capG.add(brim);
  const btn = sph(0.11, mat('#ffffff'), 12); btn.position.y = 0.8; capG.add(btn);
  return B;
}
const RIGS = {};
RIGS.lulu = buildLulu(); scene.add(RIGS.lulu.g);
RIGS.lulu.base = DUO ? [-2.7, 0, 1.7, 0.22] : [-1.7, 0, 1.6, 0];
if (DUO) { RIGS.bobo = buildBobo(); scene.add(RIGS.bobo.g); RIGS.bobo.base = [0.3, 0, 2.0, -0.18]; }
const L = RIGS.lulu;

// ---------------------------------------------------------------- confetti (end)
const confetti = new THREE.Group(); scene.add(confetti);
const confCols = ['#ff4d5e', '#ffd23f', '#49d16b', '#3fa9ff', '#b98cff', '#ff8ad0'];
for (let i = 0; i < 160; i++) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshBasicMaterial({ color: confCols[i % 6], side: THREE.DoubleSide }));
  p.userData = { x: (rnd() - 0.5) * 16, z: (rnd() - 0.5) * 6 + 1, y0: 12 + rnd() * 8, v: 1.5 + rnd() * 2, r: rnd() * 6, s: rnd() * 6 };
  confetti.add(p);
}

// ---------------------------------------------------------------- timeline helpers
const W = T.words;
const EV = T.events || [];
const nLines = T.lines.length;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const elastic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1);
const lineStart = (li) => (W.find((x) => x.line === li) || { start: INTRO + li * 8 * BEAT }).start;
const appearAt = items.map((_, i) => { const e = EV.find((x) => x.type === 'pop' && x.item === i); return e ? e.t : Infinity; });
const countEv = EV.filter((e) => e.type === 'count');
// items never "popped" appear on their first count beat
countEv.forEach((e) => { if (appearAt[e.item] === Infinity) appearAt[e.item] = e.t; });
const countLines = [...new Set(W.filter((w) => countEv.some((e) => Math.abs(e.t - w.start) < 0.05)).map((w) => w.line))];
const END = T.endCard;

// camera: a list of [shot, start time]; each change eases in over 0.9 s
const SHOTS = DUO ? {
  wide: [[1.7, 7.0, 30], [1.7, 5.0, 0]], both: [[-1.2, 5.4, 19.5], [-1.2, 3.6, 0]], low: [[-1.0, 2.6, 19.5], [-1.0, 4.6, 0]],
  lulu: [[-2.2, 3.9, 12.8], [-2.7, 2.9, 1.7]], bobo: [[0.6, 3.9, 13.0], [0.3, 2.8, 2.0]], tree: [[2.4, 7.6, 14], [2.6, 7.0, -1]],
} : {
  wide: [[0.6, 7.0, 26], [0.6, 5.4, 0]], lulu: [[-1.3, 4.0, 11.5], [-1.6, 3.1, 1.6]], tree: [[2.4, 7.6, 14], [2.6, 7.0, -1]],
  both: [[-0.3, 5.8, 20], [-0.3, 4.6, 0]], low: [[-0.4, 2.6, 18.5], [-0.2, 5.0, 0]],
};
items.forEach((g, i) => { if (!g.userData.ground) return; const p = g.userData.base, k = SONG.items[i].kind;
  SHOTS['item' + i] = FRUIT_KINDS.includes(k) ? [[p.x + 0.6, 2.4, p.z + 7.2], [p.x + 0.2, 1.05, p.z]]
    : k === 'longneck' ? [[p.x + 0.4, 4.2, p.z + 15.5], [p.x + 0.2, 3.0, p.z]]
    : DINO_KINDS.includes(k) ? [[p.x + 0.8, 3.2, p.z + 10.5], [p.x + 0.2, 1.7, p.z]]
    : [[p.x + 0.9, 3.0, p.z + 9.0], [p.x + 0.3, 1.4, p.z]]; });
if (DUO && hasKind(DINO_KINDS)) SHOTS.wide = [[1.5, 7.6, 33], [1.5, 4.4, 0]];
const CYCLE = ['both', 'lulu', 'tree', 'lulu', 'tree', 'both', 'tree', 'lulu'];
const lineWho = (i) => (SONG.lines[i] || {}).who || 'lulu';
const plan = [['wide', 0]];
T.lines.forEach((_, i) => {
  const st = lineStart(i) - 0.35, ln = SONG.lines[i] || {}, who = lineWho(i);
  if (i === nLines - 1) { plan.push(['low', st]); return; }
  if (countLines.includes(i) || who === 'both') { plan.push([DUO && hasAnimals ? 'wide' : 'both', st]); return; }
  if (!DUO) { plan.push([CYCLE[i % CYCLE.length], st]); return; }
  const pe = ln.pop && EV.find((e) => e.type === 'pop' && e.item === ln.pop.item && Math.abs(e.t - st) < 8 * BEAT && e.t >= st);
  const firstPop = pe && appearAt[ln.pop.item] === pe.t;
  if (pe && firstPop && SHOTS['item' + ln.pop.item]) { plan.push([who, st - 0.7]); plan.push(['item' + ln.pop.item, Math.max(pe.t - 0.1, st + 0.6)]); }
  else plan.push([SHOTS[who] ? who : 'both', st]);
});
plan.push(['wide', END]);
function shotAt(t) {
  let cur = plan[0], prev = plan[0], ts = 0;
  for (const p of plan) if (t >= p[1]) { prev = cur; cur = p; ts = p[1]; }
  const k = ease((t - ts) / 0.9);
  const A = SHOTS[prev[0]], B = SHOTS[cur[0]];
  const lerp = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
  return [lerp(A[0], B[0]), lerp(A[1], B[1])];
}
const MOUTHS = T.mouths && Object.keys(T.mouths).length ? T.mouths : { lulu: T.mouth };
const LYRIC_STROKE = { lulu: '#2b3a8f', bobo: '#8a4314', both: '#6a2b8f' };

// DOM
const titleEl = document.querySelector('#title'), titleT = titleEl.querySelector('.t');
titleT.innerHTML = SONG.title.toUpperCase().split(/\s+/).map((w) => w.split('').map((c) => `<span>${c}</span>`).join('')).join('<br>');
titleEl.querySelector('.s').textContent = SONG.subtitle || '';
if (SONG.title.length > 18) titleT.style.fontSize = '120px';
const letters = [...titleT.querySelectorAll('span')];
const numEl = document.querySelector('#num'), endEl = document.querySelector('#end'), lyricEl = document.querySelector('#lyric');
endEl.querySelector('.t').textContent = (SONG.end_card || {}).title || 'YAY!';
endEl.querySelector('.s').textContent = (SONG.end_card || {}).subtitle || '';
let shownLine = -1, spans = [];

window.renderAt = (t) => {
  const beat = t / BEAT, bp = beat % 1;
  const bounce = Math.pow(Math.abs(Math.sin(Math.PI * beat)), 0.7);
  const fi = Math.min(T.mouth.length - 1, Math.round(t * 30));
  const mouth = T.mouth[fi] || 0;
  // camera
  const [cp, ct] = shotAt(t);
  camera.position.set(cp[0] + Math.sin(t * 0.4) * 0.3, cp[1] + Math.sin(t * 0.33) * 0.15, cp[2]);
  camera.lookAt(ct[0], ct[1], ct[2]);
  // environment motion
  clouds.forEach((c, i) => { c.position.x = -45 + ((i * 13 + t * c.userData.v) % 95); });
  sun.userData.rays.rotation.z = t * 0.25; sun.scale.setScalar(1 + 0.04 * bounce);
  skyStars.forEach((st) => { st.material.opacity = 0.45 + 0.55 * Math.abs(Math.sin(t * st.userData.sp + st.userData.ph)); });
  fireflies.forEach((f) => { const u = f.userData; f.position.set(u.x + Math.sin(t * 0.5 + u.ph) * u.r, u.y + Math.sin(t * 0.8 + u.ph * 2) * 0.5, u.z + Math.cos(t * 0.4 + u.ph) * u.r);
    f.children[0].material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + u.ph * 3)); });
  if (sea) {
    const pos = sea.geometry.attributes.position, b = sea.userData.base;
    for (let k = 0; k < pos.count; k++) { const x = b[k * 3], z = b[k * 3 + 2]; pos.array[k * 3 + 1] = 0.18 * Math.sin(x * 0.18 + t * 1.6) + 0.14 * Math.sin(z * 0.35 - t * 2.1); }
    pos.needsUpdate = true; sea.geometry.computeVertexNormals();
    sea.userData.foam.position.z = -8.2 + Math.sin(t * 1.3) * 0.5;
    const ball = sea.userData.ball; ball.rotation.z = -t * 1.2; ball.position.x = -4.6 + Math.sin(t * 0.6) * 0.8; ball.position.y = 0.55 + Math.abs(Math.sin(t * 2.4)) * 0.35;
  }
  gulls.forEach((g, i) => { const u = g.userData, a = t * 0.25 + u.ph; g.position.set(Math.sin(a) * 16 - 2, 13 + Math.sin(a * 2) * 1.5 + i * 0.8, -12 - i * 3); g.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI;
    const f = Math.sin(t * 7 + u.ph) * 0.6; u['w1'].rotation.z = f; u['w-1'].rotation.z = -f; });
  butterflies.forEach((g, i) => { const u = g.userData, a = t * 0.45 + u.ph; g.position.set(-1 + Math.sin(a) * 4.5, 1.6 + Math.sin(a * 2.3) * 0.7 + i * 0.3, 2.5 + Math.cos(a * 0.8) * 2.5);
    g.rotation.y = Math.atan2(Math.cos(a) * 4.5, -Math.sin(a * 0.8) * 2) ; const f = Math.sin(t * 14 + u.ph) * 1.1; u['w1'].rotation.y = f; u['w-1'].rotation.y = -f; });
  flowers.forEach((f) => { f.rotation.z = Math.sin(t * 2.2 + f.userData.ph) * 0.12; });
  tree.children.forEach((c) => { if (c.type === 'Mesh' && c.geometry.type === 'SphereGeometry') c.scale.setScalar(1 + 0.015 * Math.sin(t * 2 + c.position.x)); });
  // characters dance: a different move for each lyric line (bounce, hop, sway, clap, spin), jumps on counting beats
  let dl = -1; for (let k = 0; k < nLines; k++) if (t >= lineStart(k) - 0.2) dl = k;
  const lb = dl >= 0 ? (t - lineStart(dl)) / BEAT : 0;
  const MOVES = ['bounce', 'hop', 'sway', 'clap', 'spin'];
  const inCount = countEv.some((e) => t > e.t - 0.3 && t < e.t + BEAT);
  const finale = t > lineStart(nLines - 1) - 0.2;
  Object.entries(RIGS).forEach(([who, R], ri) => {
    const mo = (MOUTHS[who] || [])[fi] || 0, talking = mo > 0.05;
    const move = dl < 0 || t > END ? 'bounce' : (countLines.includes(dl) ? 'count' : MOVES[(dl + ri * 2) % MOVES.length]);
    const bnc = Math.pow(Math.abs(Math.sin(Math.PI * (beat + ri * 0.5))), 0.7);
    let ly = 0.12 * bnc, lx = 0, rotY = 0, rotZ = 0, squash = 1 - bnc;
    if (move === 'hop') { const h = Math.abs(Math.sin(Math.PI * lb / 2)); ly = 0.55 * h; squash = 1 - h; }
    else if (move === 'sway') { lx = Math.sin(Math.PI * lb / 2) * 0.45; rotZ = -Math.sin(Math.PI * lb / 2) * 0.16; }
    else if (move === 'spin') { const k = (lb - 5) / 1.2; if (k > 0 && k < 1) { rotY = ease(k) * Math.PI * 2; ly = 0.35 * Math.sin(k * Math.PI); } }
    else if (move === 'count') { for (const e of countEv) if (t >= e.t && t < e.t + 0.45) { const k = (t - e.t) / 0.45; ly = 0.6 * Math.sin(k * Math.PI); squash = 0; } }
    if (t > END) { const k = ((t - END) / BEAT + ri * 0.5) % 2; ly = 0.6 * Math.abs(Math.sin(k * Math.PI)); rotY = t - END < 2 * BEAT ? ease((t - END) / (2 * BEAT)) * Math.PI * 2 : 0; }
    const [bx0, by0, bz0, ry0] = R.base;
    R.g.position.set(bx0 + lx, ly, bz0); R.g.rotation.set(0, ry0 + rotY, rotZ);
    const [sx, sy, sz] = R.bodyScale; R.body.scale.set(sx + 0.04 * squash, sy - 0.05 * squash, sz);
    R.head.rotation.z = Math.sin((beat + ri * 0.5) * Math.PI) * 0.09;
    R.head.rotation.x = -0.05 + 0.04 * mo;
    R.head.rotation.y = Math.sin(t * 0.7 + ri * 2) * 0.15 + (DUO && !talking ? (who === 'lulu' ? 0.12 : -0.12) : 0);
    R.mouth.scale.set(1 - 0.25 * mo, 0.15 + 1.05 * mo, 0.4);
    if (R.tooth) R.tooth.position.y = R.toothY + 0.02 * mo;
    for (const sd of [-1, 1]) {
      R['ear' + sd].rotation.z = -sd * (R.earBase + R.earSwing * Math.sin((beat + ri * 0.5) * Math.PI + sd));
      R['ear' + sd].rotation.x = -0.1 + 0.1 * bnc;
      R['eye' + sd].scale.y = ((t + ri * 1.3) % 3.7) < 0.12 ? 0.15 : 1;
    }
    R['arm1'].rotation.set(0, 0, inCount || finale ? 2.6 + Math.sin(t * 8 + ri) * 0.25 : 0.4 + 0.5 * Math.max(0, Math.sin((beat + ri * 0.5) * Math.PI)) + (talking ? 0.3 : 0));
    R['arm-1'].rotation.set(0, 0, finale ? -2.6 - Math.sin(t * 8 + ri) * 0.25 : -0.35 - 0.25 * Math.max(0, Math.sin((beat + ri * 0.5) * Math.PI + 1)) - (talking ? 0.2 : 0));
    if (move === 'clap' && !finale) { const c = Math.pow(Math.abs(Math.cos(Math.PI * lb)), 3); for (const sd of [1, -1]) R['arm' + sd].rotation.set(-1.25, 0, sd * (0.15 + 0.55 * (1 - c))); }
    if (move === 'sway' && !finale) { R['arm1'].rotation.z = 2.2 + Math.sin(Math.PI * lb / 2) * 0.5; R['arm-1'].rotation.z = -2.2 + Math.sin(Math.PI * lb / 2) * 0.5; }
  });
  smoke.forEach((p) => { const k = ((t * 0.12 + p.userData.k / smoke.length) % 1); p.position.set(Math.sin(k * 5 + p.userData.k) * 2.5 + k * 6, 23 + k * 16, 0); p.scale.setScalar(0.6 + k * 1.6); p.material.opacity = 0.85 * (1 - k); });
  // items pop in on their word, then bounce when counted
  items.forEach((a, i) => {
    let s = elastic((t - appearAt[i]) / 0.7);
    if (a.userData.ground) {
      let hop = 0;
      for (const e of EV) if (e.item === i && e.t > appearAt[i] + 0.1 && t >= e.t && t < e.t + 0.9) hop = Math.max(hop, Math.abs(Math.sin((t - e.t) / 0.45 * Math.PI)) * (t - e.t < 0.45 ? 1 : 0.5));
      if (t > END) hop = Math.abs(Math.sin((t - END) / BEAT * Math.PI + i)) * 0.6;
      a.scale.setScalar(Math.min(1, s) * (1 + 0.12 * hop)); a.position.y = hop * 0.9;
      const hd = a.userData.head; hd.rotation.z = Math.sin(t * 2 + i) * 0.08; hd.rotation.x = -0.25 * hop;
      a.userData.body.scale.y = 1 + 0.03 * Math.sin(t * 3 + i);
      return;
    }
    for (const e of countEv) if (e.item === i && t >= e.t && t < e.t + 0.5) s *= 1 + 0.45 * Math.sin((t - e.t) / 0.5 * Math.PI);
    a.scale.setScalar(s);
    a.position.y = a.userData.base.y + (SONG.items[i].kind === 'balloon' ? 0.25 : 0.06) * Math.sin(t * (SONG.items[i].kind === 'balloon' ? 1.6 : 3) + i);
    a.rotation.z = Math.sin(t * 2.5 + i) * 0.12;
    if (SONG.items[i].kind === 'star') a.rotation.y = Math.sin(t * 1.8 + i) * 0.45;  // sway, keep facing the camera
  });
  // sparkle bursts when an item appears or is counted
  items.forEach((a, i) => {
    let tb = appearAt[i]; for (const e of countEv) if (e.item === i && t >= e.t) tb = e.t;
    const k = (t - tb) / 0.8; a.getWorldPosition(_v);
    sparks[i].forEach((sp) => { const u = sp.userData; if (!(k >= 0 && k < 1)) { sp.material.opacity = 0; return; }
      const r = u.v * ease(k) * 1.3; sp.position.set(_v.x + Math.cos(u.a) * r, _v.y + Math.sin(u.a) * r + u.b * k, _v.z + 0.6); sp.material.opacity = 1 - k; sp.scale.setScalar(0.55 * (1 - k * 0.5)); });
  });
  // music notes float up from Lulu while she is singing
  notes.forEach((n, k) => { const period = 2.4, ph = (t + k * period / notes.length) % period, tb = t - ph;
    const fb = Math.max(0, Math.min(T.mouth.length - 1, Math.round(tb * 30)));
    let m0 = 0, who = 'lulu'; for (const w in RIGS) { const m = (MOUTHS[w] || [])[fb] || 0; if (m > m0) { m0 = m; who = w; } }
    RIGS[who].head.getWorldPosition(_v);
    if (m0 < 0.12 || ph > 2.0 || t > END) { n.material.opacity = 0; return; }
    const side = k % 2 ? 1 : -1; n.position.set(_v.x + side * (0.9 + ph * 0.35) + Math.sin(ph * 4 + k) * 0.15, _v.y + 0.6 + ph * 1.5, _v.z + 0.3);
    n.material.opacity = Math.min(1, ph * 4) * (1 - ph / 2.0); n.material.rotation = Math.sin(ph * 3 + k) * 0.3; n.scale.setScalar(0.55 + ph * 0.15); });
  // confetti at the end
  const tc = t - END;
  confetti.visible = tc > 0;
  confetti.children.forEach((p) => { const u = p.userData; p.position.set(u.x + Math.sin(t * 2 + u.s) * 0.6, u.y0 - (tc * u.v) % 22, u.z); p.rotation.set(t * 3 + u.r, t * 2 + u.s, 0); });
  renderer.render(scene, camera);

  // ---- overlays
  const ti = t / INTRO;
  titleEl.style.opacity = t < INTRO - 0.4 ? 1 : Math.max(0, 1 - (t - INTRO + 0.4) / 0.4);
  letters.forEach((el, i) => { const k = elastic((t - 0.1 - i * 0.07) / 0.6); el.style.transform = `translateY(${(1 - k) * -300 + Math.sin(t * 5 + i) * 8}px) scale(${0.3 + 0.7 * k})`; });
  titleEl.querySelector('.s').style.transform = `scale(${1 + 0.06 * bounce})`;
  void ti;
  // big label (number / word) on pop and count events
  let num = '', nk = 0;
  for (const e of EV) if (e.label && t >= e.t && t < e.t + 1.1) { num = e.label; nk = (t - e.t) / 1.1; }
  numEl.textContent = num;
  numEl.style.fontSize = num.length > 11 ? '118px' : num.length > 8 ? '135px' : num.length > 3 ? '170px' : '300px';
  numEl.style.opacity = num ? Math.min(1, (1 - nk) * 3) : 0;
  numEl.style.transform = `scale(${0.4 + 0.6 * elastic(nk * 2.2)}) rotate(${Math.sin(nk * 6) * 6}deg)`;
  // karaoke lyrics
  const cur = W.filter((w) => w.start - 0.3 <= t).at(-1);
  const li = cur && t < cur.end + 1.6 && t < END + 0.2 ? cur.line : -1;
  if (li !== shownLine) {
    shownLine = li;
    spans = li < 0 ? [] : W.filter((w) => w.line === li);
    lyricEl.innerHTML = spans.map((w) => `<span>${w.text}</span>`).join('');
    lyricEl.style.setProperty('--stroke', LYRIC_STROKE[(spans[0] || {}).who || 'lulu'] || '#2b3a8f');
  }
  const els = lyricEl.querySelectorAll('span');
  spans.forEach((w, i) => { const on = t >= w.start; els[i].className = on ? 'on' : ''; const k = t >= w.start && t < w.start + 0.25 ? Math.sin((t - w.start) / 0.25 * Math.PI) : 0; els[i].style.transform = `translateY(${-14 * k}px) scale(${1 + 0.12 * k})`; });
  lyricEl.style.opacity = li < 0 ? 0 : 1;
  // end card
  endEl.style.opacity = tc > 0.3 ? Math.min(1, (tc - 0.3) / 0.3) : 0;
  endEl.querySelector('.t').style.transform = `scale(${0.5 + 0.5 * elastic((tc - 0.3) / 0.8)}) rotate(${Math.sin(t * 4) * 4}deg)`;
  return true;
};
window.sceneReady = true;
