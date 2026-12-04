// Hand-authored hero models (built in code, one builder per hero).
// Convention: character faces +Z, Y up. Units are pre-scale world units
// (view.js scales heroes by 1.35). See anatomy.js for the rig.
import { GEO, part, node, frame, onDraw, swayDown, isPortrait } from './kit.js';
import { anatomy } from './anatomy.js';

const PI = Math.PI;
const S = (c, o = {}) => ({ c, ...o });
const glowS = (c, e = 2) => ({ c, e, r: 0.4 });
const halo = (c, o = 0.35) => ({ c, glow: true, o });

// ------------------------------------------------------------ shared pieces
function leaf(len, wid, tip = 0.2) {
  const pts = [];
  const n = 7;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([wid * Math.sin(PI * t) * (1 - t * tip), t * len]); }
  for (let i = n - 1; i > 0; i--) { const t = i / n; pts.push([-wid * Math.sin(PI * t) * (1 - t * tip), t * len]); }
  return pts;
}
function ringY(parent, r, t, spec, y, scl = [1, 1, 1], pos = [0, 0, 0]) {
  return part(parent, GEO.tor(r, t, 6, 24), spec, [pos[0], y, pos[2]], [PI / 2, 0, 0], scl);
}
// Layered shoulder guard on an arm pivot.
function pauldron(arm, side, spec, trim, o = {}) {
  const r = o.r ?? 0.2, n = o.layers ?? 3, tilt = o.tilt ?? 0.38;
  const f = frame(arm, [side * (o.dx ?? 0.03), o.dy ?? 0.05, 0], [0, 0, -side * tilt]);
  for (let i = 0; i < n; i++) {
    const rr = r * (1 - i * 0.12);
    part(f, GEO.hemi(rr, 16, 6, PI * 0.56), spec, [side * i * 0.03, -i * 0.085, 0], [0, 0, 0], [1.12, 0.72, 1.02]);
    if (trim) part(f, GEO.band(rr * 1.015, PI * 0.47, PI * 0.09, 16), trim, [side * i * 0.03, -i * 0.085, 0], [0, 0, 0], [1.12, 0.72, 1.02]);
  }
  return f;
}
function spin(nd, speed, bob = 0) {
  return () => onDraw(nd, (t) => { nd.rotation.y = t * speed; if (bob) nd.position.y = (nd.userData.y0 ??= nd.position.y) + Math.sin(t * 2.1) * bob; });
}
// Wrist follow-through: weapon tilts further with the arm swing.
function flick(P, w, arm = 'armR', k = 0.3) {
  const base = w.rotation.x;
  return () => onDraw(w, (t, renderer) => { if (!isPortrait(renderer)) w.rotation.x = base + k * Math.min(0, P[arm].rotation.x + 0.3); });
}
function cloak(torso, spec, o = {}) {
  const cape = node(torso, 0, o.y ?? 0.76, o.z ?? -0.2);
  const len = o.len ?? 1.2;
  part(cape, GEO.cloth(o.wTop ?? 0.6, o.wBot ?? 0.85, len, o.wrap ?? 0.16, 6, 8, o.hem), { ...spec, s: swayDown(0, len, 1.5, o.sway ?? 1) });
  cape.rotation.x = 0.15;
  return cape;
}
function belt(parent, y, r, spec, buckle, scl = [1, 1, 0.78]) {
  part(parent, GEO.cyl(r, r * 1.02, 0.07, 18, true), spec, [0, y, 0], [0, 0, 0], scl);
  part(parent, GEO.tor(r, 0.012, 4, 20), spec, [0, y + 0.035, 0], [PI / 2, 0, 0], scl);
  if (buckle) part(parent, GEO.box(0.1, 0.08, 0.03), buckle, [0, y, r * scl[2] + 0.01]);
}

