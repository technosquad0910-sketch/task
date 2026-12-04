// Lane minions authored with the same kit as heroes (one material per pivot),
// so a whole wave costs far fewer draw calls than the old multi-material rigs.
import * as THREE from 'three';
import { GEO, part, node, frame, beginModel, finalize } from './kit.js';
import { anatomy } from './anatomy.js';

const PI = Math.PI;
const S = (c, o = {}) => ({ c, ...o });

export function buildMinionKit(type, team, superM) {
  beginModel(0.7);
  const tc = team === 0 ? '#3d7dff' : '#e8413a';
  const tcD = team === 0 ? '#22448a' : '#8a2222';
  const tc2 = team === 0 ? '#bcd6ff' : '#ffc9b8';
  const steel = S('#a8b0bc', { m: 0.5, r: 0.35 });
  const team_ = S(tc, { r: 0.55 });
  const glowT = S(tc2, { e: 1.8, r: 0.4 });
  let r;
  if (type === 'siege') {
    const root = new THREE.Group();
    const body = node(root, 0, 0.7, 0);
    const wood = S('#6a4a2a', { r: 0.9 });
    part(body, GEO.box(1.2, 0.5, 1.6), wood);
    for (const x of [-0.45, 0, 0.45]) part(body, GEO.box(0.06, 0.52, 1.62), S('#4a3420', { r: 0.9 }), [x, 0, 0]);
    part(body, GEO.box(1.26, 0.12, 1.66), team_, [0, 0.28, 0]);
    for (const x of [-0.68, 0.68]) for (const z of [-0.55, 0.55]) {
      part(body, GEO.cyl(0.32, 0.32, 0.14, 12), S('#3a2a1a', { r: 0.9 }), [x, -0.35, z], [0, 0, PI / 2]);
      part(body, GEO.cyl(0.1, 0.1, 0.16, 8), steel, [x, -0.35, z], [0, 0, PI / 2]);
    }
    const gun = frame(body, [0, 0.5, 0.2], [PI / 2 - 0.35, 0, 0]);
    part(gun, GEO.cyl(0.2, 0.28, 1.3, 12), S('#55595f', { m: 0.6, r: 0.3 }));
    for (const y of [-0.4, 0.1, 0.55]) part(gun, GEO.tor(0.25 - y * 0.05, 0.04, 5, 14), S(tc, { m: 0.4, r: 0.4 }), [0, y, 0], [PI / 2, 0, 0]);
    part(gun, GEO.cyl(0.13, 0.13, 0.02, 10), glowT, [0, 0.66, 0]);
    root.scale.setScalar(superM ? 1.3 : 1);
    r = { root, P: { body }, type: 'cart' };
  } else {
    const melee = type === 'melee';
    const A = anatomy({
      skin: team === 0 ? '#c8d8f0' : '#d8b8a8', bulk: 1.0, scale: (melee ? 0.72 : 0.66) * (superM ? 1.3 : 1),
      pelvis: S('#4a4a55'), thigh: S('#4a4a55'), shin: steel, boot: S('#3a3a44', { r: 0.6 }), bootH: 0.1,
      chest: melee ? steel : team_, upper: S('#4a4a55'), fore: melee ? steel : team_, hand: S('#3a3a44'),
      face: { eyes: 'glow', eyeColor: tc2, ears: 'none' },
    });
    const { root, P, fz } = A;
    const H = P.head, T = P.torso;
    if (melee) {
      part(H, GEO.lathe([[0.0, 0.37], [0.13, 0.35], [0.205, 0.26], [0.215, 0.12], [0.21, 0.02]], 12, 0.8, PI * 2 - 1.6), steel, [0, 0, 0], [0, 0, 0], [1, 1, 1.08]);
      part(H, GEO.lathe([[0.0, 0.37], [0.13, 0.35], [0.205, 0.26], [0.215, 0.2]], 10, -0.8, 1.6), steel, [0, 0, 0], [0, 0, 0], [1, 1, 1.08]);
      part(H, GEO.shape([[-0.2, 0], [0.2, 0], [0.15, 0.12], [-0.15, 0.12]], 0.04, 0), team_, [0, 0.36, -0.02], [0, PI / 2, 0]);
      part(T, GEO.cloth(0.3, 0.28, 0.55, -0.05, 2, 3), { ...team_, s: 0.4 }, [0, 0.15, fz(0.15, 0.004)]);
      for (const s of [-1, 1]) part(s < 0 ? P.armL : P.armR, GEO.hemi(0.14, 10, 4), team_, [s * 0.02, 0.03, 0], [0, 0, -s * 0.35], [1.1, 0.7, 1]);
      const sw = frame(P.handR, [0, 0, 0], [-0.5, 0, 0]);
      part(sw, GEO.cyl(0.025, 0.025, 0.16, 6), S('#4a3020'), [0, 0, 0], [PI / 2, 0, 0]);
      part(sw, GEO.box(0.22, 0.04, 0.04), steel, [0, 0, 0.09]);
      part(sw, GEO.shape([[0, -0.04], [0.68, -0.035], [0.8, 0], [0.68, 0.035], [0, 0.04]], 0.02, 0), S('#e4e8ee', { m: 0.6, r: 0.25 }), [0, 0, 0.1], [0, -PI / 2, 0]);
      P.weapon = sw;
      const sh = frame(P.handL, [-0.04, 0, 0.12], [0, 0.2, 0]);
      part(sh, GEO.cyl(0.33, 0.33, 0.05, 14), team_, [0, 0, 0], [PI / 2, 0, 0]);
      part(sh, GEO.tor(0.33, 0.03, 4, 16), steel, [0, 0, 0]);
      part(sh, GEO.sph(0.08, 8, 6), steel, [0, 0, 0.03], [0, 0, 0], [1, 1, 0.6]);
      part(sh, GEO.box(0.06, 0.4, 0.02), S(tc2, { r: 0.5 }), [0, 0, 0.03]);
    } else {
      part(P.body, GEO.lathe([[0.26, 0.14], [0.3, -0.1], [0.36, -0.5], [0.42, -0.92]], 12), { c: tc, r: 0.7, s: (x, y) => Math.max(0, -y - 0.2) }, [0, 0, 0], [0, 0, 0], [1, 1, 0.88]);
      part(P.body, GEO.tor(0.42, 0.02, 4, 16), glowT, [0, -0.9, 0], [PI / 2, 0, 0], [1, 0.88, 1]);
      part(H, GEO.lathe([[0.2, -0.1], [0.225, 0.02], [0.232, 0.16], [0.21, 0.29], [0.14, 0.38], [0.0, 0.42]], 12, 0.8, PI * 2 - 1.6), S(tcD, { r: 0.7 }), [0, 0, -0.01], [0, 0, 0], [1, 1, 1.1]);
      part(H, GEO.lathe([[0.205, 0.24], [0.2, 0.3], [0.14, 0.38], [0.0, 0.42]], 8, -0.8, 1.6), S(tcD, { r: 0.7 }), [0, 0, -0.01], [0, 0, 0], [1, 1, 1.1]);
      const st = frame(P.handR);
      part(st, GEO.cyl(0.025, 0.03, 1.3, 6), S('#5a3a20'), [0, 0.25, 0]);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; part(st, GEO.cone(0.025, 0.18, 4), steel, [Math.cos(a) * 0.07, 0.95, Math.sin(a) * 0.07], [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4]); }
      const orb = node(st, 0, 1.02, 0);
      part(orb, GEO.sph(0.11, 10, 8), glowT);
      P.orb = orb;
      P.weapon = st;
    }
    r = { root, P, type: 'humanoid' };
  }
  finalize(r.root);
  return r;
}
