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

// sky gradient
{
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#3fa9ff'); gr.addColorStop(0.55, '#8fd6ff'); gr.addColorStop(1, '#e8f8ff');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  scene.background = tx;
}
scene.fog = new THREE.Fog('#cfefff', 60, 160);
scene.add(new THREE.HemisphereLight('#ffffff', '#7cc46a', 1.6));
const sunL = new THREE.DirectionalLight('#fff3d6', 2.6);
sunL.position.set(12, 22, 14); sunL.castShadow = true;
sunL.shadow.mapSize.set(2048, 2048);
Object.assign(sunL.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
sunL.shadow.radius = 4; sunL.shadow.bias = -0.0005;
scene.add(sunL);

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });
const sph = (r, m, seg = 40) => { const x = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m); x.castShadow = true; x.receiveShadow = true; return x; };
const cap = (r, l, m) => { const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 10, 24), m); x.castShadow = true; return x; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---------------------------------------------------------------- landscape
const ground = new THREE.Mesh(new THREE.SphereGeometry(120, 96, 48, 0, Math.PI * 2, 0, 0.5), mat('#6fd16a', { roughness: 0.9 }));
ground.position.y = -120 + 0.0; ground.receiveShadow = true; scene.add(ground);
for (const [x, z, r, c] of [[-40, -70, 38, '#5cc25c'], [35, -80, 45, '#64c96a'], [0, -110, 60, '#7fd67a']]) {
  const h = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), mat(c, { roughness: 0.95 })); h.position.set(x, -r * 0.72, z); scene.add(h);
}
// flowers
const flowerCols = ['#ff7eb6', '#ffd23f', '#ffffff', '#b98cff', '#ff8a4d'];
const petal = new THREE.SphereGeometry(0.16, 10, 8), center = new THREE.SphereGeometry(0.12, 10, 8), stemG = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6);
const flowers = [];
for (let i = 0; i < 90; i++) {
  const a = rnd() * Math.PI * 2, d = 4 + rnd() * 26;
  const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.8 - 2;
  if (Math.hypot(x + 2.5, z - 1) < 2.6 || Math.hypot(x - 4, z + 3) < 3) continue;
  if ((SONG.lines || []).some((l) => l.who && l.who !== 'lulu') && (Math.hypot(x + 1.2, z - 1.8) < 3.4 || (x > 1.2 && x < 8.4 && z > -2.4 && z < 3.6))) continue;
  const f = new THREE.Group(); const col = flowerCols[i % flowerCols.length];
  const s = new THREE.Mesh(stemG, mat('#3a9a3a')); s.position.y = 0.25; f.add(s);
  for (let k = 0; k < 5; k++) { const p = new THREE.Mesh(petal, mat(col)); p.position.set(Math.cos(k * 1.257) * 0.17, 0.52, Math.sin(k * 1.257) * 0.17); p.scale.y = 0.5; f.add(p); }
  const c = new THREE.Mesh(center, mat('#ffcc00')); c.position.y = 0.55; f.add(c);
  f.position.set(x, 0, z); f.scale.setScalar(0.8 + rnd() * 0.6); f.userData.ph = rnd() * 6;
  scene.add(f); flowers.push(f);
}
// clouds
const clouds = [];
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group(); const m = mat('#ffffff', { roughness: 1, emissive: '#dfefff', emissiveIntensity: 0.25 });
  for (let k = 0; k < 5; k++) { const b = sph(1.2 + rnd() * 1.2, m, 20); b.castShadow = false; b.position.set(k * 1.5 - 3, rnd() * 0.8, rnd() * 0.6); g.add(b); }
  g.position.set(-40 + i * 13 + rnd() * 5, 14 + rnd() * 9, -40 - rnd() * 20); g.userData.v = 0.4 + rnd() * 0.5;
  scene.add(g); clouds.push(g);
}
// smiling sun
const sun = new THREE.Group();
{
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshBasicMaterial({ color: '#ffe23d' })); sun.add(disc);
  const rays = new THREE.Group();
  for (let k = 0; k < 12; k++) { const r = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 3), new THREE.MeshBasicMaterial({ color: '#ffc21a' })); r.position.set(Math.cos(k * Math.PI / 6) * 5.3, Math.sin(k * Math.PI / 6) * 5.3, -0.05); r.rotation.z = k * Math.PI / 6 - Math.PI / 2; rays.add(r); }
  sun.add(rays); sun.userData.rays = rays;
  const eyeM = new THREE.MeshBasicMaterial({ color: '#5a3a10' });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), eyeM); e.position.set(s * 1.4, 0.8, 0.02); e.scale.y = 1.3; sun.add(e); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.22, 8, 30, Math.PI), eyeM); smile.rotation.z = Math.PI; smile.position.set(0, -0.2, 0.02); sun.add(smile);
  for (const s of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: '#ff9a5a' })); ch.position.set(s * 2.4, -0.4, 0.01); sun.add(ch); }
  sun.position.set(14, 31, -45); scene.add(sun);
}