// ======================================================================= KAELEN
function knight(c) {
  const gold = S(c.primary, { m: 0.55, r: 0.3 });
  const mail = S('#8f949e', { m: 0.45, r: 0.45 });
  const white = S(c.secondary, { r: 0.6 });
  const ember = glowS(c.accent, 1.8);
  const leather = S('#5e3b22', { r: 0.8 });
  const A = anatomy({
    skin: c.skin, bulk: 1.06,
    pelvis: mail, thigh: mail, knee: gold, shin: gold, boot: gold, bootH: 0.16,
    chest: gold, upper: mail, shoulder: mail, fore: gold, hand: S('#c9cdd4', { m: 0.55, r: 0.3 }),
    face: { eyeColor: '#2a5aa0', brow: '#b07a3a' },
    chestProfile: [[0, 0], [0.245, 0], [0.255, 0.12], [0.24, 0.26], [0.275, 0.42], [0.315, 0.56], [0.325, 0.64], [0.28, 0.74], [0.17, 0.8], [0.07, 0.84], [0, 0.84]],
  });
  const { root, P, fz } = A;
  const T = P.torso;
  // breastplate keel + sun emblem
  part(T, GEO.box(0.03, 0.3, 0.04), gold, [0, 0.3, fz(0.3, -0.005)], [-0.12, 0, 0]);
  const emb = frame(T, [0, 0.52, fz(0.52, 0.0)], [-0.25, 0, 0]);
  part(emb, GEO.cyl(0.07, 0.07, 0.03, 16), ember, [0, 0, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; part(emb, GEO.cone(0.022, 0.09, 4), gold, [Math.cos(a) * 0.105, Math.sin(a) * 0.105, -0.004], [0, 0, a - PI / 2], [1, 1, 0.4]); }
  // gorget
  part(T, GEO.lathe([[0.1, 0.76], [0.19, 0.74], [0.16, 0.84], [0.09, 0.9]], 16), gold, [0, 0, 0], [0, 0, 0], [1.1, 1, 0.85]);
  // belt + tabard
  belt(T, 0.03, 0.255, leather, gold, [1.06, 1, 0.78]);
  part(T, GEO.cloth(0.34, 0.3, 0.6, -0.06, 3, 5, (u) => 0.1 * (1 - Math.abs(u - 0.5) * 2)), { ...white, s: swayDown(-0.05, 0.65, 1.5, 0.7) }, [0, 0.02, fz(0.02, 0.005)]);
  part(T, GEO.cyl(0.05, 0.05, 0.015, 12), S(c.accent, { e: 1.2 }), [0, -0.18, fz(0.02, 0.012)], [PI / 2, 0, 0]);
  part(P.body, GEO.cloth(0.34, 0.38, 0.62, 0.06, 3, 4), { ...white, s: swayDown(0, 0.6, 1.5, 0.7) }, [0, 0.12, -0.215], [0, PI, 0]);
  // tassets
  for (const s of [-1, 1]) part(P.body, GEO.hemi(0.16, 12, 5, PI * 0.45), gold, [s * 0.2, 0.04, 0.02], [0, 0, s * 0.5], [0.9, 1.2, 0.9]);
  // knee cops / greave ridges
  for (const leg of [P.legL, P.legR]) { part(leg, GEO.sph(0.095, 10, 8), gold, [0, -0.46, 0.04], [0, 0, 0], [1, 1, 0.8]); part(leg, GEO.cone(0.03, 0.08, 4), ember, [0, -0.46, 0.13], [PI / 2, 0, 0]); }
  // pauldrons
  for (const s of [-1, 1]) {
    const arm = s < 0 ? P.armL : P.armR;
    pauldron(arm, s, gold, S(c.accent, { e: 0.9, m: 0.3, r: 0.4 }), { r: 0.21, layers: 3 });
    part(arm, GEO.lathe([[0.075, 0.02], [0.08, -0.05], [0.072, -0.12]], 12), gold, [0, -0.32, 0.03], [-0.28, 0, 0], [1.12, 1, 1.12]);
  }
  // helmet: domed sallet with open face, cheek guards, nasal, sun-ray crown
  const H = P.head;
  part(H, GEO.lathe([[0.02, 0.36], [0.12, 0.34], [0.195, 0.27], [0.215, 0.16], [0.215, 0.12], [0.0, 0.12]], 18), gold, [0, 0, -0.005], [0, 0, 0], [1, 1, 1.08]);
  part(H, GEO.lathe([[0.216, 0.14], [0.218, 0.04], [0.205, -0.06], [0.17, -0.1]], 18, 0.95, PI * 2 - 1.9), gold, [0, 0, 0], [0, 0, 0], [1, 1, 1.08]);
  part(H, GEO.box(0.03, 0.12, 0.03), gold, [0, 0.13, 0.22]);
  part(H, GEO.band(0.218, PI * 0.36, PI * 0.06, 18), S(c.accent, { e: 0.8 }), [0, 0.12, 0], [0, 0, 0], [1, 1, 1.08]);
  const crown = frame(H, [0, 0.2, -0.13]);
  for (let i = 0; i < 9; i++) {
    const a = PI * 0.1 + (i / 8) * PI * 0.8;
    const L = i % 2 ? 0.16 : 0.26;
    part(crown, GEO.cone(0.022, L, 4), ember, [Math.cos(a) * (0.24 + L / 2), Math.sin(a) * (0.24 + L / 2) - 0.02, 0], [0, 0, a - PI / 2], [1, 1, 0.35]);
  }
  part(crown, GEO.tor(0.24, 0.012, 4, 24, PI), gold, [0, -0.02, 0]);
  // cape
  P.cape = cloak(T, S('#b8461f', { r: 0.75 }), { len: 1.28, wTop: 0.62, wBot: 0.9 });
  for (const s of [-1, 1]) part(T, GEO.cyl(0.045, 0.045, 0.03, 12), gold, [s * 0.26, 0.76, -0.14], [PI / 2, 0, 0]);
  // Dawnblade
  const sw = node(P.handR, 0, 0, 0);
  part(sw, GEO.cyl(0.026, 0.028, 0.26, 10), leather, [0, 0, 0.02], [PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) part(sw, GEO.tor(0.029, 0.007, 4, 10), gold, [0, 0, -0.06 + i * 0.07]);
  part(sw, GEO.sph(0.045, 10, 8), gold, [0, 0, -0.13]);
  part(sw, GEO.oct(0.03), ember, [0, 0, -0.17]);
  part(sw, GEO.shape([[-0.23, 0.04], [-0.06, 0.0], [0, 0.02], [0.06, 0.0], [0.23, 0.04], [0.25, -0.01], [0.06, -0.03], [-0.06, -0.03], [-0.25, -0.01]], 0.05, 0.01), gold, [0, 0, 0.17], [PI / 2, 0, 0]);
  part(sw, GEO.cyl(0.04, 0.04, 0.07, 14), ember, [0, 0, 0.17], [0, 0, PI / 2]);
  const blade = frame(sw, [0, 0, 0.19], [0, -PI / 2, 0]);
  part(blade, GEO.shape([[0, -0.05], [1.12, -0.04], [1.3, 0], [1.12, 0.04], [0, 0.05]], 0.022, 0.008, 2), S('#fff2d2', { m: 0.6, r: 0.22, e: 0.25 }), [0, 0, 0]);
  part(blade, GEO.box(1.02, 0.018, 0.034), glowS(c.accent, 2.4), [0.54, 0, 0]);
  part(blade, GEO.box(1.1, 0.07, 0.01), halo(c.accent, 0.18), [0.6, 0, 0]);
  sw.rotation.x = -0.45;
  P.weapon = sw;
  return { root, P, post: [flick(P, sw)] };
}

// ======================================================================= LYRA
function starweaver(c) {
  const robe = S(c.primary, { r: 0.7 });
  const deep = S('#2c3a8f', { r: 0.75 });
  const pale = S(c.secondary, { r: 0.6 });
  const silver = S('#e8ecf8', { m: 0.5, r: 0.3 });
  const star = glowS(c.accent, 2.2);
  const hair = S('#e9eefc', { r: 0.5 });
  const A = anatomy({
    skin: c.skin, bulk: 0.9,
    pelvis: robe, thigh: robe, shin: robe, boot: S('#33406e', { r: 0.6 }), bootH: 0.08,
    chest: pale, upper: robe, fore: robe,
    face: { eyeColor: '#3a6aff', irisGlow: 0.9, brow: '#c8d0e8', browTilt: -0.05, lip: '#b0606a' },
    chestProfile: [[0, 0], [0.22, 0], [0.225, 0.12], [0.205, 0.26], [0.24, 0.42], [0.275, 0.55], [0.28, 0.64], [0.24, 0.74], [0.14, 0.8], [0.065, 0.83], [0, 0.83]],
  });
  const { root, P } = A;
  const T = P.torso, B = P.body;
  // flowing robe skirt with pale front panel, glowing hem and star dust
  const skirt = [[0.27, 0.14], [0.3, 0.0], [0.36, -0.3], [0.45, -0.65], [0.56, -0.98], [0.5, -1.0]];
  part(B, GEO.lathe(skirt, 20), { ...robe, s: swayDown(-0.1, 0.9, 1.6, 0.8) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.88]);
  part(B, GEO.lathe(skirt.map(([r, y]) => [r + 0.012, y]), 10, -0.45, 0.9), { ...pale, s: swayDown(-0.1, 0.9, 1.6, 0.8) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.88]);
  part(B, GEO.tor(0.535, 0.018, 5, 28), { ...star, e: 1.4, s: 0.8 }, [0, -0.97, 0], [PI / 2, 0, 0], [1, 0.88, 1]);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996, y = -0.2 - ((i * 0.37) % 0.75);
    const rr = 0.3 + (-y / 0.98) * 0.25 + 0.012;
    part(B, GEO.oct(0.022 + (i % 3) * 0.006), { ...star, s: Math.min(1, (-y - 0.1) / 0.9) ** 1.6 * 0.8 }, [Math.sin(a) * rr, y, Math.cos(a) * rr * 0.88]);
  }
  // bodice details: sash, star brooch, high collar, shoulder mantle
  belt(T, 0.06, 0.225, S(c.accent, { e: 0.35, r: 0.5 }), null, [0.9, 1, 0.66]);
  part(T, GEO.oct(0.045), star, [0, 0.07, 0.165], [0, 0, 0], [1, 1.4, 0.6]);
  part(T, GEO.cone(0.03, 0.42, 4), deep, [0, 0.4, 0.19], [PI - 0.08, 0, 0], [1.6, 1, 0.4]);
  part(T, GEO.lathe([[0.14, 0.76], [0.13, 0.86], [0.15, 1.0], [0.17, 1.06]], 16, PI / 2 + 0.3, PI - 0.6), deep, [0, 0, -0.01]);
  part(T, GEO.lathe([[0.15, 0.82], [0.3, 0.74], [0.37, 0.6], [0.36, 0.55]], 20), robe, [0, 0, 0], [0, 0, 0], [0.92, 1, 0.75]);
  for (const s of [-1, 1]) {
    const fore = s < 0 ? P.foreL : P.foreR;
    part(fore, GEO.lathe([[0.075, 0.0], [0.085, -0.12], [0.12, -0.25], [0.125, -0.29]], 14), { ...robe, s: swayDown(0, 0.3, 1, 0.3) }, [0, -0.02, 0]);
    part(fore, GEO.band(0.126, PI * 0.48, PI * 0.04), S(c.secondary, { e: 0.3 }), [0, -0.31, 0], [0, 0, 0], [1, 0.4, 1]);
  }
  // long silver hair, circlet with star
  const H = P.head;
  A.hair(hair, { y0: 0.2 });
  part(H, GEO.lathe([[0.19, 0.22], [0.215, 0.05], [0.22, -0.2], [0.2, -0.45], [0.12, -0.52]], 14, PI / 2 + 0.25, PI - 0.5), { ...hair, s: swayDown(0.0, 0.5, 1.3, 0.6) }, [0, 0, -0.02]);
  for (const s of [-1, 1]) part(H, GEO.tube([[s * 0.15, 0.28, 0.12], [s * 0.19, 0.12, 0.13], [s * 0.18, -0.05, 0.08], [s * 0.15, -0.22, 0.05]], 0.032, 0.012, 10, 6), { ...hair, s: swayDown(0.1, 0.3, 1, 0.3) });
  part(H, GEO.tor(0.198, 0.01, 4, 26), silver, [0, 0.2, 0.0], [PI / 2 - 0.25, 0, 0], [1, 1.08, 1]);
  part(H, GEO.oct(0.035), star, [0, 0.235, 0.2], [0, 0, 0], [1, 1.5, 0.6]);
  // night cape with stars
  const cape = cloak(T, deep, { len: 1.15, wTop: 0.5, wBot: 0.82, hem: (u) => 0.1 * Math.abs(Math.sin(u * PI * 3)) });
  for (let i = 0; i < 9; i++) { const y = -0.2 - (i * 0.11); const x = Math.sin(i * 2.1) * (0.18 + i * 0.02); part(cape, GEO.oct(0.02), { ...star, s: Math.min(1, -y / 1.15) ** 1.5 }, [x, y, -0.02 + 0.16 * (x / 0.35) ** 2 * (1 - (-y / 1.15) * 0.5)]); }
  P.cape = cape;
  // astral staff: silver shaft, crescent head cradling a star, orbiting astrolabe rings
  const st = node(P.handR, 0, 0, 0);
  part(st, GEO.tube([[0, -0.55, 0], [0.01, 0.2, 0.0], [-0.01, 0.9, 0], [0, 1.28, 0]], 0.028, 0.034, 12, 7), S('#4a5a9a', { m: 0.3, r: 0.45 }));
  for (const y of [-0.5, 0.0, 0.55, 1.25]) part(st, GEO.tor(0.036, 0.012, 4, 12), silver, [0, y, 0], [PI / 2, 0, 0]);
  part(st, GEO.cone(0.03, 0.12, 8), silver, [0, -0.6, 0], [PI, 0, 0]);
  part(st, GEO.tor(0.2, 0.03, 6, 24, PI * 1.45), silver, [0, 1.48, 0], [0, 0, -PI * 0.225 - PI / 2]);
  for (const s of [-1, 1]) part(st, GEO.cone(0.025, 0.09, 6), silver, [s * 0.15, 1.62, 0], [0, 0, -s * 0.5]);
  const orb = node(st, 0, 1.48, 0);
  part(orb, GEO.oct(0.085), star, [0, 0, 0], [0, PI / 4, 0], [1, 1.5, 1]);
  part(orb, GEO.oct(0.07), star, [0, 0, 0], [0, 0, PI / 4], [1.5, 1, 1]);
  part(orb, GEO.sph(0.16, 10, 8), halo(c.accent, 0.16));
  P.orb = orb;
  const astro = node(st, 0, 1.48, 0);
  part(astro, GEO.tor(0.3, 0.009, 4, 32), S(c.accent, { e: 1.2, m: 0.4 }), [0, 0, 0], [PI / 2 + 0.5, 0, 0]);
  part(astro, GEO.tor(0.26, 0.009, 4, 32), S('#ffe9a8', { e: 1, m: 0.5 }), [0, 0, 0], [PI / 2 - 0.6, 0.6, 0]);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; part(astro, GEO.oct(0.03), star, [Math.cos(a) * 0.38, Math.sin(a * 2) * 0.06, Math.sin(a) * 0.38]); }
  st.rotation.x = 0.2;
  P.weapon = st;
  st.userData.axis = 'y';
  P.float = true;
  return { root, P, post: [spin(astro, 1.3)] };
}

