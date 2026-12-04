// Hand-authoring kit for hero models.
// Heroes are composed in code from shaped primitives (lathes, tapered tubes,
// extruded outlines, cloth grids). Every part carries its own colour and a
// per-vertex [metalness, roughness, emissive, sway] vector, so after authoring
// all parts that hang off the same animated pivot are merged into ONE mesh with
// ONE shared material -> ~10-12 draw calls per hero regardless of detail.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ quality
let forcedQuality = null;
export function setModelQuality(q) { forcedQuality = q; }
function currentQuality() {
  if (forcedQuality) return forcedQuality;
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem('loe_settings') || '{}');
    if (s.quality) return s.quality;
  } catch { /* ignore */ }
  return /Android|iPhone|iPad|Mobile/i.test(globalThis.navigator?.userAgent || '') ? 'medium' : 'high';
}
let segMul = 1;
export function beginModel(f = 1) {
  const q = currentQuality();
  segMul = (q === 'low' ? 0.5 : q === 'medium' ? 0.68 : 0.85) * f;
}
export const seg = (n, min = 3) => Math.max(min, Math.round(n * segMul));

// ------------------------------------------------------------------ materials
const timeU = { value: 0 };
let opaqueMat = null, glowMat = null;
export function heroMaterial() {
  if (opaqueMat) return opaqueMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 mre;\nvarying vec3 vMRE;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMRE = mre.xyz;
        if (mre.w > 0.0) {
          float ph = uTime * 3.1 + modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.9;
          transformed.z += sin(ph + transformed.y * 2.6) * 0.075 * mre.w;
          transformed.x += sin(ph * 0.77 + transformed.y * 3.3 + transformed.x * 2.0) * 0.04 * mre.w;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMRE;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMRE.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMRE.x;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vMRE.z;');
  };
  m.customProgramCacheKey = () => 'loe-hero-mre';
  m.onBeforeRender = () => { timeU.value = performance.now() / 1000; };
  opaqueMat = m;
  return m;
}
function heroGlowMaterial() {
  if (glowMat) return glowMat;
  glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  return glowMat;
}

// ------------------------------------------------------------------ geometry
const V2 = (a) => a.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
export const GEO = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  sph: (r, w = 12, h = 8) => new THREE.SphereGeometry(r, seg(w, 5), seg(h, 4)),
  band: (r, t0, dt, w = 16) => new THREE.SphereGeometry(r, seg(w, 5), 1, 0, Math.PI * 2, t0, dt),
  hemi: (r, w = 14, h = 6, thetaLen = Math.PI / 2) => new THREE.SphereGeometry(r, seg(w, 5), seg(h, 3), 0, Math.PI * 2, 0, thetaLen),
  cyl: (rt, rb, h, s = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg(s, 4), 1, open),
  cone: (r, h, s = 10) => new THREE.ConeGeometry(r, h, seg(s, 4)),
  tor: (r, t, rs = 6, ts = 20, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, seg(rs, 3), seg(ts, 6), arc),
  oct: (r) => new THREE.OctahedronGeometry(r),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  capsule: (r, l, s = 10) => new THREE.CapsuleGeometry(r, l, seg(3, 2), seg(s, 5)),
  // Profile of [radius, y] pairs revolved around Y.
  // (profile order doesn't matter: it's flipped to bottom->top so faces point outward)
  lathe: (prof, s = 14, phi0 = 0, phiLen = Math.PI * 2) => new THREE.LatheGeometry(V2(prof[0][1] > prof[prof.length - 1][1] ? [...prof].reverse() : prof), seg(s, 5), phi0, phiLen),
  // Extruded 2D outline ([x,y] pairs) of given depth, centred on z.
  shape: (pts, depth = 0.04, bevel = 0.012, curveSeg = 4) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: curveSeg });
    g.translate(0, 0, -depth / 2);
    return g;
  },
  // Tube along a Catmull-Rom curve with radius tapering r0 -> r1.
  tube: (pts, r0, r1 = r0, tub = 12, rad = 6) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const ts = seg(tub, 4), rs = seg(rad, 4);
    const g = new THREE.TubeGeometry(curve, ts, 1, rs, false);
    const pos = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= ts; i++) {
      curve.getPointAt(i / ts, c);
      const r = r0 + (r1 - r0) * (i / ts);
      for (let j = 0; j <= rs; j++) {
        const k = i * (rs + 1) + j;
        v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
    }
    return g;
  },
  // Two-sided cloth panel hanging from y=0 down to -len. wTop/wBot widths,
  // wrap = how much it curves around the body, hem(x01) -> extra length.
  cloth: (wTop, wBot, len, wrap = 0.15, sx = 6, sy = 6, hem = null, thick = 0.012) => {
    const nx = seg(sx, 2), ny = seg(sy, 2);
    const front = new THREE.PlaneGeometry(1, 1, nx, ny);
    const p = front.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, v = 0.5 - p.getY(i); // v: 0 top -> 1 bottom
      const w = wTop + (wBot - wTop) * v;
      const x = (u - 0.5) * w;
      const l = len + (hem ? hem(u) * v : 0);
      // edges curl toward +z (around the body when hung on the back)
      const z = wrap * ((u - 0.5) * 2) ** 2 * (1 - v * 0.5);
      p.setXYZ(i, x, -v * l, z);
    }
    front.computeVertexNormals();
    const back = front.clone();
    back.translate(0, 0, -thick);
    const idx = back.index.array;
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
    back.computeVertexNormals();
    return mergeGeometries([front, back], false);
  },
};