// ---------------------------------------------------------------- apple tree
const CANOPY = [[0, 7.2, 0, 3.0], [-2.2, 6.3, 0.4, 2.2], [2.2, 6.4, 0.3, 2.3], [-1.1, 8.6, -0.3, 2.1], [1.3, 8.5, 0.2, 2.0], [0, 6.0, 1.4, 2.2], [0.1, 9.3, 0.4, 1.5]];
const tree = new THREE.Group(); tree.position.set(2.7, 0, -2.6); scene.add(tree);
{
  const bark = mat('#8a5a2b', { roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 5, 20), bark); trunk.position.y = 2.5; trunk.castShadow = true; tree.add(trunk);
  for (const [a, l] of [[0.7, 2], [-0.8, 1.7]]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, l, 12), bark); br.position.set(Math.sin(a) * 0.7, 4.6, 0); br.rotation.z = -a; br.castShadow = true; tree.add(br); }
  const leaf = [mat('#3fb44a', { roughness: 0.8 }), mat('#4fc955', { roughness: 0.8 }), mat('#37a443', { roughness: 0.8 })];
  for (const [x, y, z, r] of CANOPY) {
    const b = sph(r, leaf[Math.round(Math.abs(x * 3 + y)) % 3], 32); b.position.set(x, y, z); tree.add(b);
  }
}
// put each apple on the outside of the foliage: walk outward from the crown centre until clear of every leaf ball
const appleSpots = [[-0.45, -0.3, 0.84], [0.55, -0.15, 0.82], [0.0, 0.3, 0.95], [-0.8, 0.15, 0.58], [0.8, 0.4, 0.45], [-0.3, 0.6, 0.7], [0.4, -0.45, 0.75], [-0.95, -0.35, 0.45], [0.95, -0.1, 0.4], [0.2, 0.75, 0.6]].map((d) => {
  const n = Math.hypot(...d), dir = d.map((v) => v / n);
  for (let r = 2; r < 7; r += 0.05) {
    const p = [dir[0] * r, 7.2 + dir[1] * r, dir[2] * r];
    if (CANOPY.every(([x, y, z, rr]) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) > rr + 0.3)) return p;
  }
  return [0, 7, 3];
});