// ======================================================================= THORNE
function ironwall(c) {
  const steel = S(c.primary, { m: 0.55, r: 0.32 });
  const dark = S(c.secondary, { m: 0.45, r: 0.45 });
  const rune = glowS(c.accent, 2.2);
  const wood = S('#5b4430', { r: 0.85 });
  const iron = S('#3a3f47', { m: 0.6, r: 0.4 });
  const A = anatomy({
    skin: c.skin, bulk: 1.35, scale: 1.12,
    pelvis: dark, thigh: dark, knee: steel, shin: steel, boot: steel, bootH: 0.2,
    chest: steel, upper: dark, shoulder: dark, fore: steel, hand: iron,
    face: { features: false },
    chestProfile: [[0, 0], [0.25, 0], [0.26, 0.12], [0.255, 0.26], [0.29, 0.42], [0.33, 0.56], [0.34, 0.64], [0.3, 0.74], [0.18, 0.8], [0.08, 0.84], [0, 0.84]],
  });
  const { root, P, fz } = A;
  const T = P.torso, B = P.body;
  // plate bands + glowing core
  for (const y of [0.2, 0.32]) ringY(T, 0.258, 0.018, dark, y, [1.35, 1.35 * 0.7, 1]);
  const core = frame(T, [0, 0.52, fz(0.52, -0.01)], [-0.2, 0, 0]);
  part(core, GEO.cyl(0.075, 0.075, 0.06, 6), rune, [0, 0, 0.01], [PI / 2, 0, 0]);
  part(core, GEO.cyl(0.11, 0.11, 0.05, 6), iron, [0, 0, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; part(core, GEO.sph(0.018, 6, 4), steel, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.01]); }
  part(T, GEO.box(0.5, 0.05, 0.04), dark, [0, 0.66, fz(0.66, -0.02)], [-0.5, 0, 0]);
  // massive gorget
  part(T, GEO.lathe([[0.12, 0.72], [0.27, 0.72], [0.25, 0.86], [0.16, 0.96], [0.1, 0.96]], 18), steel, [0, 0, 0], [0, 0, 0], [1, 1, 0.9]);
  // tassets
  belt(T, 0.03, 0.26, iron, rune, [1.35, 1, 0.95]);
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    part(B, GEO.box(0.17, 0.3, 0.03), i % 2 ? dark : steel, [Math.sin(a) * 0.37, -0.06, Math.cos(a) * 0.3], [0.18, a, 0]);
  }
  // fortress pauldrons with battlements and runes
  for (const s of [-1, 1]) {
    const arm = s < 0 ? P.armL : P.armR;
    const f = pauldron(arm, s, steel, dark, { r: 0.27, layers: 3, tilt: 0.32 });
    for (let i = 0; i < 3; i++) part(f, GEO.box(0.08, 0.08, 0.08), steel, [s * 0.02 + (i - 1) * 0.11, 0.2, 0]);
    part(f, GEO.box(0.07, 0.07, 0.02), rune, [0, 0.07, 0.25], [-0.5, 0, 0]);
    part(arm, GEO.lathe([[0.08, 0.02], [0.092, -0.08], [0.085, -0.2]], 12), steel, [0, -0.34, 0.03], [-0.28, 0, 0], [1.35, 1, 1.35]);
  }
  // great helm: keep-tower with crenellations and glowing visor cross
  const H = P.head;
  part(H, GEO.lathe([[0.0, -0.1], [0.19, -0.1], [0.215, 0.0], [0.225, 0.2], [0.22, 0.3], [0.2, 0.32], [0.0, 0.34]], 16), steel, [0, 0, 0], [0, 0, 0], [1, 1, 1.05]);
  ringY(H, 0.226, 0.016, dark, 0.06, [1, 1.05, 1]);
  ringY(H, 0.226, 0.016, dark, 0.3, [1, 1.05, 1]);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; part(H, GEO.box(0.09, 0.09, 0.06), steel, [Math.sin(a) * 0.2, 0.38, Math.cos(a) * 0.2], [0, a, 0]); }
  part(H, GEO.box(0.28, 0.026, 0.04), rune, [0, 0.14, 0.222]);
  part(H, GEO.box(0.026, 0.13, 0.04), rune, [0, 0.07, 0.226]);
  part(H, GEO.box(0.32, 0.06, 0.02), halo(c.accent, 0.2), [0, 0.14, 0.235]);
  part(H, GEO.shape([[-0.04, 0], [0.04, 0], [0.025, 0.1], [-0.025, 0.1]], 0.12, 0.01), dark, [0, -0.06, 0.2], [-0.1, 0, 0]);
  // heavy cloak
  P.cape = cloak(T, S('#2a313b', { r: 0.85 }), { len: 1.15, wTop: 0.78, wBot: 0.95, z: -0.24, wrap: 0.2, hem: (u) => 0.08 * ((u * 7) % 1), sway: 0.7 });
  // the fortress gate shield: planks, iron bands, portcullis grid, rune keystone
  const sh = frame(P.handL, [-0.08, 0.14, 0.2], [0, 0.35, 0], 0.8);
  const gate = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * PI; gate.push([Math.cos(a) * 0.5, 0.45 + Math.sin(a) * 0.32]); }
  gate.push([-0.5, -0.78], [0.5, -0.78]);
  part(sh, GEO.shape(gate.reverse(), 0.09, 0.02), wood, [0, 0, 0]);
  for (let i = -2; i <= 2; i++) part(sh, GEO.box(0.012, 1.3, 0.1), S('#3a2a1c', { r: 0.9 }), [i * 0.19, -0.1, 0.005]);
  for (const y of [-0.6, -0.1, 0.4]) part(sh, GEO.box(1.04, 0.07, 0.12), iron, [0, y, 0.01]);
  for (let i = -2; i <= 2; i++) {
    const h = i === 0 ? 1.65 : 1.55 - Math.abs(i) * 0.15;
    part(sh, GEO.box(0.045, h, 0.045), steel, [i * 0.2, -0.02 + (h - 1.55) / 2, 0.08]);
    part(sh, GEO.cone(0.035, 0.12, 4), steel, [i * 0.2, -0.82, 0.08], [PI, 0, 0]);
  }
  for (const y of [-0.38, 0.15]) part(sh, GEO.box(0.94, 0.04, 0.04), steel, [0, y, 0.1]);
  for (let i = 0; i < 6; i++) for (const y of [-0.6, -0.1, 0.4]) part(sh, GEO.sph(0.018, 6, 4), steel, [-0.45 + i * 0.18, y, 0.075]);
  part(sh, GEO.tor(0.13, 0.025, 6, 20), iron, [0, 0.45, 0.1]);
  part(sh, GEO.cyl(0.1, 0.1, 0.04, 6), rune, [0, 0.45, 0.1], [PI / 2, 0, 0]);
  part(sh, GEO.sph(0.18, 10, 8), halo(c.accent, 0.15), [0, 0.45, 0.12], [0, 0, 0], [1, 1, 0.4]);
  P.shield = sh;
  // flanged mace
  const mace = node(P.handR, 0, 0, 0);
  part(mace, GEO.cyl(0.032, 0.035, 0.9, 10), S('#4a3a2a', { r: 0.8 }), [0, 0, 0.3], [PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) part(mace, GEO.tor(0.037, 0.01, 4, 10), iron, [0, 0, -0.05 + i * 0.06]);
  part(mace, GEO.sph(0.05, 10, 8), steel, [0, 0, -0.17]);
  part(mace, GEO.cyl(0.07, 0.07, 0.3, 10), iron, [0, 0, 0.82], [PI / 2, 0, 0]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * PI * 2;
    const fl = frame(mace, [0, 0, 0.82], [0, 0, a]);
    part(fl, GEO.shape([[0, -0.15], [0.1, -0.11], [0.12, 0.06], [0, 0.15]], 0.025, 0.006), steel, [0.04, 0, 0], [PI / 2, 0, 0]);
  }
  part(mace, GEO.cone(0.05, 0.16, 8), steel, [0, 0, 1.03], [PI / 2, 0, 0]);
  ringY(frame(mace, [0, 0, 0.82], [PI / 2, 0, 0]), 0.075, 0.016, rune, 0.13);
  ringY(frame(mace, [0, 0, 0.82], [PI / 2, 0, 0]), 0.075, 0.016, rune, -0.13);
  mace.rotation.x = -0.4;
  P.weapon = mace;
  return { root, P, post: [flick(P, mace)] };
}

// ======================================================================= VEX
function shadowstep(c) {
  const cloth = S(c.primary, { r: 0.8 });
  const black = S(c.secondary, { r: 0.75 });
  const plate = S('#2a2436', { m: 0.55, r: 0.3 });
  const vio = glowS(c.accent, 2.2);
  const strap = S('#241a30', { r: 0.6 });
  const A = anatomy({
    skin: c.skin, bulk: 0.86,
    pelvis: black, thigh: S('#4a3868', { r: 0.7 }), knee: plate, shin: S('#2a2038', { r: 0.7 }), boot: black, bootH: 0.28,
    chest: cloth, upper: S('#4a3868', { r: 0.7 }), fore: black, hand: S('#1e1828', { r: 0.6 }),
    face: { eyes: 'glow', eyeColor: c.accent, brow: '#1a1420', browTilt: -0.3, browY: -0.01 },
    chestProfile: [[0, 0], [0.22, 0], [0.225, 0.12], [0.2, 0.26], [0.235, 0.42], [0.27, 0.55], [0.28, 0.64], [0.24, 0.74], [0.14, 0.8], [0.065, 0.83], [0, 0.83]],
  });
  const { root, P, fz, sx } = A;
  const T = P.torso, B = P.body;
  // crossing straps, buckles, spine rune, belt pouches, knives
  for (const s of [-1, 1]) for (const f of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6, y = 0.7 - t * 0.6, x = s * (0.16 - t * 0.32); pts.push([x, y, f * (fz(y, 0.008) - Math.abs(x) * 0.25)]); }
    part(T, GEO.tube(pts, 0.016, 0.016, 10, 4), strap);
  }
  part(T, GEO.box(0.05, 0.05, 0.02), vio, [0, 0.4, fz(0.4, 0.01)], [0, 0, PI / 4]);
  part(T, GEO.box(0.02, 0.42, 0.015), vio, [0, 0.42, -fz(0.42, 0.0)]);
  belt(T, 0.04, 0.225, strap, S('#8a7aa8', { m: 0.6, r: 0.3 }), [0.86, 1, 0.68]);
  part(T, GEO.tor(0.226, 0.006, 3, 24), vio, [0, 0.005, 0], [PI / 2, 0, 0], [0.87, 0.69, 1]);
  for (const leg of [P.legL, P.legR]) part(leg, GEO.box(0.012, 0.3, 0.012), vio, [(leg === P.legL ? -1 : 1) * 0.105, -0.62, 0.02]);
  for (const s of [-1, 1]) {
    part(T, GEO.box(0.08, 0.09, 0.06), strap, [s * 0.17, 0.0, 0.1], [0, s * 0.5, 0]);
    const leg = s < 0 ? P.legL : P.legR;
    ringY(leg, 0.12, 0.012, strap, -0.2, [0.86, 0.86, 1]);
    for (let i = 0; i < 3; i++) part(leg, GEO.cone(0.016, 0.14, 4), S('#c8c0d8', { m: 0.6, r: 0.3 }), [s * 0.1, -0.2, -0.03 + i * 0.04], [0, 0, s * 0.15]);
    // asymmetric hip cloth
  }
  part(B, GEO.cloth(0.26, 0.3, 0.55, 0.08, 3, 4, (u) => 0.2 * u), { ...cloth, s: swayDown(0, 0.6, 1.4, 0.8) }, [0.08, 0.06, -0.19], [0, PI + 0.4, 0]);
  // wraps on forearms
  for (const fore of [P.foreL, P.foreR]) for (let i = 0; i < 4; i++) ringY(fore, 0.064 - i * 0.004, 0.011, strap, -0.05 - i * 0.055, [0.86, 0.86, 1]);
  // blade-feather pauldron on the left only
  pauldron(P.armL, -1, plate, vio, { r: 0.15, layers: 3, tilt: 0.5 });
  for (let i = 0; i < 3; i++) part(P.armL, GEO.cone(0.03, 0.2 - i * 0.04, 4), plate, [-0.1 - i * 0.02, 0.08 - i * 0.06, -0.06 + i * 0.06], [0, 0, 1.1 + i * 0.15], [1, 1, 0.4]);
  part(P.armR, GEO.hemi(0.11, 12, 5, PI * 0.5), cloth, [0.02, 0.02, 0], [0, 0, -0.35]);
  // hood: deep cowl with a swept-back point, lower-face mask
  const H = P.head;
  part(H, GEO.lathe([[0.2, -0.12], [0.225, 0.0], [0.235, 0.14], [0.215, 0.28], [0.15, 0.37], [0.05, 0.4], [0, 0.4]], 18, 0.8, PI * 2 - 1.6), cloth, [0, 0, -0.01], [0, 0, 0], [1, 1, 1.1]);
  part(H, GEO.lathe([[0.215, 0.24], [0.2, 0.3], [0.15, 0.37], [0.05, 0.4], [0, 0.4]], 10, -0.85, 1.7), cloth, [0, 0, -0.01], [0, 0, 0], [1, 1, 1.1]);
  part(H, GEO.tube([[0, 0.3, -0.12], [0, 0.32, -0.27], [0, 0.18, -0.38]], 0.09, 0.01, 10, 7), { ...cloth, s: 0.2 });
  part(H, GEO.lathe([[0.15, -0.11], [0.172, -0.04], [0.185, 0.05], [0.188, 0.085]], 16, -1.25, 2.5), black, [0, 0, 0.005], [0, 0, 0], [0.97, 1, 1.07]);
  part(H, GEO.box(0.2, 0.008, 0.01), vio, [0, 0.03, 0.2]);
  part(H, GEO.box(0.22, 0.05, 0.01), halo(c.accent, 0.3), [0, 0.118, 0.17]);
  // shoulder cowl
  part(T, GEO.lathe([[0.12, 0.88], [0.22, 0.8], [0.32, 0.66], [0.33, 0.6]], 18, PI / 2 + 0.6, PI - 1.2), cloth, [0, 0, 0], [0, 0, 0], [0.86, 1, 0.8]);
  // twin-tailed scarf (cape)
  const cape = node(T, 0, 0.82, -0.14);
  part(cape, GEO.tor(0.12, 0.04, 6, 16), S('#5e2486', { r: 0.7 }), [0, 0.02, 0.12], [PI / 2 + 0.2, 0, 0], [1.1, 1, 1]);
  for (const s of [-1, 1]) {
    part(cape, GEO.cloth(0.13, 0.16, s < 0 ? 1.15 : 0.95, 0.02, 2, 8, (u) => 0.12 * Math.abs(u - 0.5)), { ...S('#6a2a98', { r: 0.7 }), s: swayDown(0, 1.1, 1.2, 1.2) }, [s * 0.07, 0, -0.02], [0, s * 0.12, s * 0.08]);
    part(cape, GEO.box(0.13, 0.03, 0.02), { ...vio, s: 1 }, [s * 0.07 + s * 0.08 * (s < 0 ? 1.15 : 0.95), -(s < 0 ? 1.12 : 0.92), -0.03], [0, 0, s * 0.08]);
  }
  P.cape = cape;
  // twin crescent daggers
  for (const side of ['handL', 'handR']) {
    const d = node(P[side], 0, 0, 0);
    part(d, GEO.cyl(0.022, 0.024, 0.16, 8), strap, [0, 0, 0], [PI / 2, 0, 0]);
    part(d, GEO.sph(0.03, 8, 6), plate, [0, 0, -0.1]);
    part(d, GEO.shape([[-0.1, 0], [0, 0.03], [0.1, 0], [0, -0.02]], 0.03, 0.008), plate, [0, 0, 0.09], [PI / 2, 0, 0]);
    const b = frame(d, [0, 0, 0.09], [0, -PI / 2, 0]);
    const curve = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; curve.push([t * 0.66, 0.05 * (1 - t) + 0.16 * t * t + 0.05 * Math.sin(PI * t)]); }
    for (let i = 8; i >= 0; i--) { const t = i / 8; curve.push([t * 0.66, -0.05 * (1 - t) + 0.16 * t * t]); }
    part(b, GEO.shape(curve, 0.016, 0.006, 2), S('#d8c8ff', { m: 0.6, r: 0.2, e: 0.2 }), [0, 0, 0]);
    part(b, GEO.tube([[0.04, 0.05, 0], [0.3, 0.12, 0], [0.55, 0.2, 0], [0.66, 0.16, 0]], 0.009, 0.004, 8, 3), vio);
    d.rotation.x = -0.6;
    if (side === 'handR') P.weapon = d; else P.weapon2 = d;
  }
  return { root, P, post: [flick(P, P.weapon), flick(P, P.weapon2, 'armL')] };
}