// ------------------------------------------------------------------ authoring
const tmpC = new THREE.Color();
// spec: { c: colour, m: metal, r: rough, e: emissive, s: sway (number or fn(x,y,z)), glow: additive, flat }
export function part(parent, geo, spec, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geo);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  if (typeof scl === 'number') mesh.scale.setScalar(scl); else mesh.scale.set(...scl);
  mesh.userData.spec = spec;
  parent.add(mesh);
  return mesh;
}
// Animated pivot: everything below it (until the next animated pivot) is merged into it.
export function node(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.anim = true;
  parent.add(g);
  return g;
}
// Static sub-frame for convenient authoring (merged into its animated ancestor).
export function frame(parent, pos = [0, 0, 0], rot = [0, 0, 0], scl = 1) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.set(...rot);
  if (typeof scl === 'number') g.scale.setScalar(scl); else g.scale.set(...scl);
  parent.add(g);
  return g;
}

function prepGeometry(mesh, rel) {
  const spec = mesh.userData.spec;
  let g = mesh.geometry;
  if (spec.flat) { g = g.index ? g.toNonIndexed() : g.clone(); g.deleteAttribute('normal'); g.computeVertexNormals(); }
  else g = g.clone();
  for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.index) { const ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
  g.applyMatrix4(rel);
  if (rel.determinant() < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; }
  }
  tmpC.set(spec.c);
  const k = spec.glow ? (spec.o ?? 1) : 1;
  const col = new Float32Array(n * 3), mre = new Float32Array(n * 4);
  const pos = g.attributes.position; // node-space positions (sway fns use these)
  for (let i = 0; i < n; i++) {
    col[i * 3] = tmpC.r * k; col[i * 3 + 1] = tmpC.g * k; col[i * 3 + 2] = tmpC.b * k;
    mre[i * 4] = (spec.m ?? 0.05) * 0.6; // no env map in the arena: keep metals readable
    mre[i * 4 + 1] = spec.r ?? 0.65;
    mre[i * 4 + 2] = spec.e ?? 0;
    mre[i * 4 + 3] = typeof spec.s === 'function' ? spec.s(pos.getX(i), pos.getY(i), pos.getZ(i)) : (spec.s ?? 0);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('mre', new THREE.BufferAttribute(mre, 4));
  return g;
}