// cartoon fruits with happy faces, sitting on a picnic blanket
function fruitFace(g, y, z, w = 0.2) {
  animalEyes(g, y, z, w, 0.1);
  const sm = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 8, 16, Math.PI), mat('#5a2a1a')); sm.rotation.z = Math.PI; sm.position.set(0, y - 0.2, z + 0.02); g.add(sm);
  for (const s of [-1, 1]) { const c = sph(0.08, mat('#ff7a8a', { transparent: true, opacity: 0.7 }), 10); c.scale.set(1, 0.6, 0.3); c.position.set(s * (w + 0.12), y - 0.14, z - 0.03); g.add(c); }
}
function lathe(points, m) { const x = new THREE.Mesh(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), 40), m); x.castShadow = true; return x; }
function leafOn(g, x, y, z, rz = -0.6) { const lf = sph(0.22, mat('#3fbf4a'), 12); lf.scale.set(1, 0.3, 0.55); lf.position.set(x, y, z); lf.rotation.z = rz; g.add(lf); }
function makeFruit(kind) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body); let head = body;
  if (kind === 'banana') {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.72, 1.15, 0), new THREE.Vector3(0, 0.05, 0.2), new THREE.Vector3(0.72, 1.15, 0));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.32, 24, false), mat('#ffd83a', { roughness: 0.45 })); tube.castShadow = true; body.add(tube);
    for (const [x, sx] of [[-0.72, -1], [0.72, 1]]) { const e = sph(0.32, mat('#ffd83a', { roughness: 0.45 }), 16); e.position.set(x, 1.15, 0); body.add(e); const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.3, 10), mat('#6b4a20')); tip.position.set(x + sx * 0.1, 1.42, 0); tip.rotation.z = -sx * 0.5; body.add(tip); }
    const face = new THREE.Group(); face.position.set(0, 0.5, 0.3); body.add(face); fruitFace(face, 0.05, 0.16, 0.16); head = face;
  } else if (kind === 'orange') {
    const o = sph(0.85, mat('#ff9a1f', { roughness: 0.65 }), 40); o.position.y = 0.85; body.add(o);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 8), mat('#6b4a20')); st.position.y = 1.72; body.add(st); leafOn(body, 0.22, 1.78, 0);
    const face = new THREE.Group(); face.position.set(0, 0.85, 0.72); body.add(face); fruitFace(face, 0.08, 0.08, 0.24); head = face;
  } else if (kind === 'strawberry') {
    const b = lathe([[0, 0], [0.25, 0.08], [0.55, 0.45], [0.78, 0.95], [0.8, 1.25], [0.6, 1.5], [0, 1.58]], mat('#ff3348', { roughness: 0.4 })); body.add(b);
    for (let k = 0; k < 36; k++) { const yy = 0.3 + (k % 9) * 0.12, r = 0.25 + 0.55 * Math.min(1, yy / 1.0), a = k * 2.4; if (Math.cos(a) > 0.55 && yy > 0.55 && yy < 1.15) continue; const sd = sph(0.04, mat('#ffe066'), 6); sd.position.set(Math.sin(a) * r * 0.98, yy, Math.cos(a) * r * 0.98); body.add(sd); }
    for (let k = 0; k < 6; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 6), mat('#3fbf4a')); lf.position.set(Math.cos(k * 1.05) * 0.3, 1.58, Math.sin(k * 1.05) * 0.3); lf.rotation.set(Math.sin(k * 1.05) * 1.3, 0, -Math.cos(k * 1.05) * 1.3); body.add(lf); }
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.25, 8), mat('#3a9a3a')); st.position.y = 1.72; body.add(st);
    const face = new THREE.Group(); face.position.set(0, 0.85, 0.74); body.add(face); fruitFace(face, 0.05, 0.05, 0.2); head = face;
  } else { // pear
    const b = lathe([[0, 0], [0.55, 0.06], [0.8, 0.4], [0.82, 0.75], [0.6, 1.1], [0.42, 1.45], [0.36, 1.75], [0.2, 1.95], [0, 2.0]], mat('#b6d94a', { roughness: 0.5 })); body.add(b);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.35, 8), mat('#6b4a20')); st.position.y = 2.1; st.rotation.z = 0.2; body.add(st); leafOn(body, 0.25, 2.15, 0);
    const face = new THREE.Group(); face.position.set(0, 0.7, 0.76); body.add(face); fruitFace(face, 0.05, 0.03, 0.22); head = face;
  }
  g.userData.head = head; g.userData.body = body;
  return g;
}
const FRUIT_SPOTS = [[3.4, 0.9], [4.6, 0.2], [5.7, 0.9], [6.8, 0.2], [4.0, -0.9], [6.2, -0.9]];
const ANIMAL_SPOTS = [[3.0, 0.6], [4.3, -0.2], [5.6, 0.6], [6.8, -0.2], [3.7, -1.4], [6.2, -1.5]];
function makeItem(it, i) {
  if (GROUND_KINDS.includes(it.kind)) {
    const fr = FRUIT_KINDS.includes(it.kind); const g = fr ? makeFruit(it.kind) : makeAnimal(it.kind); const [x, z] = (fr ? FRUIT_SPOTS : ANIMAL_SPOTS)[i % ANIMAL_SPOTS.length];
    g.position.set(x, 0, z); g.rotation.y = -0.25; g.scale.setScalar(0); scene.add(g); g.userData.base = g.position.clone(); g.userData.animal = true;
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
    const m = new THREE.Mesh(geo, mat(color || '#ffd23f', { roughness: 0.3, emissive: color || '#ffd23f', emissiveIntensity: 0.25 })); m.castShadow = true; g.add(m);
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

// ---------------------------------------------------------------- characters (original designs)
// SONG.cast: who is on screen. Default: Lulu alone. With Bobo, the two friends stand side by side.
const CAST = SONG.cast || [...new Set((SONG.lines || []).map((l) => l.who || 'lulu').concat(['lulu']).flatMap((w) => (w === 'both' ? ['lulu', 'bobo'] : [w])))];
const DUO = CAST.includes('bobo');
const fur = mat('#fff6ee', { roughness: 0.75 }), pink = mat('#ffb3c7', { roughness: 0.6 }), dress = mat('#7ec8ff', { roughness: 0.6 }), dark = mat('#1d1b2e', { roughness: 0.15 });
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
if (DUO) { RIGS.bobo = buildBobo(); scene.add(RIGS.bobo.g); RIGS.lulu.g.position.set(-2.7, 0, 1.7); RIGS.lulu.g.rotation.y = 0.22; RIGS.bobo.g.position.set(0.3, 0, 2.0); RIGS.bobo.g.rotation.y = -0.18; }
else RIGS.lulu.g.position.set(-1.7, 0, 1.6);
const L = RIGS.lulu;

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
// ---------------------------------------------------------------- farm animals (items of kind cow / duck / pig / sheep)
const ANIMAL_KINDS = ['cow', 'duck', 'pig', 'sheep'], FRUIT_KINDS = ['banana', 'orange', 'strawberry', 'pear'];
const GROUND_KINDS = [...ANIMAL_KINDS, ...FRUIT_KINDS];
const hasAnimals = (SONG.items || []).some((it) => GROUND_KINDS.includes(it.kind));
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
const items = (SONG.items || []).map(makeItem);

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
items.forEach((g, i) => { if (g.userData.animal) { const p = g.userData.base; const fr = FRUIT_KINDS.includes(SONG.items[i].kind); SHOTS['item' + i] = fr ? [[p.x + 0.6, 2.4, p.z + 7.2], [p.x + 0.2, 1.05, p.z]] : [[p.x + 0.9, 3.0, p.z + 9.0], [p.x + 0.3, 1.4, p.z]]; } });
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
  flowers.forEach((f) => { f.rotation.z = Math.sin(t * 2.2 + f.userData.ph) * 0.12; });
  tree.children.forEach((c) => { if (c.type === 'Mesh' && c.geometry.type === 'SphereGeometry') c.scale.setScalar(1 + 0.015 * Math.sin(t * 2 + c.position.x)); });
  // characters: bounce to the beat, talk, wave
  const inCount = countEv.some((e) => t > e.t - 0.3 && t < e.t + BEAT);
  const finale = t > lineStart(nLines - 1) - 0.2;
  Object.entries(RIGS).forEach(([who, R], ri) => {
    const mo = (MOUTHS[who] || [])[fi] || 0, ph = ri * 0.5;
    const bnc = Math.pow(Math.abs(Math.sin(Math.PI * (beat + ph))), 0.7);
    const talking = mo > 0.05;
    R.g.position.y = 0.12 * bnc;
    const [bx, by, bz] = R.bodyScale;
    R.body.scale.set(bx + 0.04 * (1 - bnc), by - 0.05 * (1 - bnc), bz);
    R.head.rotation.z = Math.sin((beat + ph) * Math.PI) * 0.09;
    R.head.rotation.x = -0.05 + 0.04 * mo;
    R.head.rotation.y = Math.sin(t * 0.7 + ri * 2) * 0.15 + (DUO ? (who === 'lulu' ? 0.12 : -0.12) * (talking ? 0 : 1) : 0);
    R.mouth.scale.set(1 - 0.25 * mo, 0.15 + 1.05 * mo, 0.4);
    if (R.tooth) R.tooth.position.y = R.toothY + 0.02 * mo;
    for (const s of [-1, 1]) {
      R['ear' + s].rotation.z = -s * (R.earBase + R.earSwing * Math.sin((beat + ph) * Math.PI + s));
      R['ear' + s].rotation.x = -0.1 + 0.1 * bnc;
      R['eye' + s].scale.y = ((t + ri * 1.3) % 3.7) < 0.12 ? 0.15 : 1;
    }
    // arms: wave on the beat; both up for the counting & finale
    R['arm1'].rotation.z = inCount || finale ? 2.6 + Math.sin(t * 8 + ri) * 0.25 : 0.4 + 0.5 * Math.max(0, Math.sin((beat + ph) * Math.PI)) + (talking ? 0.3 : 0);
    R['arm-1'].rotation.z = finale ? -2.6 - Math.sin(t * 8 + ri) * 0.25 : -0.35 - 0.25 * Math.max(0, Math.sin((beat + ph) * Math.PI + 1)) - (talking ? 0.2 : 0);
  });
  // items pop in on their word, then bounce when counted
  items.forEach((a, i) => {
    let s = elastic((t - appearAt[i]) / 0.7);
    for (const e of countEv) if (e.item === i && t >= e.t && t < e.t + 0.5) s *= 1 + 0.45 * Math.sin((t - e.t) / 0.5 * Math.PI);
    if (a.userData.animal) {
      let hop = 0;
      for (const e of EV) if (e.item === i && e.t > appearAt[i] + 0.1 && t >= e.t && t < e.t + 0.9) hop = Math.max(hop, Math.sin((t - e.t) / 0.45 * Math.PI) * (t - e.t < 0.45 ? 1 : 0.5));
      a.scale.setScalar(Math.min(1, s) * (1 + 0.12 * Math.abs(hop)) );
      a.position.y = Math.abs(hop) * 0.9;
      const hd = a.userData.head; hd.rotation.z = Math.sin(t * 2 + i) * 0.08; hd.rotation.x = -0.25 * Math.abs(hop);
      a.userData.body.scale.y = 1 + 0.03 * Math.sin(t * 3 + i);
      return;
    }
    a.scale.setScalar(s);
    a.position.y = a.userData.base.y + (SONG.items[i].kind === 'balloon' ? 0.25 : 0.06) * Math.sin(t * (SONG.items[i].kind === 'balloon' ? 1.6 : 3) + i);
    a.rotation.z = Math.sin(t * 2.5 + i) * 0.12;
    if (SONG.items[i].kind === 'star') a.rotation.y = t * 1.5 + i;
  });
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
  numEl.style.fontSize = num.length > 3 ? '170px' : '300px';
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