// ======================================================================= SEREN
function windarrow(c) {
  const tunic = S(c.primary, { r: 0.75 });
  const leafD = S('#2a8450', { r: 0.7 });
  const cream = S(c.secondary, { r: 0.7 });
  const leather = S('#6b4a2e', { r: 0.7 });
  const mint = glowS(c.accent, 1.1);
  const hair = S('#f0d27a', { r: 0.5 });
  const A = anatomy({
    skin: c.skin, bulk: 0.88,
    pelvis: tunic, thigh: cream, knee: leather, shin: cream, boot: leather, bootH: 0.3,
    chest: tunic, upper: cream, fore: leather,
    face: { eyeColor: '#2e8a4a', irisGlow: 0.8, brow: '#c8a050', ears: 'elf', lip: '#b8706a' },
    chestProfile: [[0, 0], [0.22, 0], [0.225, 0.12], [0.205, 0.26], [0.24, 0.42], [0.27, 0.55], [0.28, 0.64], [0.24, 0.74], [0.14, 0.8], [0.065, 0.83], [0, 0.83]],
  });
  const { root, P } = A;
  const T = P.torso, B = P.body;
  // leaf-cut tunic skirt
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + PI / 8;
    part(B, GEO.lathe([[0.25, 0.12], [0.28, -0.05], [0.33, -0.3], [0.31, -0.4]], 6, a - 0.36, 0.72), { ...(i % 2 ? tunic : leafD), s: swayDown(-0.05, 0.35, 1.2, 0.6) }, [0, 0, 0], [0, 0, 0], [0.88, 1, 0.8]);
  }
  belt(T, 0.04, 0.225, leather, S('#d4b060', { m: 0.6, r: 0.3 }), [0.88, 1, 0.7]);
  part(T, GEO.oct(0.03), mint, [0, 0.04, 0.17]);
  // collar lacing
  part(T, GEO.cone(0.08, 0.22, 3), cream, [0, 0.68, 0.17], [PI - 0.15, 0, 0], [1, 1, 0.2]);
  // leaf mantle
  for (let i = 0; i < 9; i++) {
    const a = -PI * 0.75 + (i / 8) * PI * 1.5;
    part(T, GEO.shape(leaf(0.3, 0.09), 0.015, 0.005), { ...(i % 2 ? tunic : leafD), s: 0.1 }, [Math.sin(a) * 0.2, 0.8, Math.cos(a) * 0.15 - 0.03], [0, a, 0], [1, 1, 1]).rotation.set(-2.3, a, 0, 'YXZ');
  }
  // bracer + guard
  part(P.foreL, GEO.lathe([[0.075, -0.02], [0.08, -0.12], [0.07, -0.25]], 12), S('#4a3020', { r: 0.6 }), [0, 0, 0], [0, 0, 0], [0.92, 1, 0.92]);
  part(P.foreL, GEO.shape(leaf(0.22, 0.05), 0.012, 0.004), mint, [0, -0.25, 0.07], [0, 0, PI]);
  // quiver with fletched arrows
  const q = frame(T, [0.12, 0.45, -0.24], [0.15, 0, -0.35]);
  part(q, GEO.cyl(0.075, 0.06, 0.62, 12), leather);
  ringY(q, 0.078, 0.012, S('#d4b060', { m: 0.6, r: 0.3 }), 0.28);
  ringY(q, 0.065, 0.012, S('#d4b060', { m: 0.6, r: 0.3 }), -0.28);
  for (let i = 0; i < 5; i++) {
    const x = Math.cos(i * 1.3) * 0.035, z = Math.sin(i * 1.3) * 0.035;
    part(q, GEO.cyl(0.008, 0.008, 0.3, 4), S('#d9c48a'), [x, 0.42, z]);
    part(q, GEO.shape([[0, 0], [0.04, 0.03], [0.035, 0.13], [0, 0.1]], 0.004, 0), i % 2 ? mint : cream, [x, 0.5, z], [0, i * 1.3, 0]);
  }
  // golden hair with braid
  const H = P.head;
  A.hair(hair, { y0: 0.2 });
  part(H, GEO.tube([[-0.17, 0.27, 0.08], [-0.06, 0.33, 0.15], [0.07, 0.3, 0.17], [0.16, 0.22, 0.13]], 0.035, 0.015, 10, 6), hair);
  for (const s of [-1, 1]) part(H, GEO.tube([[s * 0.15, 0.25, 0.1], [s * 0.18, 0.08, 0.12], [s * 0.15, -0.06, 0.09]], 0.026, 0.01, 8, 5), { ...hair, s: 0.15 });
  for (let i = 0; i < 8; i++) {
    const y = 0.2 - i * 0.095;
    part(H, GEO.sph(0.05 - i * 0.003, 8, 6), { ...S(i % 2 ? '#e0bc60' : '#f0d27a', { r: 0.5 }), s: Math.min(1, i / 7) * 0.9 }, [0, y, -0.2 - Math.sin(i * 0.4) * 0.07], [0.3 + i * 0.05, 0, 0.3 * (i % 2 ? 1 : -1)], [1.1, 1.3, 0.85]);
  }
  part(H, GEO.tor(0.035, 0.012, 4, 10), { ...S('#d4b060', { m: 0.6 }), s: 0.9 }, [0, -0.5, -0.27], [PI / 2, 0, 0]);
  part(H, GEO.shape(leaf(0.14, 0.04), 0.01, 0.003), mint, [0.13, 0.27, 0.1], [0.3, 0.5, -0.6]);
  // cloak with leaf hem
  P.cape = cloak(T, leafD, { len: 1.05, wTop: 0.48, wBot: 0.74, hem: (u) => 0.12 * Math.abs(Math.sin(u * PI * 4)), z: -0.18 });
  // windbow: recurve limbs, wrapped riser, wind gems, leaf tips, string
  const bow = node(P.handL, 0, 0, 0.02);
  for (const s of [-1, 1]) {
    part(bow, GEO.tube([[0, s * 0.08, 0.02], [0, s * 0.35, -0.04], [0, s * 0.62, -0.14], [0, s * 0.8, -0.1], [0, s * 0.86, -0.02]], 0.028, 0.012, 14, 6), S('#d9c48a', { r: 0.5 }));
    part(bow, GEO.tube([[0.002, s * 0.12, 0.035], [0.002, s * 0.36, -0.02], [0.002, s * 0.6, -0.11]], 0.012, 0.006, 10, 4), mint);
    part(bow, GEO.shape(leaf(0.18, 0.045), 0.012, 0.004), tunic, [0, s * 0.86, -0.02], [0, PI / 2, s > 0 ? 0.3 : PI - 0.3]);
  }
  part(bow, GEO.cyl(0.034, 0.034, 0.2, 10), leather, [0, 0, 0.01]);
  part(bow, GEO.oct(0.045), mint, [0, 0.13, 0.05], [0, 0, 0], [1, 1.5, 1]);
  part(bow, GEO.sph(0.07, 8, 6), halo(c.accent, 0.15), [0, 0.13, 0.05]);
  part(bow, GEO.cyl(0.004, 0.004, 1.62, 3), S('#f6f6f0'), [0, 0, -0.08]);
  P.weapon = bow;
  P.weaponHand = 'L';
  bow.userData.axis = 'y';
  return { root, P, post: [] };
}

