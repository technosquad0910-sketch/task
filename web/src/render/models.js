// Original procedural 3D models for heroes, minions, structures and monsters.
// Each model exposes named pivot parts used by the procedural animator.
import * as THREE from 'three';
import { mat, glow } from './materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merge the direct child meshes of every pivot that share a material into one
// mesh (keeps pivots animatable, cuts draw calls ~4x for mobile GPUs).
export function optimizeModel(root, keep = new Set()) {
  const groups = [];
  root.traverse((o) => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const byMat = new Map();
    for (const c of g.children) {
      if (!c.isMesh || keep.has(c) || c.children.length) continue;
      const k = c.material.uuid;
      if (!byMat.has(k)) byMat.set(k, []);
      byMat.get(k).push(c);
    }
    for (const list of byMat.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => {
        m.updateMatrix();
        let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(a)) geo.deleteAttribute(a);
        if (!geo.attributes.uv) return null;
        geo.applyMatrix4(m.matrix);
        return geo;
      });
      if (geos.some((x) => !x)) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mm = new THREE.Mesh(merged, list[0].material);
      mm.castShadow = true;
      for (const m of list) g.remove(m);
      g.add(mm);
    }
  }
  return root;
}

const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s),
  sph: (r, w = 12, h = 10) => new THREE.SphereGeometry(r, w, h),
  cone: (r, h, s = 10) => new THREE.ConeGeometry(r, h, s),
  tor: (r, t, rs = 8, ts = 16, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc),
  oct: (r) => new THREE.OctahedronGeometry(r),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  capsule: (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8),
};

function mesh(geo, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}
function pivot(parent, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  parent.add(p);
  return p;
}

// Generic humanoid rig. Returns {root, parts}
function humanoid(o) {
  const c = o.colors;
  const root = new THREE.Group();
  const body = pivot(root, 0, o.hip ?? 1.0, 0); // hips pivot
  const P = { body };
  const skin = mat(c.skin);
  const prim = mat(c.primary, { metal: o.metal ?? 0.2, rough: o.rough ?? 0.55 });
  const sec = mat(c.secondary, { rough: 0.7 });
  const acc = mat(c.accent, { emissive: c.accent, ei: 0.35 });
  const s = o.scale ?? 1;
  const bulk = o.bulk ?? 1;
  // legs
  for (const side of [-1, 1]) {
    const leg = pivot(body, side * 0.22 * bulk, 0, 0);
    mesh(G.capsule(0.13 * bulk, 0.55), o.legMat || sec, 0, -0.42, 0, leg);
    mesh(G.box(0.26 * bulk, 0.16, 0.4), o.bootMat || mat('#3a2c22'), 0, -0.86, 0.06, leg);
    P[side < 0 ? 'legL' : 'legR'] = leg;
  }
  // torso
  const torso = pivot(body, 0, 0.1, 0);
  P.torso = torso;
  mesh(G.cyl(0.34 * bulk, 0.28 * bulk, 0.75, 10), o.torsoMat || prim, 0, 0.4, 0, torso);
  mesh(G.cyl(0.3 * bulk, 0.3 * bulk, 0.14, 10), mat('#4a3520'), 0, 0.06, 0, torso); // belt
  mesh(G.box(0.12, 0.1, 0.06), acc, 0, 0.06, 0.3 * bulk, torso);
  // head
  const head = pivot(torso, 0, 0.98, 0);
  P.head = head;
  mesh(G.sph(0.25, 14, 12), skin, 0, 0.08, 0, head);
  // eyes
  const eyeM = mat(o.eyeColor || '#1a1a2a', o.eyeGlow ? { emissive: o.eyeColor, ei: 2 } : {});
  mesh(G.sph(0.035, 6, 6), eyeM, -0.09, 0.12, 0.22, head);
  mesh(G.sph(0.035, 6, 6), eyeM, 0.09, 0.12, 0.22, head);
  // arms
  for (const side of [-1, 1]) {
    const arm = pivot(torso, side * 0.44 * bulk, 0.68, 0);
    mesh(G.capsule(0.1 * bulk, 0.42), o.armMat || prim, 0, -0.28, 0, arm);
    mesh(G.sph(0.11 * bulk), skin, 0, -0.6, 0, arm);
    P[side < 0 ? 'armL' : 'armR'] = arm;
    const hand = pivot(arm, 0, -0.62, 0.02);
    P[side < 0 ? 'handL' : 'handR'] = hand;
  }
  root.scale.setScalar(s);
  return { root, P, mats: { skin, prim, sec, acc } };
}