// Merge every authored part into its nearest animated ancestor, one mesh per
// (pivot, opaque|glow). Returns triangle count.
export function finalize(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => { if (o.isMesh && o.userData.spec) parts.push(o); });
  const buckets = new Map();
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  for (const m of parts) {
    let a = m.parent;
    while (a !== root && !a.userData.anim) a = a.parent;
    const key = a.uuid + (m.userData.spec.glow ? 'g' : 'o');
    if (!buckets.has(key)) buckets.set(key, { anc: a, glow: !!m.userData.spec.glow, geos: [] });
    inv.copy(a.matrixWorld).invert();
    rel.multiplyMatrices(inv, m.matrixWorld);
    buckets.get(key).geos.push(prepGeometry(m, rel));
  }
  for (const m of parts) { m.parent.remove(m); m.geometry.dispose(); }
  let tris = 0;
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    merged.computeBoundingSphere();
    merged.boundingSphere.radius += 0.15; // room for cloth sway
    const mesh = new THREE.Mesh(merged, b.glow ? heroGlowMaterial() : heroMaterial());
    mesh.castShadow = !b.glow;
    if (b.glow) mesh.renderOrder = 2;
    b.anc.add(mesh);
    b.anc.userData.mesh = mesh;
    tris += merged.index.count / 3;
  }
  return tris;
}

// Secondary motion: run fn(t, renderer) right before the pivot's merged meshes
// draw (hooked on each of them; whichever draws first runs it, once per render).
export function onDraw(pivotNode, fn) {
  let last = '';
  const run = (renderer, scene, camera) => {
    const key = renderer.info.render.frame + ':' + camera.uuid + ':' + camera.position.z;
    if (key === last) return;
    last = key;
    fn(performance.now() / 1000, renderer);
    pivotNode.updateMatrixWorld(true);
  };
  for (const m of pivotNode.children) if (m.isMesh) m.onBeforeRender = run;
}

// Offscreen portrait renderers (hero select) keep their drawing buffer; the
// in-game renderer does not. Used to pose/frame heroes for their portraits.
const portraitCache = new WeakMap();
export function isPortrait(renderer) {
  let v = portraitCache.get(renderer);
  if (v === undefined) { v = !!renderer.getContextAttributes?.()?.preserveDrawingBuffer; portraitCache.set(renderer, v); }
  return v;
}
// Portrait framing: head centred for the close-up, weapons raised beside the
// body instead of pointing into the camera. Never runs for the game renderer.
export function portraitPose(r) {
  const { root, P } = r;
  root.updateMatrixWorld(true);
  const hp = new THREE.Vector3();
  P.head.getWorldPosition(hp);
  const headY = hp.y + 0.12 * root.scale.y;
  const wps = [P.weapon, P.weapon2].filter((w) => w && w.isObject3D && w.userData.anim);
  let last = '';
  const run = (renderer, scene, camera) => {
    if (!isPortrait(renderer)) return;
    const key = renderer.info.render.frame + ':' + camera.position.z;
    if (key === last) return;
    last = key;
    const face = camera.position.z < 4;
    root.position.y = face ? 2.17 - headY : 0;
    for (const w of wps) {
      const right = w === P.weapon && P.weaponHand !== 'L';
      const armX = (right ? P.armR : P.armL).rotation.x;
      if (w.userData.axis === 'y') w.rotation.set(-armX + 0.05, 0, right ? -0.12 : 0.12);
      else w.rotation.set(-PI_2 - armX + 0.08, right ? 0.3 : -0.3, 0);
    }
    root.updateMatrixWorld(true);
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    const prev = o.onBeforeRender;
    o.onBeforeRender = function (...a) { run(...a); prev.apply(this, a); };
  });
}
const PI_2 = Math.PI / 2;

// Sway weight helper: 0 at y>=y0 growing to 1 at y0-len.
export const swayDown = (y0, len, pow = 1.4, amt = 1) => (x, y) => amt * Math.min(1, Math.max(0, (y0 - y) / len)) ** pow;