// ======================================================================= MIRA
function bloomheart(c) {
  const pink = S(c.primary, { r: 0.6 });
  const pinkL = S('#f6a8cc', { r: 0.6 });
  const green = S(c.secondary, { r: 0.7 });
  const greenD = S('#3f8f3a', { r: 0.7 });
  const pollen = glowS(c.accent, 2);
  const bark = S('#6b4a2e', { r: 0.9 });
  const hair = S('#a8502c', { r: 0.55 });
  const A = anatomy({
    skin: c.skin, bulk: 0.9,
    pelvis: greenD, thigh: green, shin: S(c.skin), boot: green, bootH: 0.04,
    chest: greenD, upper: S(c.skin), fore: S(c.skin),
    face: { eyeColor: '#4a9a3a', irisGlow: 0.8, brow: '#8a4020', browTilt: -0.05, lip: '#d0607a' },
    chestProfile: [[0, 0], [0.215, 0], [0.22, 0.12], [0.2, 0.26], [0.235, 0.42], [0.27, 0.55], [0.275, 0.64], [0.23, 0.74], [0.14, 0.8], [0.065, 0.83], [0, 0.83]],
  });
  const { root, P, fz } = A;
  const T = P.torso, B = P.body;
  // layered petal skirt
  const petal = leaf(0.62, 0.15, 0.1);
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 9 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + ring * 0.35;
      const f = frame(B, [Math.sin(a) * 0.22, 0.12, Math.cos(a) * 0.18], [0, a, 0]);
      part(f, GEO.shape(ring ? leaf(0.5, 0.13, 0.1) : petal, 0.012, 0), { ...(ring ? pink : pinkL), s: swayDown(0.0, 0.7, 1.4, 0.8) }, [0, 0, 0.02 + ring * 0.02], [PI - 0.25 - ring * 0.12, 0, 0]);
    }
  }
  // bodice leaves + flower brooch
  for (let i = 0; i < 6; i++) { const a = -1 + (i / 5) * 2; part(T, GEO.shape(leaf(0.22, 0.06), 0.01, 0), i % 2 ? green : greenD, [Math.sin(a) * 0.15, 0.66, fz(0.6, 0.0) - Math.abs(a) * 0.05], [0.2, a * 0.6, PI + a * 0.4]); }
  const flower = (parent, pos, r, col, rot = [0, 0, 0]) => {
    const f = frame(parent, pos, rot);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; part(f, GEO.sph(r, 6, 4), col, [Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, a], [1.2, 0.7, 0.45]); }
    part(f, GEO.sph(r * 0.6, 6, 4), pollen, [0, 0, r * 0.3]);
  };
  flower(T, [0.0, 0.5, fz(0.5, 0.01)], 0.045, pink, [-0.2, 0, 0]);
  belt(T, 0.04, 0.22, S('#5a8a2a', { r: 0.7 }), null, [0.9, 1, 0.7]);
  // vines on arms
  for (const s of [-1, 1]) {
    const arm = s < 0 ? P.armL : P.armR;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; const a = t * PI * 4 * s; pts.push([Math.sin(a) * 0.085, -0.02 - t * 0.3, Math.cos(a) * 0.085]); }
    part(arm, GEO.tube(pts, 0.014, 0.01, 24, 4), greenD);
    for (let i = 0; i < 3; i++) part(arm, GEO.shape(leaf(0.09, 0.03), 0.008, 0), green, [s * 0.09, -0.06 - i * 0.1, 0.02], [0, s * PI / 2, -s * 0.8]);
    flower(arm, [s * 0.07, 0.04, 0.04], 0.04, pinkL, [0, s * 0.6, 0]);
  }
  // hair: long and wavy, flower crown
  const H = P.head;
  A.hair(hair, { y0: 0.2 });
  part(H, GEO.lathe([[0.19, 0.24], [0.22, 0.06], [0.235, -0.18], [0.23, -0.42], [0.16, -0.5]], 14, PI / 2 + 0.15, PI - 0.3), { ...hair, s: swayDown(0.0, 0.5, 1.3, 0.6) }, [0, 0, -0.02]);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([s * (0.17 + k * 0.03 + Math.sin(t * PI * 3) * 0.025), 0.2 - t * 0.55, 0.06 - k * 0.08]); }
    part(H, GEO.tube(pts, 0.035, 0.015, 14, 6), { ...hair, s: swayDown(0.1, 0.5, 1.2, 0.5) });
  }
  part(H, GEO.tube([[-0.16, 0.3, 0.1], [-0.04, 0.33, 0.18], [0.1, 0.3, 0.17], [0.17, 0.2, 0.12]], 0.04, 0.02, 10, 6), hair);
  part(H, GEO.tor(0.2, 0.014, 4, 24), greenD, [0, 0.24, 0], [PI / 2 - 0.2, 0, 0], [1, 1.1, 1]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + 0.5;
    flower(H, [Math.sin(a) * 0.2, 0.24 + Math.cos(a) * 0.04, Math.cos(a) * 0.22], 0.035, i % 2 ? pink : S('#fff0f6', { r: 0.5 }), [0, a, 0]);
  }
  // leaf shawl (cape)
  P.cape = cloak(T, green, { len: 0.85, wTop: 0.5, wBot: 0.72, hem: (u) => 0.12 * Math.abs(Math.sin(u * PI * 5)), z: -0.17 });
  // living staff: twisted branches, leaves, blossom cradling a glowing seed
  const st = node(P.handR, 0, 0, 0);
  for (const k of [0, PI]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; const a = t * PI * 3 + k; pts.push([Math.sin(a) * 0.025, -0.55 + t * 1.85, Math.cos(a) * 0.025]); }
    part(st, GEO.tube(pts, 0.032, 0.02, 24, 5), bark);
  }
  for (let i = 0; i < 4; i++) part(st, GEO.shape(leaf(0.16, 0.05), 0.01, 0), i % 2 ? green : greenD, [0, -0.2 + i * 0.32, 0], [0.3, i * 1.7, 0.9]);
  const bloom = frame(st, [0, 1.36, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const f = frame(bloom, [0, 0, 0], [0, a, 0]);
    part(f, GEO.shape(leaf(0.26, 0.09, 0.05), 0.012, 0), S(c.primary, { r: 0.5, e: 0.25 }), [0, 0, 0.03], [-0.75, 0, 0]);
  }
  part(bloom, GEO.sph(0.06, 8, 6), greenD, [0, -0.04, 0]);
  const orb = node(st, 0, 1.43, 0);
  part(orb, GEO.sph(0.07, 12, 10), pollen);
  part(orb, GEO.sph(0.14, 10, 8), halo(c.accent, 0.16));
  P.orb = orb;
  const petals = node(st, 0, 1.4, 0);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; part(petals, GEO.shape(leaf(0.09, 0.035), 0.006, 0.002), S('#ffc0dc', { e: 0.6 }), [Math.cos(a) * 0.34, Math.sin(a * 3) * 0.1, Math.sin(a) * 0.34], [a, a * 2, 0.5]); }
  st.rotation.x = 0.15;
  P.weapon = st;
  st.userData.axis = 'y';
  return { root, P, post: [spin(petals, -0.9, 0.05)] };
}