// ---------------------------------------------------------------- heroes
const HERO_BUILDERS = {
  knight(c) {
    const { root, P, mats } = humanoid({ colors: c, metal: 0.6, rough: 0.35 });
    const gold = mat(c.primary, { metal: 0.8, rough: 0.3 });
    // pauldrons
    for (const s of [-1, 1]) mesh(G.sph(0.2, 10, 8), gold, s * 0.46, 0.75, 0, P.torso).scale.set(1, 0.7, 1);
    mesh(G.box(0.5, 0.45, 0.12), gold, 0, 0.5, 0.25, P.torso); // breastplate
    // helmet with plume
    mesh(G.cyl(0.27, 0.28, 0.3, 12), gold, 0, 0.18, 0, P.head);
    mesh(G.box(0.36, 0.05, 0.05), mat('#222'), 0, 0.14, 0.26, P.head);
    const plume = mesh(G.cone(0.08, 0.6, 6), mat(c.accent), 0, 0.5, -0.08, P.head);
    plume.rotation.x = -0.6;
    // cape
    const cape = mesh(G.box(0.7, 1.1, 0.04), mat(c.secondary, { double: true }), 0, 0.15, -0.32, P.torso);
    cape.rotation.x = 0.15; P.cape = cape;
    // sword
    const sword = pivot(P.handR, 0, 0, 0);
    mesh(G.box(0.08, 0.08, 0.5), mat('#6a4a2a'), 0, 0, 0.05, sword); // grip
    mesh(G.box(0.5, 0.08, 0.1), gold, 0, 0, 0.3, sword); // guard
    const blade = mesh(G.box(0.12, 0.04, 1.4), mat('#fff6da', { metal: 0.9, rough: 0.2, emissive: c.accent, ei: 0.25 }), 0, 0, 1.0, sword);
    blade.castShadow = true;
    sword.rotation.x = -0.4;
    P.weapon = sword;
    return { root, P };
  },
  mage(c, def) {
    const void_ = def.id === 'nyx';
    const { root, P } = humanoid({ colors: c, legMat: mat(c.primary), eyeColor: void_ ? c.accent : '#223', eyeGlow: void_ });
    // robe (cone skirt)
    mesh(G.cone(0.55, 1.2, 12), mat(c.primary, { rough: 0.8 }), 0, -0.45, 0, P.body);
    mesh(G.cyl(0.5, 0.56, 0.06, 12), mat(c.accent, { emissive: c.accent, ei: 0.5 }), 0, -1.02, 0, P.body);
    if (void_) {
      const hood = mesh(G.cone(0.34, 0.65, 10), mat(c.primary), 0, 0.3, -0.03, P.head);
      hood.rotation.x = -0.15;
      for (const s of [-1, 1]) { const h = mesh(G.cone(0.06, 0.45, 6), mat('#e8e0ff', { emissive: c.secondary, ei: 0.4 }), s * 0.2, 0.42, 0, P.head); h.rotation.z = -s * 0.7; }
      mesh(G.box(0.44, 0.12, 0.05), mat('#000'), 0, 0.12, 0.23, P.head);
    } else {
      const hat = mesh(G.cone(0.32, 0.8, 12), mat(c.primary), 0, 0.55, 0, P.head);
      hat.rotation.x = -0.25;
      mesh(G.cyl(0.48, 0.48, 0.04, 16), mat(c.primary), 0, 0.2, 0, P.head);
      for (let i = 0; i < 3; i++) mesh(G.oct(0.05), glow(c.accent), (i - 1) * 0.12, 0.45 + i * 0.1, 0.2 - i * 0.05, P.head);
      mesh(G.box(0.5, 0.25, 0.08), mat('#c9a860'), 0, -0.05, -0.15, P.head); // hair
    }
    // staff
    const staff = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.04, 0.05, 2.0, 6), mat('#5a3a20'), 0, 0.4, 0, staff);
    const orb = mesh(G.sph(0.16), glow(c.accent), 0, 1.45, 0, staff);
    mesh(G.tor(0.2, 0.025, 6, 16), mat(c.secondary, { metal: 0.7 }), 0, 1.45, 0, staff).rotation.x = Math.PI / 2;
    staff.rotation.x = 0.2;
    P.weapon = staff; P.orb = orb;
    P.float = true;
    return { root, P };
  },
  tank(c) {
    const { root, P } = humanoid({ colors: c, bulk: 1.35, metal: 0.6, rough: 0.4, scale: 1.12 });
    const steel = mat(c.primary, { metal: 0.7, rough: 0.35 });
    for (const s of [-1, 1]) { mesh(G.box(0.45, 0.25, 0.45), steel, s * 0.6, 0.78, 0, P.torso); mesh(G.cone(0.08, 0.3, 6), mat('#ddd'), s * 0.7, 0.98, 0, P.torso); }
    mesh(G.sph(0.3, 12, 10), steel, 0, 0.12, 0, P.head).scale.set(1, 0.9, 1);
    mesh(G.box(0.3, 0.06, 0.05), glow(c.accent), 0, 0.12, 0.27, P.head);
    for (const s of [-1, 1]) { const h = mesh(G.cone(0.07, 0.5, 6), mat('#efe6d0'), s * 0.3, 0.3, 0, P.head); h.rotation.z = -s * 1.1; }
    // tower shield
    const shield = pivot(P.handL, 0, 0, 0.2);
    mesh(G.box(0.95, 1.4, 0.12), mat(c.secondary, { metal: 0.6, rough: 0.4 }), 0, 0.2, 0.08, shield);
    mesh(G.box(1.0, 0.1, 0.16), steel, 0, 0.85, 0.08, shield);
    mesh(G.box(1.0, 0.1, 0.16), steel, 0, -0.45, 0.08, shield);
    mesh(G.cyl(0.18, 0.18, 0.06, 12), glow(c.accent), 0, 0.2, 0.17, shield).rotation.x = Math.PI / 2;
    shield.rotation.y = 0.3;
    P.shield = shield;
    const mace = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.05, 0.05, 0.9, 6), mat('#4a3a2a'), 0, 0, 0.3, mace).rotation.x = Math.PI / 2;
    mesh(G.ico(0.22, 0), steel, 0, 0, 0.8, mace);
    mace.rotation.x = -0.4;
    P.weapon = mace;
    return { root, P };
  },
  rogue(c) {
    const { root, P } = humanoid({ colors: c, bulk: 0.85, eyeColor: c.accent, eyeGlow: true, rough: 0.8 });
    const hood = mesh(G.sph(0.3, 12, 10), mat(c.primary), 0, 0.14, -0.04, P.head);
    hood.scale.set(1, 1.1, 1.1);
    mesh(G.box(0.4, 0.16, 0.1), mat(c.secondary), 0, 0.0, 0.2, P.head); // mask
    const scarf = mesh(G.box(0.14, 0.7, 0.04), mat(c.accent, { emissive: c.accent, ei: 0.2 }), 0.12, 0.6, -0.3, P.torso);
    scarf.rotation.x = 0.4; P.cape = scarf;
    for (const side of ['handL', 'handR']) {
      const d = pivot(P[side], 0, 0, 0);
      mesh(G.box(0.05, 0.05, 0.2), mat('#222'), 0, 0, 0.05, d);
      mesh(G.cone(0.06, 0.6, 4), mat('#d8c8ff', { metal: 0.9, rough: 0.2, emissive: c.accent, ei: 0.3 }), 0, 0, 0.45, d).rotation.x = Math.PI / 2;
      d.rotation.x = -0.6;
      if (side === 'handR') P.weapon = d; else P.weapon2 = d;
    }
    return { root, P };
  },
  archer(c) {
    const { root, P } = humanoid({ colors: c, bulk: 0.9, rough: 0.7 });
    mesh(G.box(0.48, 0.3, 0.3), mat('#f3e2a0'), 0, 0.2, -0.1, P.head); // hair
    const tail = mesh(G.cone(0.1, 0.7, 6), mat('#f3e2a0'), 0, 0.0, -0.32, P.head); tail.rotation.x = 2.6;
    for (const s of [-1, 1]) { const e = mesh(G.cone(0.05, 0.25, 4), mat(c.skin), s * 0.26, 0.15, 0, P.head); e.rotation.z = -s * 1.2; }
    mesh(G.cyl(0.12, 0.12, 0.75, 8), mat('#6a4a2a'), 0.15, 0.5, -0.3, P.torso).rotation.z = 0.3; // quiver
    const bow = pivot(P.handL, 0, 0, 0.1);
    mesh(G.tor(0.75, 0.04, 6, 20, Math.PI * 0.9), mat('#7a5230', { rough: 0.5 }), 0, 0, 0, bow).rotation.z = Math.PI / 2 + Math.PI * 0.05;
    mesh(G.cyl(0.006, 0.006, 1.45, 3), mat('#fff'), 0.0, 0, 0, bow);
    mesh(G.oct(0.08), glow(c.accent), 0, 0, 0.75, bow);
    bow.rotation.set(0, Math.PI / 2, 0);
    P.weapon = bow;
    const cape = mesh(G.box(0.5, 0.9, 0.03), mat(c.primary, { double: true }), 0, 0.2, -0.3, P.torso); cape.rotation.x = 0.12; P.cape = cape;
    return { root, P };
  },
  druid(c) {
    const { root, P } = humanoid({ colors: c, legMat: mat(c.secondary) });
    mesh(G.cone(0.52, 1.1, 12), mat(c.secondary, { rough: 0.85 }), 0, -0.45, 0, P.body);
    mesh(G.box(0.5, 0.5, 0.3), mat('#a0502a'), 0, 0.05, -0.12, P.head); // hair
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      mesh(G.sph(0.07, 6, 6), mat(i % 2 ? c.primary : c.accent, { emissive: c.primary, ei: 0.3 }), Math.cos(a) * 0.26, 0.28, Math.sin(a) * 0.26, P.head);
    }
    const staff = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.04, 0.06, 1.9, 6), mat('#6a4a2a'), 0, 0.4, 0, staff);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = mesh(G.sph(0.12, 6, 6), mat(c.primary, { emissive: c.primary, ei: 0.4 }), Math.cos(a) * 0.15, 1.4, Math.sin(a) * 0.15, staff);
      petal.scale.set(1, 0.4, 1);
    }
    P.orb = mesh(G.sph(0.08), glow(c.accent), 0, 1.42, 0, staff);
    staff.rotation.x = 0.15;
    P.weapon = staff;
    return { root, P };
  },
  brute(c) {
    const { root, P } = humanoid({ colors: c, bulk: 1.45, scale: 1.18, armMat: mat(c.skin), torsoMat: mat(c.skin, { rough: 0.7 }), eyeColor: '#ffdd33', eyeGlow: true });
    mesh(G.box(0.95, 0.35, 0.6), mat(c.primary), 0, 0.18, 0, P.torso); // kilt-ish belt armour
    for (const s of [-1, 1]) {
      mesh(G.sph(0.26, 8, 6), mat('#6a5040', { rough: 1, flat: true }), s * 0.55, 0.8, 0, P.torso).scale.set(1.2, 0.8, 1.2); // fur
      const tusk = mesh(G.cone(0.04, 0.22, 5), mat('#fff8e0'), s * 0.1, -0.02, 0.22, P.head); tusk.rotation.x = -0.5;
    }
    mesh(G.box(0.1, 0.25, 0.3), mat('#222'), 0, 0.35, 0, P.head); // mohawk
    const axe = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.05, 0.05, 1.3, 6), mat('#4a3020'), 0, 0, 0.45, axe).rotation.x = Math.PI / 2;
    const blade = mesh(G.cyl(0.45, 0.45, 0.06, 12, 1, false), mat('#c8c8c8', { metal: 0.8, rough: 0.3, emissive: c.accent, ei: 0.15 }), 0.25, 0, 1.0, axe);
    blade.rotation.z = Math.PI / 2; blade.scale.set(1, 1, 0.8);
    axe.rotation.x = -0.4;
    P.weapon = axe;
    return { root, P };
  },
  dwarf(c) {
    const { root, P } = humanoid({ colors: c, bulk: 1.4, scale: 0.95, hip: 0.75, metal: 0.4 });
    P.legL.scale.y = 0.75; P.legR.scale.y = 0.75;
    const beard = mesh(G.cone(0.28, 0.7, 8), mat('#d06a2a', { rough: 1 }), 0, -0.25, 0.14, P.head); beard.rotation.x = Math.PI + 0.25;
    mesh(G.cyl(0.28, 0.3, 0.22, 12), mat(c.primary, { metal: 0.7, rough: 0.3 }), 0, 0.24, 0, P.head);
    for (const s of [-1, 1]) { const w = mesh(G.cone(0.08, 0.35, 5), mat('#efe6d0'), s * 0.3, 0.32, 0, P.head); w.rotation.z = -s * 1.3; }
    const hammer = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.05, 0.05, 1.2, 6), mat('#5a3a20'), 0, 0, 0.4, hammer).rotation.x = Math.PI / 2;
    mesh(G.box(0.55, 0.38, 0.38), mat('#7a7f8a', { metal: 0.8, rough: 0.3 }), 0, 0, 1.0, hammer);
    mesh(G.box(0.58, 0.08, 0.4), glow(c.accent), 0, 0, 1.0, hammer);
    hammer.rotation.x = -0.4;
    P.weapon = hammer;
    return { root, P };
  },
  gunner(c) {
    const { root, P } = humanoid({ colors: c, rough: 0.7 });
    const coat = mesh(G.cyl(0.36, 0.5, 0.9, 10), mat(c.primary, { rough: 0.8 }), 0, -0.25, 0, P.body);
    coat.castShadow = true;
    mesh(G.cyl(0.42, 0.42, 0.05, 14), mat(c.secondary), 0, 0.2, 0, P.head);
    mesh(G.cyl(0.22, 0.27, 0.3, 10), mat(c.secondary), 0, 0.35, 0, P.head);
    mesh(G.box(0.38, 0.08, 0.05), mat(c.accent, { emissive: c.accent, ei: 0.6 }), 0, 0.22, 0.26, P.head); // goggles
    const gun = pivot(P.handR, 0, 0, 0);
    mesh(G.box(0.1, 0.16, 0.55), mat('#5a3a20'), 0, 0, 0.1, gun);
    mesh(G.cyl(0.05, 0.06, 1.1, 8), mat('#3a3a40', { metal: 0.9, rough: 0.3 }), 0, 0.04, 0.85, gun).rotation.x = Math.PI / 2;
    mesh(G.cyl(0.07, 0.07, 0.08, 8), mat(c.accent, { metal: 0.8 }), 0, 0.04, 1.38, gun).rotation.x = Math.PI / 2;
    gun.rotation.x = -1.2;
    P.weapon = gun;
    return { root, P };
  },
};

