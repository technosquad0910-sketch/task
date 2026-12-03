// Pure math / utility helpers. No DOM, no rendering. Portable to GDScript 1:1.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));
export const udist = (a, b) => Math.sqrt(dist2(a.x, a.z, b.x, b.z));

export function norm(x, z) {
  const l = Math.sqrt(x * x + z * z);
  return l > 1e-6 ? { x: x / l, z: z / l } : { x: 0, z: 0 };
}

// Distance from point P to segment AB (2D, xz plane).
export function distPointSeg(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const l2 = abx * abx + abz * abz;
  let t = l2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / l2 : 0;
  t = clamp(t, 0, 1);
  return dist(px, pz, ax + abx * t, az + abz * t);
}

export function angleOf(x, z) {
  return Math.atan2(x, z);
}

// Angle difference in [-PI, PI]
export function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function levelValue(arr, lvl) {
  if (!arr || !arr.length) return 0;
  return arr[clamp(lvl - 1, 0, arr.length - 1)];
}