// ======================================================================= GRAK
function bloodfang(c) {
  const skinS = S(c.skin, { r: 0.6 });
  const red = S(c.primary, { r: 0.8 });
  const iron = S('#6a6a6e', { m: 0.55, r: 0.4 });
  const leather = S('#4a3424', { r: 0.8 });
  const fur = S('#6a5040', { r: 1, flat: true });
  const bone = S('#efe4c8', { r: 0.5 });
  const paint = glowS(c.accent, 1.4);
  const A = anatomy({
    skin: c.skin, bulk: 1.45, scale: 1.18, headW: 1.15,
    pelvis: leather, thigh: S('#4a3a2a', { r: 0.85 }), knee: iron, shin: S('#7a6a50', { r: 0.9 }), boot: fur, bootH: 0.1,
    chest: skinS, upper: skinS, fore: skinS,
    face: { eyes: 'glow', eyeColor: '#ffcc33', brow: '#3a4a2a', browTilt: -0.35, browY: -0.005, ears: 'none', lip: '#3a4a2a' },
    chestProfile: [[0, 0], [0.24, 0], [0.25, 0.12], [0.24, 0.26], [0.285, 0.42], [0.33, 0.56], [0.34, 0.64], [0.29, 0.74], [0.17, 0.8], [0.08, 0.83], [0, 0.83]],
  });
  const { root, P, fz } = A;
  const T = P.torso, B = P.body;
  // musculature: pecs, abs, traps, war paint
  for (const s of [-1, 1]) {
    part(T, GEO.sph(0.15, 12, 8), skinS, [s * 0.17, 0.56, fz(0.56, -0.07)], [0, 0, 0], [1.3, 0.85, 0.6]);
    part(T, GEO.sph(0.14, 10, 8), skinS, [s * 0.2, 0.78, -0.02], [0, 0, s * 0.5], [1.4, 0.6, 1.1]);
    for (let r = 0; r < 3; r++) part(T, GEO.sph(0.055, 8, 6), skinS, [s * 0.07, 0.34 - r * 0.1, fz(0.34 - r * 0.1, -0.03)], [0, 0, 0], [1.1, 0.85, 0.6]);
    for (let k = 0; k < 2; k++) part(T, GEO.box(0.03, 0.2, 0.02), paint, [s * (0.2 + k * 0.06), 0.42, fz(0.42, -0.005) - k * 0.03], [0.4, -s * 0.3, s * 0.5]);
    const arm = s < 0 ? P.armL : P.armR;
    part(arm, GEO.sph(0.11, 10, 8), skinS, [0, -0.12, 0.04], [0, 0, 0], [1.3, 1.2, 1.2]);
    part(arm, GEO.box(0.02, 0.15, 0.13), paint, [s * 0.11, -0.12, 0], [0, 0, 0]);
  }
  // bone & fang necklace
  const neck = [];
  for (let i = 0; i <= 8; i++) { const a = -1.2 + i * 0.3; neck.push([Math.sin(a) * 0.26, 0.74 - Math.cos(a) * 0.1, fz(0.68, -0.01) * Math.cos(a)]); }
  part(T, GEO.tube(neck, 0.012, 0.012, 12, 4), leather);
  for (let i = 1; i < 8; i++) { const [x, y, z] = neck[i]; part(T, GEO.cone(0.024, 0.11, 5), bone, [x, y - 0.05, z + 0.02], [PI - 0.3, 0, (i - 4) * 0.1]); }
  // war-chief harness: diagonal strap + fur mantle + spiked iron pauldron (left)
  for (const f of [-1, 1]) part(T, GEO.tube([[-0.42, 0.78, 0.0], [-0.15, 0.6, f * fz(0.6, 0.01)], [0.15, 0.32, f * fz(0.32, 0.01)], [0.36, 0.08, f * 0.1]], 0.032, 0.032, 12, 5), leather);
  for (let i = 0; i < 9; i++) { const a = -PI * 0.9 + (i / 8) * PI * 0.9; part(T, GEO.ico(0.12, 0), fur, [Math.sin(a) * 0.3 - 0.06, 0.82, Math.cos(a) * 0.2], [i, i * 2, 0], [1.3, 0.8, 1.2]); }
  const pl = pauldron(P.armL, -1, iron, red, { r: 0.28, layers: 2, tilt: 0.3 });
  for (let i = 0; i < 3; i++) part(pl, GEO.cone(0.05, 0.26, 6), bone, [-0.06 + i * 0.07, 0.17, -0.06 + i * 0.06], [0.3 - i * 0.3, 0, 0.5]);
  // belt with skull buckle, red loincloth front/back, side plates
  belt(T, 0.03, 0.26, leather, null, [1.45, 1, 1.0]);
  const sk = frame(T, [0, 0.03, 0.29]);
  part(sk, GEO.sph(0.075, 10, 8), bone, [0, 0, 0], [0, 0, 0], [1, 1, 0.7]);
  for (const s of [-1, 1]) part(sk, GEO.sph(0.02, 6, 4), paint, [s * 0.028, 0.01, 0.045]);
  part(B, GEO.cloth(0.32, 0.3, 0.68, -0.08, 3, 5, (u) => 0.12 * ((u * 5) % 1)), { ...red, s: swayDown(0, 0.7, 1.4, 0.8) }, [0, 0.08, 0.3]);
  for (const s of [-1, 1]) part(B, GEO.box(0.2, 0.26, 0.03), iron, [s * 0.38, -0.05, 0], [0, s * PI / 2, s * 0.25]);
  const cape = node(B, 0, 0.08, -0.25);
  part(cape, GEO.cloth(0.36, 0.34, 0.75, 0.06, 3, 5, (u) => 0.15 * ((u * 4) % 1)), { ...red, s: swayDown(0, 0.75, 1.4, 0.8) }, [0, 0, 0], [0, PI, 0]);
  P.cape = cape;
  // spiked bracers + hand wraps
  for (const s of [-1, 1]) {
    const fore = s < 0 ? P.foreL : P.foreR;
    part(fore, GEO.lathe([[0.085, -0.04], [0.095, -0.12], [0.08, -0.25]], 12), leather, [0, 0, 0], [0, 0, 0], [1.45, 1, 1.45]);
    for (let i = 0; i < 3; i++) part(fore, GEO.cone(0.025, 0.09, 5), iron, [s * 0.13, -0.08 - i * 0.07, 0], [0, 0, -s * PI / 2]);
  }
  // head: brow ridge, jaw, tusks, topknot
  const H = P.head;
  part(H, GEO.capsule(0.035, 0.24, 6), skinS, [0, 0.165, 0.155], [0, 0, PI / 2]);
  part(H, GEO.sph(0.16, 12, 8), skinS, [0, -0.02, 0.06], [0, 0, 0], [1.25, 0.6, 1]);
  for (const s of [-1, 1]) {
    part(H, GEO.cone(0.026, 0.14, 6), bone, [s * 0.09, 0.02, 0.18], [-0.2, 0, s * 0.25]);
    part(H, GEO.cone(0.04, 0.16, 5), skinS, [s * 0.2, 0.12, -0.01], [0.3, 0, -s * 1.3], [1, 1, 0.45]);
    part(H, GEO.box(0.018, 0.07, 0.02), paint, [s * 0.1, 0.06, 0.17], [0, s * 0.4, 0]);
  }
  part(H, GEO.lathe([[0.05, 0.3], [0.07, 0.37], [0.05, 0.45], [0.0, 0.47]], 10), S('#1e1c1a', { r: 0.7 }), [0, 0, -0.06]);
  part(H, GEO.tube([[0, 0.44, -0.07], [0, 0.46, -0.16], [0, 0.32, -0.26], [0, 0.08, -0.3], [0, -0.16, -0.28]], 0.045, 0.015, 12, 6), { ...S('#1e1c1a', { r: 0.7 }), s: swayDown(0.4, 0.6, 1.2, 0.8) });
  part(H, GEO.tor(0.05, 0.016, 4, 12), bone, [0, 0.4, -0.06], [PI / 2, 0, 0]);
  // bloodfang cleaver
  const axe = node(P.handR, 0, 0, 0);
  part(axe, GEO.cyl(0.035, 0.04, 1.35, 10), S('#4a3020', { r: 0.85 }), [0, 0, 0.42], [PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) part(axe, GEO.tor(0.042, 0.01, 4, 10), leather, [0, 0, -0.05 + i * 0.06]);
  part(axe, GEO.cone(0.04, 0.12, 6), iron, [0, 0, -0.3], [-PI / 2, 0, 0]);
  const bl = frame(axe, [0, 0, 0.95], [0, -PI / 2, 0], 0.72);
  const blade = [[-0.15, 0.02], [0.2, 0.02], [0.22, 0.12], [0.18, 0.55], [0.08, 0.62], [0.02, 0.58], [-0.06, 0.62], [-0.14, 0.56], [-0.22, 0.6], [-0.3, 0.5], [-0.25, 0.3], [-0.18, 0.1]];
  part(bl, GEO.shape(blade, 0.035, 0.012, 2), S('#8a8a88', { m: 0.55, r: 0.35 }), [0, 0, 0], [0, 0, 0]);
  part(bl, GEO.shape([[-0.04, 0], [0.04, 0], [0.0, -0.26]], 0.03, 0.008), iron, [0.02, 0.0, 0]);
  part(bl, GEO.tube([[0.19, 0.45, 0], [0.08, 0.6, 0], [-0.06, 0.6, 0], [-0.22, 0.58, 0], [-0.3, 0.5, 0]], 0.014, 0.014, 12, 4), glowS(c.accent, 2.2));
  for (const y of [0.15, 0.32]) part(bl, GEO.sph(0.02, 6, 4), iron, [0.08, y, 0.02]);
  axe.rotation.x = -0.45;
  P.weapon = axe;
  return { root, P, post: [flick(P, axe, 'armR', 0.35)] };
}

// ======================================================================= NYX
function voidcaller(c) {
  const robe = S(c.primary, { r: 0.8 });
  const voidc = S('#130c22', { r: 0.6 });
  const violet = glowS(c.secondary, 1.6);
  const mag = glowS(c.accent, 2.4);
  const bone = S('#e8e0ff', { r: 0.4 });
  const A = anatomy({
    skin: c.skin, bulk: 0.92,
    pelvis: robe, thigh: robe, shin: robe, boot: voidc, bootH: 0.05,
    chest: robe, upper: robe, fore: robe, hand: S('#cdb8e8', { r: 0.5 }),
    face: { eyes: 'glow', eyeColor: c.accent, brow: '#2a1d4a', browTilt: -0.25 },
  });
  const { root, P } = A;
  const T = P.torso, B = P.body;
  // tattered robe ending in drifting spikes
  const nskirt = [[0.27, 0.14], [0.3, -0.1], [0.36, -0.45], [0.43, -0.78], [0.42, -0.82]];
  part(B, GEO.lathe(nskirt, 20), { ...robe, s: swayDown(-0.1, 0.8, 1.6, 0.8) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.9]);
  part(B, GEO.lathe(nskirt.map(([r, y]) => [r + 0.01, y]), 8, -0.35, 0.7), { ...S('#4a2f8a', { r: 0.7 }), s: swayDown(-0.1, 0.8, 1.6, 0.8) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.9]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2, L = 0.18 + (i % 3) * 0.08;
    part(B, GEO.cone(0.075, L, 4), { ...robe, s: 1 }, [Math.sin(a) * 0.4, -0.8 - L / 2, Math.cos(a) * 0.36], [PI, a, 0], [1, 1, 0.4]);
  }
  part(B, GEO.tor(0.385, 0.012, 4, 28), { ...violet, s: 0.6 }, [0, -0.62, 0], [PI / 2, 0, 0], [1, 0.9, 1]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; part(B, GEO.box(0.03, 0.08, 0.01), { ...mag, s: 0.4 }, [Math.sin(a) * 0.35, -0.45, Math.cos(a) * 0.32], [0, a, 0.5]); }
  // sash and eye amulet
  belt(T, 0.05, 0.235, voidc, null, [0.92, 1, 0.68]);
  const am = frame(T, [0, 0.05, 0.17]);
  part(am, GEO.sph(0.05, 10, 8), bone, [0, 0, 0], [0, 0, 0], [1.3, 0.8, 0.5]);
  part(am, GEO.sph(0.022, 8, 6), mag, [0, 0, 0.02]);
  part(T, GEO.box(0.025, 0.4, 0.01), violet, [0, 0.38, 0.175], [-0.1, 0, 0]);
  // spiked void collar (fan behind head) + shoulder mantle
  part(T, GEO.lathe([[0.15, 0.82], [0.3, 0.74], [0.36, 0.6], [0.35, 0.55]], 20), voidc, [0, 0, 0], [0, 0, 0], [0.92, 1, 0.75]);
  for (let i = 0; i < 7; i++) {
    const a = -PI * 0.45 + (i / 6) * PI * 0.9, L = i === 3 ? 0.5 : 0.25 + (3 - Math.abs(i - 3)) * 0.06;
    part(T, GEO.cone(0.04, L, 4), voidc, [Math.sin(a) * 0.2, 0.86 + Math.cos(a) * L * 0.45, -0.18], [-0.35, 0, -a], [1, 1, 0.4]);
    part(T, GEO.cone(0.014, L * 0.7, 3), violet, [Math.sin(a) * 0.2, 0.86 + Math.cos(a) * L * 0.45, -0.165], [-0.35, 0, -a]);
  }
  for (const s of [-1, 1]) {
    const fore = s < 0 ? P.foreL : P.foreR;
    part(fore, GEO.lathe([[0.075, 0.0], [0.09, -0.12], [0.16, -0.27], [0.15, -0.3]], 12), { ...robe, s: swayDown(0, 0.3, 1, 0.4) }, [0, -0.02, 0]);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; part(fore, GEO.cone(0.04, 0.12, 3), { ...robe, s: 0.4 }, [Math.sin(a) * 0.14, -0.35, Math.cos(a) * 0.14], [PI, a, 0], [1, 1, 0.4]); }
  }
  // broken void halo behind the back
  for (let i = 0; i < 6; i++) part(T, GEO.tor(0.4, 0.018, 4, 6, PI * 0.22), violet, [0, 0.95, -0.3], [0, 0, i * PI / 3 + 0.2]);
  for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.2; part(T, GEO.oct(0.035), mag, [Math.cos(a) * 0.4, 0.95 + Math.sin(a) * 0.4, -0.3]); }
  // hood with horns
  const H = P.head;
  const hp = [[0.2, -0.12], [0.235, 0.0], [0.245, 0.16], [0.225, 0.3], [0.16, 0.4], [0.06, 0.44], [0, 0.44]];
  part(H, GEO.lathe(hp, 18, 0.75, PI * 2 - 1.5), robe, [0, 0, -0.02], [0, 0, 0], [1, 1, 1.12]);
  part(H, GEO.lathe(hp.map(([r, y]) => [r - 0.02, y]), 12, -0.75, 1.5), S('#07040e', { r: 0.9 }), [0, 0, -0.04], [0, 0, 0], [1, 1, 1.12]);
  for (const s of [-1, 1]) part(H, GEO.sph(0.026, 8, 6), mag, [s * 0.07, 0.13, 0.205], [0, 0, s * -0.35], [1.6, 0.6, 0.5]);
  part(H, GEO.tube([[0, 0.35, -0.12], [0, 0.42, -0.3], [0, 0.3, -0.45], [0, 0.1, -0.52]], 0.1, 0.01, 12, 7), { ...robe, s: 0.25 });
  for (const s of [-1, 1]) {
    part(H, GEO.tube([[s * 0.2, 0.26, 0.0], [s * 0.32, 0.38, -0.05], [s * 0.36, 0.56, -0.15], [s * 0.3, 0.7, -0.28]], 0.045, 0.008, 14, 6), bone);
    part(H, GEO.oct(0.025), mag, [s * 0.3, 0.7, -0.28]);
  }
  part(H, GEO.box(0.24, 0.06, 0.01), halo(c.accent, 0.3), [0, 0.13, 0.215]);
  // tattered cloak
  P.cape = cloak(T, S('#1e1436', { r: 0.8 }), { len: 1.2, wTop: 0.55, wBot: 0.95, hem: (u) => 0.2 * Math.abs(Math.sin(u * PI * 6)) });
  // void staff: kinked dark shaft with glowing veins, prong cage, void eye orb, orbiting shards
  const st = node(P.handR, 0, 0, 0);
  const shaft = [[0, -0.6, 0], [0.03, -0.2, 0.01], [-0.03, 0.3, 0], [0.025, 0.8, -0.01], [0, 1.2, 0]];
  part(st, GEO.tube(shaft, 0.03, 0.04, 16, 6), voidc);
  part(st, GEO.tube(shaft.map(([x, y, z]) => [x + 0.025, y, z + 0.022]), 0.008, 0.008, 16, 3), violet);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    part(st, GEO.tube([[0, 1.18, 0], [Math.cos(a) * 0.16, 1.32, Math.sin(a) * 0.16], [Math.cos(a) * 0.17, 1.55, Math.sin(a) * 0.17], [Math.cos(a) * 0.06, 1.72, Math.sin(a) * 0.06]], 0.026, 0.008, 12, 5), voidc);
  }
  const orb = node(st, 0, 1.47, 0);
  part(orb, GEO.sph(0.11, 14, 10), S('#0a0612', { r: 0.2, m: 0.3 }));
  part(orb, GEO.tor(0.115, 0.014, 6, 24), mag, [0, 0, 0], [0.3, 0, 0]);
  part(orb, GEO.sph(0.03, 8, 6), mag, [0, 0, 0.1]);
  part(orb, GEO.sph(0.18, 10, 8), halo(c.secondary, 0.2));
  P.orb = orb;
  const shards = node(st, 0, 1.47, 0);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2; part(shards, GEO.oct(0.05), violet, [Math.cos(a) * 0.32, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.32], [0, a, 0], [0.6, 1.8, 0.6]); }
  st.rotation.x = 0.2;
  P.weapon = st;
  st.userData.axis = 'y';
  P.float = true;
  return { root, P, post: [spin(shards, 1.6)] };
}