export function buildHeroModel(def) {
  const b = HERO_BUILDERS[def.model] || HERO_BUILDERS.knight;
  const r = b(def.colors, def);
  r.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  optimizeModel(r.root, keepSet(r.P));
  r.type = 'humanoid';
  return r;
}

function keepSet(P) {
  const k = new Set();
  for (const v of Object.values(P)) if (v && v.isMesh) k.add(v);
  return k;
}

// ---------------------------------------------------------------- minions
const minionCache = new Map();
function cloneRig(src) {
  const root = src.root.clone(true);
  const P = {};
  for (const [k, v] of Object.entries(src.P)) {
    if (!v || !v.isObject3D) { P[k] = v; continue; }
    P[k] = root.getObjectByProperty('uuid', v.uuid) || findByPath(src.root, root, v);
  }
  return { root, P, type: src.type };
}
function findByPath(srcRoot, dstRoot, obj) {
  const path = [];
  for (let o = obj; o && o !== srcRoot; o = o.parent) path.unshift(o.parent.children.indexOf(o));
  let d = dstRoot;
  for (const i of path) d = d.children[i];
  return d;
}
export function buildMinionModel(type, team, superM) {
  const key = type + team + (superM ? 's' : '');
  if (!minionCache.has(key)) {
    const m = buildMinionModelRaw(type, team, superM);
    optimizeModel(m.root, keepSet(m.P));
    minionCache.set(key, m);
  }
  const c = cloneRig(minionCache.get(key));
  return c;
}
function buildMinionModelRaw(type, team, superM) {
  const tc = team === 0 ? '#3d7dff' : '#e8413a';
  const tc2 = team === 0 ? '#bcd6ff' : '#ffc9b8';
  if (type === 'siege') {
    const root = new THREE.Group();
    const body = pivot(root, 0, 0.7, 0);
    mesh(G.box(1.3, 0.6, 1.7), mat('#6a4a2a', { rough: 0.9 }), 0, 0, 0, body);
    for (const x of [-0.7, 0.7]) for (const z of [-0.55, 0.55]) { const w = mesh(G.cyl(0.32, 0.32, 0.15, 10), mat('#3a2a1a'), x, -0.35, z, body); w.rotation.z = Math.PI / 2; }
    const barrel = mesh(G.cyl(0.22, 0.3, 1.3, 10), mat('#55595f', { metal: 0.8, rough: 0.3 }), 0, 0.5, 0.3, body); barrel.rotation.x = Math.PI / 2 - 0.3;
    mesh(G.box(1.35, 0.12, 1.75), mat(tc), 0, 0.3, 0, body);
    root.scale.setScalar(superM ? 1.3 : 1);
    return { root, P: { body }, type: 'cart' };
  }
  const colors = { primary: tc, secondary: '#4a4a55', accent: tc2, skin: team === 0 ? '#c8d8f0' : '#d8b8a8' };
  const { root, P } = humanoid({ colors, bulk: 1.0, scale: type === 'melee' ? 0.72 : 0.66, eyeColor: tc2, eyeGlow: true, metal: 0.5 });
  mesh(G.cyl(0.27, 0.28, 0.25, 10), mat(tc, { metal: 0.6, rough: 0.4 }), 0, 0.2, 0, P.head);
  if (type === 'melee') {
    const sw = pivot(P.handR, 0, 0, 0);
    mesh(G.box(0.08, 0.04, 0.9), mat('#ddd', { metal: 0.9, rough: 0.3 }), 0, 0, 0.5, sw);
    sw.rotation.x = -0.5; P.weapon = sw;
    const sh = pivot(P.handL, 0, 0, 0.15);
    mesh(G.cyl(0.35, 0.35, 0.08, 12), mat(tc, { metal: 0.5 }), 0, 0, 0, sh).rotation.x = Math.PI / 2;
  } else {
    mesh(G.cone(0.42, 0.9, 10), mat(tc), 0, -0.45, 0, P.body);
    const st = pivot(P.handR, 0, 0, 0);
    mesh(G.cyl(0.03, 0.03, 1.2, 6), mat('#5a3a20'), 0, 0.3, 0, st);
    P.orb = mesh(G.sph(0.13), glow(tc2), 0, 0.95, 0, st);
    P.weapon = st;
  }
  if (superM) root.scale.multiplyScalar(1.3);
  return { root, P, type: 'humanoid' };
}

