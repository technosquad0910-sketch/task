// Shared hand-tuned humanoid anatomy. Rig (pivot names/positions) matches what
// the procedural animator in view.js drives: body, legL/R, torso, head,
// armL/R, handL/R (+ optional cape/orb/weapon set by the hero builders).
import * as THREE from 'three';
import { GEO, part, node, frame } from './kit.js';

// Head profile (radius, y) — tapered chin, broad cranium.
const HEAD = [[0, -0.105], [0.06, -0.1], [0.115, -0.065], [0.15, -0.01], [0.172, 0.06], [0.185, 0.14], [0.178, 0.22], [0.145, 0.29], [0.08, 0.33], [0, 0.34]];

const PI = Math.PI;
const HEAD_R = (y) => {
  for (let i = 1; i < HEAD.length; i++) {
    const [r0, y0] = HEAD[i - 1], [r1, y1] = HEAD[i];
    if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return 0;
};

export function anatomy(o) {
  const root = new THREE.Group();
  const bw = o.bulk ?? 1; // width multiplier
  const hip = o.hip ?? 1.0;
  const legLen = o.legLen ?? 1; // leg length multiplier (dwarf < 1)
  const skin = { c: o.skin, r: 0.62, m: 0 };
  const body = node(root, 0, hip, 0);
  const P = { body };

  // ---- pelvis
  part(body, GEO.lathe([[0, -0.17], [0.19, -0.15], [0.25, -0.05], [0.265, 0.06], [0.25, 0.16], [0, 0.17]], 14), o.pelvis, [0, 0, 0], [0, 0, 0], [bw, 1, 0.78 * bw]);

  // ---- legs
  const L = legLen;
  for (const side of [-1, 1]) {
    const leg = node(body, side * 0.145 * bw, -0.02, 0);
    P[side < 0 ? 'legL' : 'legR'] = leg;
    part(leg, GEO.lathe([[0, 0.06], [0.115, 0.03], [0.128, -0.1], [0.115, -0.3], [0.088, -0.44], [0.08, -0.5], [0, -0.505]], 12), o.thigh, [0, 0, 0], [0, 0, 0], [bw, L, bw]);
    part(leg, GEO.sph(0.08, 10, 8), o.knee || o.thigh, [0, -0.46 * L, 0.006]);
    part(leg, GEO.lathe([[0, -0.41], [0.078, -0.42], [0.086, -0.48], [0.098, -0.58], [0.082, -0.72], [0.062, -0.84], [0, -0.86]], 12), o.shin, [0, 0, 0], [0, 0, 0], [bw, L, bw]);
    // boot: cuff + foot
    const fy = -0.9 * L - (1 - L) * 0.04;
    const boot = frame(leg, [0, fy, 0]);
    part(boot, GEO.lathe([[0, 0.03], [0.072, 0.04], [0.08, 0.13 + (o.bootH ?? 0.12)], [0.0, 0.13 + (o.bootH ?? 0.12)]], 12), o.boot, [0, 0, 0], [0, 0, 0], [bw, 1, bw]);
    part(boot, GEO.sph(0.1, 12, 8), o.boot, [0, 0.0, 0.05], [0, 0, 0], [0.82 * bw, 0.72, 1.65]);
    part(boot, GEO.box(0.15 * bw, 0.03, 0.3), o.sole || { c: '#2a2018', r: 0.9 }, [0, -0.06, 0.05]);
    P[side < 0 ? 'footL' : 'footR'] = boot;
  }

  // ---- torso
  const torso = node(body, 0, 0.1, 0);
  P.torso = torso;
  const chest = o.chestProfile || [[0, 0], [0.235, 0], [0.245, 0.12], [0.23, 0.26], [0.265, 0.42], [0.305, 0.56], [0.315, 0.64], [0.27, 0.74], [0.16, 0.8], [0.07, 0.83], [0, 0.83]];
  part(torso, GEO.lathe(chest, 16), o.chest, [0, 0, 0], [0, 0, 0], [bw, 1, 0.7 * bw]);
  part(torso, GEO.cyl(0.066, 0.078, 0.24, 10), o.neck || skin, [0, 0.88, 0.005]);
  for (const side of [-1, 1]) part(torso, GEO.sph(0.105, 12, 8), o.shoulder || o.upper, [side * 0.33 * bw, 0.67, 0]);

  // ---- arms
  for (const side of [-1, 1]) {
    const arm = node(torso, side * 0.37 * bw, 0.68, 0);
    P[side < 0 ? 'armL' : 'armR'] = arm;
    part(arm, GEO.lathe([[0, 0.05], [0.085, 0.01], [0.088, -0.12], [0.068, -0.29], [0.062, -0.34], [0, -0.345]], 12), o.upper, [0, 0, 0], [0, 0, 0], [bw, 1, bw]);
    part(arm, GEO.sph(0.058, 10, 8), o.elbow || o.upper, [0, -0.3, -0.005]);
    const fore = frame(arm, [0, -0.3, 0], [-0.28, 0, 0]);
    P[side < 0 ? 'foreL' : 'foreR'] = fore;
    part(fore, GEO.lathe([[0, 0.04], [0.06, 0.035], [0.066, -0.02], [0.07, -0.1], [0.05, -0.26], [0, -0.28]], 12), o.fore, [0, 0, 0], [0, 0, 0], [bw, 1, bw]);
    const hand = frame(arm, [0, -0.6, 0.08]);
    P[side < 0 ? 'handL' : 'handR'] = hand;
    // fist: knuckles + palm + thumb
    part(hand, GEO.sph(0.058, 10, 8), o.hand || skin, [0, 0.01, 0], [0, 0, 0], [0.85 * bw, 1.05, 1.1]);
    part(hand, GEO.capsule(0.02, 0.05, 6), o.hand || skin, [side * -0.04, 0.0, 0.035], [0.9, 0, 0]);
  }

  // ---- head
  const head = node(torso, 0, 0.98, 0);
  P.head = head;
  part(head, GEO.lathe(HEAD, 18), skin, [0, 0, 0], [0, 0, 0], [0.95 * (o.headW ?? 1), 1, 1.06]);
  const f = o.face ?? {};
  if (f.features !== false) {
    // nose, mouth
    part(head, GEO.sph(0.026, 8, 6), skin, [0, 0.075, 0.178], [0, 0, 0], [0.75, 1.2, 1]);
    part(head, GEO.box(0.055, 0.008, 0.01), { c: f.lip || '#8a4a3a', r: 0.6 }, [0, 0.008, 0.168]);
    // eyes
    for (const s of [-1, 1]) {
      if (f.eyes !== 'none') {
        const ec = f.eyeColor || '#24303a';
        if (f.eyes === 'glow') part(head, GEO.sph(0.024, 8, 6), { c: ec, e: 2.2 }, [s * 0.064, 0.118, 0.158], [0, 0, 0], [1.3, 0.6, 0.6]);
        else {
          part(head, GEO.sph(0.024, 8, 6), { c: '#f4f0ea', r: 0.3 }, [s * 0.064, 0.118, 0.152], [0, 0, 0], [1.25, 0.8, 0.6]);
          part(head, GEO.sph(0.014, 6, 6), { c: ec, r: 0.2, e: f.irisGlow ?? 0.25 }, [s * 0.064, 0.118, 0.164], [0, 0, 0], [1, 1, 0.5]);
        }
      }
      if (f.brow) part(head, GEO.box(0.07, 0.016, 0.022), { c: f.brow, r: 0.9 }, [s * 0.066, 0.158 + (f.browY ?? 0), 0.166], [0, 0, s * (f.browTilt ?? -0.12)]);
      if (f.ears === 'elf') part(head, GEO.cone(0.038, 0.24, 6), skin, [s * 0.19, 0.13, -0.02], [0.35, 0, -s * 1.15], [1, 1, 0.45]);
      else if (f.ears !== 'none') part(head, GEO.sph(0.038, 8, 6), skin, [s * 0.172, 0.1, 0], [0, 0, 0], [0.45, 1, 0.75]);
    }
  }
  root.scale.setScalar(o.scale ?? 1);
  // Chest surface helpers so costume details sit on (not inside) the torso.
  const rAt = (y) => {
    for (let i = 1; i < chest.length; i++) {
      const [r0, y0] = chest[i - 1], [r1, y1] = chest[i];
      if (y1 !== y0 && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
    }
    return 0.2;
  };
  const fz = (y, off = 0.012) => rAt(y) * 0.7 * bw + off;
  const sx = (y, off = 0) => rAt(y) * bw + off;
  // Hair / caps that hug the skull: crown above a forehead hairline + back of head.
  const hs = [0.95 * (o.headW ?? 1), 1, 1.06];
  const hair = (spec, h = {}) => {
    const y0 = h.y0 ?? 0.19, k = h.puff ?? 1.08, d = h.d ?? 0.008;
    const crown = [[HEAD_R(y0) * k + d, y0 - 0.01]];
    for (const [r, y] of HEAD) if (y > y0) crown.push([r * k + d, y + (r === 0 ? d * 2 : 0)]);
    part(head, GEO.lathe(crown, 18), spec, [0, 0, -0.004], [0, 0, 0], hs);
    if (h.back !== false) {
      const yb = h.yb ?? -0.02;
      const back = [[HEAD_R(yb) * k + d, yb], ...HEAD.filter(([, y]) => y > yb && y < y0 + 0.04).map(([r, y]) => [r * k + d, y]), [HEAD_R(y0 + 0.04) * k + d, y0 + 0.04]];
      part(head, GEO.lathe(back, 12, PI / 2 + 0.28, PI - 0.56), spec, [0, 0, -0.006], [0, 0, 0], hs);
    }
  };
  return { root, P, skin, fz, sx, bw, hair };
}