// ======================================================================= BRAM
function stormforge(c) {
  const copper = S(c.primary, { m: 0.6, r: 0.33 });
  const brown = S(c.secondary, { r: 0.8 });
  const mail = S('#7a7f88', { m: 0.5, r: 0.45 });
  const iron = S('#3a3a40', { m: 0.55, r: 0.4 });
  const storm = glowS(c.accent, 2.3);
  const beard = S('#d06a2a', { r: 0.85 });
  const A = anatomy({
    skin: c.skin, bulk: 1.42, scale: 0.98, hip: 0.75, legLen: 0.72, headW: 1.1,
    pelvis: brown, thigh: S('#5a4a3a', { r: 0.85 }), knee: copper, shin: copper, boot: iron, bootH: 0.08,
    chest: mail, upper: mail, fore: copper, hand: S('#3a2a20', { r: 0.7 }),
    face: { eyeColor: '#3a6a9a', irisGlow: 0.6, brow: '#d06a2a', browTilt: -0.25, browY: 0.005 },
    chestProfile: [[0, 0], [0.25, 0], [0.26, 0.12], [0.26, 0.26], [0.29, 0.42], [0.32, 0.56], [0.33, 0.64], [0.29, 0.74], [0.17, 0.8], [0.08, 0.83], [0, 0.83]],
  });
  const { root, P, fz } = A;
  const T = P.torso;
  // smith's apron with rivets and storm rune
  const az = fz(0.56, 0.01);
  part(T, GEO.cloth(0.42, 0.5, 0.95, -0.12, 3, 5), { ...brown, s: swayDown(0.2, 0.7, 1.4, 0.6) }, [0, 0.6, az]);
  for (const y of [0.45, 0.1, -0.2]) for (const s of [-1, 1]) part(T, GEO.sph(0.016, 6, 4), copper, [s * 0.17, y, az + 0.02]);
  part(T, GEO.shape([[0.02, 0.1], [-0.05, 0.0], [0.0, 0.0], [-0.03, -0.1], [0.06, 0.02], [0.01, 0.02]], 0.015, 0.004), storm, [0, 0.3, az + 0.01], [0, 0, 0], 1.3);
  belt(T, 0.05, 0.26, S('#3a2a1c', { r: 0.7 }), null, [1.42, 1, 0.98]);
  part(T, GEO.shape([[-0.1, 0.05], [0.1, 0.05], [0.06, 0.0], [0.08, -0.05], [-0.08, -0.05], [-0.06, 0.0]], 0.05, 0.01), copper, [0, 0.05, 0.27]);
  // rounded storm pauldrons
  for (const s of [-1, 1]) {
    const arm = s < 0 ? P.armL : P.armR;
    const f = pauldron(arm, s, copper, S(c.accent, { e: 0.9, r: 0.4 }), { r: 0.25, layers: 2, tilt: 0.3 });
    for (let i = 0; i < 5; i++) { const a = -1 + i * 0.5; part(f, GEO.sph(0.018, 6, 4), iron, [Math.sin(a) * 0.24, 0.02, Math.cos(a) * 0.22]); }
    part(arm, GEO.lathe([[0.085, 0.02], [0.105, -0.08], [0.1, -0.22]], 12), copper, [0, -0.33, 0.03], [-0.28, 0, 0], [1.42, 1, 1.42]);
    ringY(frame(arm, [0, -0.33, 0.03], [-0.28, 0, 0]), 0.1, 0.012, storm, -0.12, [1.42, 1.42, 1]);
  }
  P.handL.scale.setScalar(1.25); P.handR.scale.setScalar(1.25);
  // storm coil pack on the back
  const pack = frame(T, [0, 0.5, -0.26]);
  part(pack, GEO.cyl(0.13, 0.13, 0.5, 14), iron, [0, 0, 0]);
  for (let i = 0; i < 5; i++) ringY(pack, 0.135, 0.016, copper, -0.18 + i * 0.09);
  for (const s of [-1, 1]) {
    part(pack, GEO.cyl(0.02, 0.02, 0.4, 6), copper, [s * 0.1, 0.35, -0.02]);
    part(pack, GEO.sph(0.04, 8, 6), storm, [s * 0.1, 0.57, -0.02]);
  }
  part(pack, GEO.cyl(0.05, 0.05, 0.4, 8), S(c.accent, { e: 1.2 }), [0, 0, -0.095]);
  // head: copper cap with lightning-rod prongs and goggles; huge braided beard
  const H = P.head;
  part(H, GEO.lathe([[0.0, 0.36], [0.12, 0.34], [0.2, 0.26], [0.215, 0.14], [0.205, 0.12]], 18), copper, [0, 0, -0.005], [0, 0, 0], [1.1, 1, 1.08]);
  ringY(H, 0.21, 0.018, iron, 0.14, [1.1, 1.08, 1]);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; part(H, GEO.sph(0.014, 6, 4), iron, [Math.sin(a) * 0.235, 0.14, Math.cos(a) * 0.225]); }
  for (const s of [-1, 1]) {
    part(H, GEO.cyl(0.018, 0.026, 0.32, 6), copper, [s * 0.25, 0.32, -0.02], [0, 0, -s * 0.5]);
    for (const k of [-1, 1]) part(H, GEO.cyl(0.01, 0.01, 0.12, 4), copper, [s * (0.34 + 0.02 * k), 0.5, -0.02 + k * 0.03], [k * 0.3, 0, -s * 0.5]);
    part(H, GEO.sph(0.03, 8, 6), storm, [s * 0.36, 0.57, -0.02]);
    part(H, GEO.cyl(0.05, 0.05, 0.035, 12), S('#b88a3a', { m: 0.6, r: 0.3 }), [s * 0.07, 0.24, 0.19], [PI / 2 - 0.3, 0, 0]);
    part(H, GEO.cyl(0.038, 0.038, 0.04, 12), storm, [s * 0.07, 0.24, 0.195], [PI / 2 - 0.3, 0, 0]);
  }
  part(H, GEO.box(0.32, 0.022, 0.04), S('#3a2a1c'), [0, 0.24, 0.17]);
  part(H, GEO.lathe([[0.0, 0.08], [0.16, 0.06], [0.2, -0.05], [0.2, -0.2], [0.15, -0.38], [0.06, -0.5], [0.0, -0.52]], 14, -1.3, 2.6), { ...beard, s: swayDown(-0.1, 0.4, 1, 0.3) }, [0, 0, 0.015], [0.15, 0, 0], [1.05, 1, 1.05]);
  for (const s of [-1, 1]) {
    part(H, GEO.tube([[s * 0.01, 0.04, 0.2], [s * 0.1, 0.02, 0.2], [s * 0.17, -0.06, 0.16]], 0.025, 0.012, 8, 5), beard);
    part(H, GEO.tube([[s * 0.08, -0.35, 0.16], [s * 0.09, -0.48, 0.16], [s * 0.08, -0.62, 0.12]], 0.035, 0.02, 8, 5), { ...beard, s: 0.4 });
    part(H, GEO.tor(0.035, 0.014, 4, 10), { ...copper, s: 0.4 }, [s * 0.088, -0.5, 0.16], [PI / 2, 0, 0]);
  }
  // stormforge hammer: banded haft, big head with glowing channels, top spike
  const hm = node(P.handR, 0, 0, 0);
  part(hm, GEO.cyl(0.035, 0.04, 1.1, 10), S('#5a3a20', { r: 0.8 }), [0, 0, 0.35], [PI / 2, 0, 0]);
  for (const z of [-0.1, 0.25, 0.55]) part(hm, GEO.tor(0.045, 0.014, 4, 12), copper, [0, 0, z]);
  part(hm, GEO.sph(0.05, 10, 8), copper, [0, 0, -0.26]);
  const hd = frame(hm, [0, 0, 0.95], [0, 0, 0], 0.62);
  part(hd, GEO.cyl(0.17, 0.17, 0.5, 8), iron, [0, 0, 0], [0, 0, PI / 2]);
  for (const s of [-1, 1]) {
    part(hd, GEO.cyl(0.22, 0.2, 0.12, 8), copper, [s * 0.3, 0, 0], [0, 0, PI / 2]);
    part(hd, GEO.tor(0.18, 0.018, 4, 16), storm, [s * 0.36, 0, 0], [0, PI / 2, 0]);
    part(hd, GEO.cyl(0.08, 0.08, 0.02, 8), storm, [s * 0.365, 0, 0], [0, 0, PI / 2]);
  }
  part(hd, GEO.cone(0.06, 0.2, 6), copper, [0, 0, 0.24], [PI / 2, 0, 0]);
  part(hd, GEO.shape([[0.02, 0.1], [-0.05, 0.0], [0.0, 0.0], [-0.03, -0.1], [0.06, 0.02], [0.01, 0.02]], 0.02, 0.004), storm, [0, 0.17, 0], [PI / 2, 0, 0]);
  hm.rotation.x = -0.4;
  P.weapon = hm;
  return { root, P, post: [flick(P, hm)] };
}