// ---------------------------------------------------------------- structures
export function buildTowerModel(team, tier) {
  const tc = team === 0 ? '#4aa0ff' : '#ff4a4a';
  const root = new THREE.Group();
  const stone = mat('#d8d0c0', { rough: 0.8 });
  const dark = mat('#8a8070', { rough: 0.9 });
  mesh(G.cyl(2.0, 2.3, 0.8, 8), dark, 0, 0.4, 0, root);
  mesh(G.cyl(1.2, 1.6, 4.5, 8), stone, 0, 3.0, 0, root);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    mesh(G.box(0.5, 5.5, 0.5), mat(team === 0 ? '#e8e8f0' : '#3a3036', { metal: 0.3 }), Math.cos(a) * 1.4, 2.8, Math.sin(a) * 1.4, root);
  }
  mesh(G.cyl(1.6, 1.3, 0.5, 8), mat(team === 0 ? '#2a4a8a' : '#7a2020', { metal: 0.4 }), 0, 5.5, 0, root);
  const crystal = mesh(G.oct(0.9), mat(tc, { emissive: tc, ei: 1.4, rough: 0.2 }), 0, 7.0, 0, root);
  crystal.scale.y = 1.6;
  const ring = mesh(G.tor(1.3, 0.06, 6, 32), glow(tc, 0.8), 0, 7.0, 0, root);
  ring.rotation.x = Math.PI / 2;
  const light = mesh(G.sph(1.4, 10, 8), glow(tc, 0.15), 0, 7, 0, root);
  if (tier === 2) root.scale.setScalar(1.15);
  optimizeModel(root, new Set([crystal, ring, light]));
  return { root, P: { crystal, ring, light }, type: 'tower' };
}

