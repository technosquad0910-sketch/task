// Original procedural 3D models for heroes, minions, structures and monsters.
// Each model exposes named pivot parts used by the procedural animator.
import * as THREE from 'three';
import { mat, glow } from './materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HERO_BUILDERS, ARCHETYPE_BUILDERS } from './heroes/builders.js';
import { beginModel, finalize, portraitPose } from './heroes/kit.js';
import { buildMinionKit } from './heroes/minions.js';
export { setModelQuality } from './heroes/kit.js';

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
// Heroes are hand-authored in code (see ./heroes/): shaped lathes, tubes,
// extruded outlines and cloth panels, merged per animated pivot into a single
// vertex-coloured mesh (one shared material) -> ~10-12 draw calls per hero.
export function buildHeroModel(def) {
  beginModel();
  const b = HERO_BUILDERS[def.id] || ARCHETYPE_BUILDERS[def.model] || ARCHETYPE_BUILDERS.knight;
  const r = b(def.colors, def);
  r.tris = finalize(r.root);
  for (const f of r.post || []) f();
  delete r.post;
  portraitPose(r);
  r.type = 'humanoid';
  return r;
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
    minionCache.set(key, buildMinionKit(type, team, superM));
  }
  const c = cloneRig(minionCache.get(key));
  return c;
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