// ======================================================================= RYN
function emberflint(c) {
  const coat = S(c.primary, { r: 0.7 });
  const char = S(c.secondary, { r: 0.75 });
  const leather = S('#5a3a26', { r: 0.7 });
  const brass = S('#d4a24a', { m: 0.6, r: 0.3 });
  const amber = glowS(c.accent, 1.1);
  const shirt = S('#e8dcc0', { r: 0.8 });
  const A = anatomy({
    skin: c.skin, bulk: 0.95,
    pelvis: char, thigh: S('#4a3a30', { r: 0.85 }), knee: leather, shin: char, boot: S('#3a2a22', { r: 0.6 }), bootH: 0.24,
    chest: shirt, upper: coat, fore: coat, hand: leather,
    face: { eyeColor: '#5a3a1a', brow: '#8a2a1a', browTilt: 0.1, lip: '#a0584a' },
  });
  const { root, P } = A;
  const T = P.torso, B = P.body;
  // open long coat: torso shell, lapels, upturned collar, coat skirt
  part(T, GEO.lathe([[0.25, -0.02], [0.255, 0.12], [0.24, 0.26], [0.275, 0.42], [0.315, 0.56], [0.325, 0.64], [0.28, 0.74], [0.17, 0.81], [0.12, 0.84]], 16, 0.55, PI * 2 - 1.1), coat, [0, 0, 0], [0, 0, 0], [0.97, 1, 0.72]);
  for (const s of [-1, 1]) part(T, GEO.shape([[0, 0], [0.07, 0.04], [0.09, 0.3], [0.02, 0.36]], 0.015, 0.005), S('#8a2a1a', { r: 0.7 }), [s * 0.1, 0.38, 0.2], [0.1, s * 0.4, 0], [s, 1, 1]);
  part(T, GEO.lathe([[0.14, 0.76], [0.15, 0.84], [0.18, 0.92], [0.2, 0.94]], 16, PI / 2 + 0.2, PI - 0.4), coat, [0, 0, -0.01]);
  part(B, GEO.lathe([[0.27, 0.16], [0.3, 0.0], [0.34, -0.3], [0.37, -0.5]], 16, 0.7, PI - 0.7 - 0.5), { ...coat, s: swayDown(0, 0.5, 1.4, 0.6) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.85]);
  part(B, GEO.lathe([[0.27, 0.16], [0.3, 0.0], [0.34, -0.3], [0.37, -0.5]], 16, PI + 0.5, PI - 1.2), { ...coat, s: swayDown(0, 0.5, 1.4, 0.6) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.85]);
  // scarf, bandolier with ember flasks, belt with bomb
  part(T, GEO.tor(0.12, 0.045, 6, 16), char, [0, 0.83, 0.01], [PI / 2 + 0.15, 0, 0], [1.1, 1, 1]);
  part(T, GEO.cloth(0.1, 0.12, 0.35, 0.0, 1, 4), { ...char, s: swayDown(0, 0.35, 1.2, 0.6) }, [0.08, 0.8, 0.13], [0.2, 0, 0.1]);
  const band = [[-0.27, 0.72, 0.05], [-0.05, 0.5, 0.215], [0.18, 0.2, 0.18], [0.28, 0.05, 0.0]];
  part(T, GEO.tube(band, 0.026, 0.026, 12, 5), leather);
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + i * 0.2; const x = -0.27 + t * 0.55, y = 0.72 - t * 0.67;
    part(T, GEO.cyl(0.03, 0.03, 0.08, 8), amber, [x, y, 0.23 - Math.abs(t - 0.4) * 0.12]);
    part(T, GEO.cyl(0.02, 0.02, 0.03, 6), brass, [x, y + 0.055, 0.23 - Math.abs(t - 0.4) * 0.12]);
  }
  belt(T, 0.03, 0.25, leather, brass, [0.95, 1, 0.75]);
  part(T, GEO.sph(0.06, 10, 8), S('#1e1e22', { m: 0.4, r: 0.4 }), [-0.24, -0.06, 0.08]);
  part(T, GEO.cyl(0.006, 0.006, 0.06, 3), S('#bba070'), [-0.24, 0.02, 0.08], [0, 0, 0.4]);
  part(T, GEO.sph(0.015, 6, 4), amber, [-0.255, 0.05, 0.08]);
  for (const s of [-1, 1]) part(T, GEO.box(0.08, 0.08, 0.06), leather, [s * 0.12, -0.02, 0.18]);
  // cuffs + brass backpack tank
  for (const fore of [P.foreL, P.foreR]) part(fore, GEO.lathe([[0.075, -0.15], [0.095, -0.2], [0.095, -0.28], [0.06, -0.28]], 12), S('#8a2a1a', { r: 0.7 }), [0, 0, 0], [0, 0, 0], [0.95, 1, 0.95]);
  const pack = frame(T, [0, 0.48, -0.22], [0, 0, 0.1]);
  part(pack, GEO.capsule(0.09, 0.28, 10), brass);
  ringY(pack, 0.095, 0.012, leather, 0.05);
  part(pack, GEO.tube([[0.06, 0.2, 0], [0.18, 0.28, 0.05], [0.28, 0.2, 0.12]], 0.015, 0.015, 8, 4), brass);
  part(pack, GEO.cyl(0.025, 0.025, 0.06, 8), amber, [0, 0.25, -0.05], [0.4, 0, 0]);
  // aviator cap with ear flaps and amber goggles, spiky red hair
  const H = P.head;
  const hairS = S('#c8401e', { r: 0.6 });
  for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; part(H, GEO.cone(0.04, 0.12, 5), hairS, [Math.sin(a) * 0.17, 0.2, 0.12 + Math.cos(a) * 0.04], [1.2, 0, -a * 0.8]); }
  A.hair(leather, { y0: 0.21, puff: 1.1, d: 0.012 });
  part(H, GEO.band(0.2, PI * 0.5, PI * 0.06, 18), S('#3a2a1c'), [0, 0.205, -0.004], [0, 0, 0], [0.95 * 1.1, 1, 1.06 * 1.1]);
  for (const s of [-1, 1]) {
    part(H, GEO.sph(0.07, 10, 8), leather, [s * 0.17, 0.05, -0.01], [0, 0, 0], [0.5, 1.2, 0.9]);
    part(H, GEO.cyl(0.055, 0.055, 0.045, 14), brass, [s * 0.075, 0.27, 0.16], [PI / 2 - 0.5, 0, 0]);
    part(H, GEO.cyl(0.042, 0.042, 0.05, 14), amber, [s * 0.075, 0.27, 0.165], [PI / 2 - 0.5, 0, 0]);
  }
  // coat tails (cape)
  const cape = node(T, 0, 0.1, -0.2);
  for (const s of [-1, 1]) part(cape, GEO.cloth(0.2, 0.24, 0.85, 0.06, 2, 6, (u) => 0.06 * (s > 0 ? u : 1 - u)), { ...coat, s: swayDown(0, 0.85, 1.4, 0.8) }, [s * 0.12, 0, 0], [0, 0, 0]);
  P.cape = cape;
  // ember rifle
  const gun = node(P.handR, 0, 0, 0);
  const stock = frame(gun, [0, 0, 0], [0, -PI / 2, 0]);
  part(stock, GEO.shape([[-0.42, -0.1], [-0.42, 0.06], [-0.1, 0.03], [0.05, 0.05], [0.75, 0.04], [0.75, -0.01], [0.05, -0.02], [-0.05, -0.08]], 0.06, 0.012, 2), S('#7a3a1a', { r: 0.6 }));
  part(gun, GEO.cyl(0.026, 0.03, 1.25, 10), S('#3a3a40', { m: 0.65, r: 0.3 }), [0, 0.06, 0.62], [PI / 2, 0, 0]);
  part(gun, GEO.cyl(0.042, 0.03, 0.08, 10), brass, [0, 0.06, 1.25], [PI / 2, 0, 0]);
  part(gun, GEO.tor(0.03, 0.01, 4, 10), amber, [0, 0.06, 1.29]);
  for (const z of [0.2, 0.5, 0.8]) part(gun, GEO.tor(0.035, 0.01, 4, 10), brass, [0, 0.055, z]);
  part(gun, GEO.box(0.03, 0.06, 0.14), brass, [0.035, 0.03, 0.08]);
  part(gun, GEO.box(0.015, 0.07, 0.03), S('#2a2a2e', { m: 0.6 }), [0.05, 0.08, 0.02], [0.4, 0, 0]);
  part(gun, GEO.sph(0.018, 6, 4), amber, [0.05, 0.05, 0.12]);
  part(gun, GEO.cyl(0.02, 0.02, 0.18, 8), brass, [0, 0.12, 0.4], [PI / 2, 0, 0]);
  part(gun, GEO.oct(0.02), amber, [0, 0.12, 0.5]);
  part(gun, GEO.tor(0.012, 0.005, 3, 8), brass, [0, -0.06, 0.06]);
  part(gun, GEO.sph(0.07, 8, 6), halo(c.accent, 0.3), [0, 0.06, 1.3]);
  gun.rotation.x = -1.0;
  P.weapon = gun;
  return { root, P, post: [] };
}

export const HERO_BUILDERS = {
  kaelen: knight, lyra: starweaver, thorne: ironwall, vex: shadowstep, seren: windarrow,
  mira: bloomheart, grak: bloodfang, nyx: voidcaller, bram: stormforge, ryn: emberflint,
};
// Fallbacks by archetype for any future hero ids.
export const ARCHETYPE_BUILDERS = {
  knight, mage: starweaver, tank: ironwall, rogue: shadowstep, archer: windarrow,
  druid: bloomheart, brute: bloodfang, dwarf: stormforge, gunner: emberflint,
};