export function buildNexusModel(team) {
  const tc = team === 0 ? '#5ab4ff' : '#ff5a4a';
  const root = new THREE.Group();
  mesh(G.cyl(4.2, 4.8, 1.0, 10), mat('#cfc6b4', { rough: 0.8 }), 0, 0.5, 0, root);
  mesh(G.cyl(3.0, 3.6, 1.2, 10), mat(team === 0 ? '#3a5a9a' : '#8a2a2a', { metal: 0.5 }), 0, 1.5, 0, root);
  const core = mesh(G.oct(2.0), mat(tc, { emissive: tc, ei: 1.6, rough: 0.1, metal: 0.2 }), 0, 5.5, 0, root);
  core.scale.y = 1.7;
  const shards = new THREE.Group();
  shards.position.y = 5.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = mesh(G.oct(0.5), mat(tc, { emissive: tc, ei: 1.2 }), Math.cos(a) * 3.3, Math.sin(i) * 0.8, Math.sin(a) * 3.3, shards);
    s.scale.y = 1.8;
  }
  root.add(shards);
  mesh(G.sph(3.2, 14, 10), glow(tc, 0.12), 0, 5.5, 0, root);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    mesh(G.box(0.7, 6, 0.7), mat('#e8e2d6'), Math.cos(a) * 4, 3, Math.sin(a) * 4, root);
    mesh(G.oct(0.4), glow(tc), Math.cos(a) * 4, 6.4, Math.sin(a) * 4, root);
  }
  return { root, P: { core, shards }, type: 'nexus' };
}

// ---------------------------------------------------------------- monsters
export function buildMonsterModel(type) {
  const root = new THREE.Group();
  const P = {};
  if (type === 'ember' || type === 'frost') {
    const fire = type === 'ember';
    const c1 = fire ? '#ff7a1a' : '#7fe0ff', c2 = fire ? '#ffd23a' : '#e8fbff';
    const body = pivot(root, 0, 1.8, 0); P.body = body;
    mesh(G.ico(0.9, 1), mat(c1, { emissive: c1, ei: 1.0, flat: true, rough: 0.3 }), 0, 0, 0, body);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = mesh(fire ? G.cone(0.25, 1.0, 5) : G.oct(0.3), mat(c2, { emissive: c1, ei: 0.8, flat: true }), Math.cos(a) * 0.8, 0.3 + (i % 2) * 0.3, Math.sin(a) * 0.8, body);
      sp.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      if (!fire) sp.scale.y = 2;
    }
    mesh(G.sph(1.5, 12, 10), glow(c1, 0.18), 0, 0, 0, body);
    for (const s of [-1, 1]) mesh(G.sph(0.12), mat('#fff', { emissive: '#fff', ei: 2 }), s * 0.3, 0.2, 0.8, body);
    P.float = true;
    return { root, P, type: 'floater' };
  }
  if (type === 'wolf') {
    const body = pivot(root, 0, 0.8, 0); P.body = body;
    const fur = mat('#5a5560', { rough: 1, flat: true });
    mesh(G.box(0.7, 0.6, 1.5), fur, 0, 0, 0, body);
    const head = pivot(body, 0, 0.25, 0.85); P.head = head;
    mesh(G.box(0.5, 0.45, 0.6), fur, 0, 0, 0.1, head);
    mesh(G.box(0.3, 0.25, 0.4), fur, 0, -0.08, 0.5, head);
    for (const s of [-1, 1]) { mesh(G.cone(0.1, 0.25, 4), fur, s * 0.17, 0.3, 0, head); mesh(G.sph(0.05), mat('#ff8a2a', { emissive: '#ff6a00', ei: 2 }), s * 0.14, 0.08, 0.38, head); }
    const legs = [];
    for (const x of [-0.25, 0.25]) for (const z of [-0.55, 0.55]) { const l = pivot(body, x, -0.2, z); mesh(G.box(0.16, 0.6, 0.16), fur, 0, -0.3, 0, l); legs.push(l); }
    P.legs = legs;
    const tail = mesh(G.cone(0.12, 0.7, 5), fur, 0, 0.15, -0.95, body); tail.rotation.x = -2.2;
    return { root, P, type: 'quad' };
  }
  if (type === 'beetle') {
    const body = pivot(root, 0, 0.7, 0); P.body = body;
    const shell = mesh(G.sph(0.9, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#3a7a9a', { metal: 0.6, rough: 0.25 }), 0, -0.1, 0, body);
    shell.scale.set(1, 0.9, 1.3);
    for (let i = 0; i < 4; i++) mesh(G.oct(0.22), mat('#a8f0ff', { emissive: '#4ad0ff', ei: 1 }), (i % 2 - 0.5) * 0.6, 0.6, (i < 2 ? -0.3 : 0.3), body).scale.y = 2;
    const head = pivot(body, 0, 0, 1.1); P.head = head;
    mesh(G.sph(0.35), mat('#24303a'), 0, 0, 0, head);
    for (const s of [-1, 1]) { const m = mesh(G.cone(0.06, 0.5, 4), mat('#ddd'), s * 0.18, 0, 0.35, head); m.rotation.x = Math.PI / 2; m.rotation.z = s * 0.4; }
    const legs = [];
    for (const z of [-0.5, 0, 0.5]) for (const s of [-1, 1]) { const l = pivot(body, s * 0.7, -0.2, z); const lg = mesh(G.box(0.6, 0.08, 0.08), mat('#24303a'), s * 0.3, -0.2, 0, l); lg.rotation.z = s * 0.6; legs.push(l); }
    P.legs = legs;
    return { root, P, type: 'quad' };
  }
  if (type === 'golem') {
    const { root: r, P: p } = humanoid({ colors: { primary: '#8a8478', secondary: '#6a6458', accent: '#7affc8', skin: '#9a9488' }, bulk: 1.8, scale: 2.0, eyeColor: '#7affc8', eyeGlow: true, rough: 1 });
    p.torso.traverse((o) => { if (o.isMesh && o.geometry.type === 'CylinderGeometry') o.material = mat('#8a8478', { flat: true, rough: 1 }); });
    for (let i = 0; i < 5; i++) mesh(G.ico(0.25, 0), mat('#7a7468', { flat: true }), (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.6, -0.3, p.torso);
    mesh(G.oct(0.2), glow('#7affc8'), 0, 0.45, 0.32, p.torso);
    return { root: r, P: p, type: 'humanoid' };
  }
  if (type === 'wyrm') {
    const body = pivot(root, 0, 2.5, 0); P.body = body;
    const scale = mat('#6a2a8a', { metal: 0.4, rough: 0.4, flat: true });
    const belly = mat('#e8c070', { rough: 0.6 });
    const segs = [];
    for (let i = 0; i < 7; i++) {
      const s = pivot(body, 0, 0, -i * 1.1);
      const r = 1.2 - i * 0.12;
      mesh(G.sph(r, 12, 10), scale, 0, 0, 0, s);
      mesh(G.cone(0.25, 0.8, 5), mat('#ffb03a', { emissive: '#ff7a1a', ei: 0.4 }), 0, r * 0.9, 0, s);
      segs.push(s);
    }
    P.segs = segs;
    const head = pivot(body, 0, 0.8, 1.4); P.head = head;
    mesh(G.box(1.2, 0.9, 1.6), scale, 0, 0, 0.3, head);
    mesh(G.box(0.9, 0.35, 1.0), belly, 0, -0.45, 0.6, head);
    for (const s of [-1, 1]) {
      const horn = mesh(G.cone(0.15, 1.2, 6), mat('#f0e6d0'), s * 0.4, 0.7, -0.2, head); horn.rotation.x = -0.8;
      mesh(G.sph(0.12), mat('#ffea4a', { emissive: '#ffcc00', ei: 2 }), s * 0.4, 0.2, 1.0, head);
      const wing = pivot(body, s * 1.0, 0.8, -0.6);
      const w = mesh(G.box(3.4, 0.08, 1.8), mat('#9a4aba', { double: true, transparent: true, opacity: 0.9 }), s * 1.7, 0, 0, wing);
      w.rotation.z = s * 0.2;
      P[s < 0 ? 'wingL' : 'wingR'] = wing;
    }
    mesh(G.sph(2.5, 12, 10), glow('#b06bff', 0.08), 0, 0, 0, body);
    return { root, P, type: 'wyrm' };
  }
  return { root, P, type: 'none' };
}
