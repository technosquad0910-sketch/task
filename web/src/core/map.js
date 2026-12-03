// Map layout: lanes, towers, jungle camps, obstacles and navigation grid.
// Deterministic (seeded) so every platform builds the identical battlefield.
import { mulberry32, dist, distPointSeg } from './util.js';

export const MAP = {
  bound: 112,
  cell: 2,
  riverWidth: 7,
  seed: 1337,
};

const R = (p) => [-p[0], -p[1]]; // point reflection: blue side -> red side

// Blue lanes (from blue base to red base). Red uses the reversed path.
export const LANES = {
  top: [[-86, 86], [-97, 68], [-98, -86], [-88, -98], [68, -97], [86, -86]],
  mid: [[-84, 84], [84, -84]],
  bot: [[-86, 86], [-68, 97], [86, 98], [98, 88], [97, -68], [86, -86]],
};

export const BASES = [
  { team: 0, nexus: [-88, 88], fountain: [-101, 101], spawn: [-100, 100] },
  { team: 1, nexus: [88, -88], fountain: [101, -101], spawn: [100, -100] },
];

// Tower positions per lane, ordered outer -> inner -> base (blue).
const BLUE_TOWERS = {
  top: [[-98, -28], [-98, 28], [-96, 66]],
  mid: [[-26, 26], [-50, 50], [-70, 70]],
  bot: [[28, 98], [-28, 98], [-66, 96]],
};

export function towerLayout() {
  const out = [];
  for (const lane of ['top', 'mid', 'bot']) {
    BLUE_TOWERS[lane].forEach((p, i) => out.push({ team: 0, lane, tier: i, x: p[0], z: p[1] }));
    // red's lane `lane` is the reflection of blue's opposite lane
    const src = lane === 'top' ? 'bot' : lane === 'bot' ? 'top' : 'mid';
    BLUE_TOWERS[src].forEach((p, i) => {
      const q = R(p);
      out.push({ team: 1, lane, tier: i, x: q[0], z: q[1] });
    });
  }
  return out;
}

export function lanePath(team, lane) {
  if (team === 0) return LANES[lane].map((p) => ({ x: p[0], z: p[1] }));
  // red walks the reflection of blue's opposite lane? No: red's top lane is the
  // same physical lane as blue's top lane, walked in reverse.
  return LANES[lane].slice().reverse().map((p) => ({ x: p[0], z: p[1] }));
}

// Jungle camps. Blue-side camps; red's are reflected.
const BLUE_CAMPS = [
  { type: 'ember', x: -62, z: 8 },
  { type: 'wolf', x: -56, z: -30 },
  { type: 'frost', x: -8, z: 62 },
  { type: 'beetle', x: 30, z: 56 },
];

export function campLayout() {
  const out = [];
  BLUE_CAMPS.forEach((c) => {
    out.push({ ...c, side: 0 });
    const q = R([c.x, c.z]);
    out.push({ type: c.type, x: q[0], z: q[1], side: 1 });
  });
  out.push({ type: 'golem', x: -44, z: -44, side: 2 });
  out.push({ type: 'wyrm', x: 44, z: 44, side: 2 });
  return out;
}

function allLaneSegments() {
  const segs = [];
  for (const k of Object.keys(LANES)) {
    const p = LANES[k];
    for (let i = 0; i < p.length - 1; i++) segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]);
  }
  return segs;
}

// Distance to the river centre line (x = z diagonal).
export function riverDist(x, z) {
  return Math.abs(x - z) / Math.SQRT2;
}

export function laneDist(x, z) {
  let m = 1e9;
  for (const s of allLaneSegments()) m = Math.min(m, distPointSeg(x, z, s[0], s[1], s[2], s[3]));
  return m;
}

// Procedurally place trees and rocks in the jungle, keeping lanes, river,
// camps and bases clear. Returns [{x,z,r,type,s(rot/scale seed)}].
export function buildObstacles() {
  const rnd = mulberry32(MAP.seed);
  const camps = campLayout();
  const towers = towerLayout();
  const obs = [];
  const B = MAP.bound;
  const ok = (x, z, r) => {
    if (laneDist(x, z) < 7 + r) return false;
    if (riverDist(x, z) < 6 + r && Math.abs(x) < 95) return false;
    for (const c of camps) if (dist(x, z, c.x, c.z) < (c.type === 'wyrm' || c.type === 'golem' ? 11 : 8) + r) return false;
    for (const t of towers) if (dist(x, z, t.x, t.z) < 6 + r) return false;
    for (const b of BASES) if (dist(x, z, b.nexus[0], b.nexus[1]) < 26 + r) return false;
    for (const o of obs) if (dist(x, z, o.x, o.z) < o.r + r + 0.6) return false;
    return true;
  };
  // Jungle clusters
  let tries = 0;
  while (obs.length < 520 && tries < 30000) {
    tries++;
    const x = (rnd() * 2 - 1) * (B - 4);
    const z = (rnd() * 2 - 1) * (B - 4);
    const isRock = rnd() < 0.28;
    const r = isRock ? 1.4 + rnd() * 1.6 : 1.1 + rnd() * 0.9;
    // keep some open corridors: skip points near corridor lines through jungle
    if (corridorDist(x, z) < 3.2 + r) continue;
    if (!ok(x, z, r)) continue;
    obs.push({ x, z, r, type: isRock ? 'rock' : 'tree', s: rnd() });
    // symmetric counterpart for fairness
    const q = R([x, z]);
    if (ok(q[0], q[1], r)) obs.push({ x: q[0], z: q[1], r, type: isRock ? 'rock' : 'tree', s: rnd() });
  }
  // Border forest outside the lanes (decorative + blocking)
  for (let i = -B; i <= B; i += 3.2) {
    for (const [x, z] of [[i, -B - 1], [i, B + 1], [-B - 1, i], [B + 1, i]]) {
      obs.push({ x, z, r: 2, type: 'tree', s: rnd(), border: true });
    }
  }
  return obs;
}

// Corridors through the jungle so it stays navigable (blue side + reflection).
const CORRIDORS = [
  [[-80, 60], [-62, 8]], [[-62, 8], [-56, -30]], [[-56, -30], [-44, -44]], [[-62, 8], [-30, 30]],
  [[-60, 80], [-8, 62]], [[-8, 62], [30, 56]], [[30, 56], [44, 44]], [[-8, 62], [-30, 30]],
  [[-56, -30], [-98, -40]], [[30, 56], [40, 98]], [[-30, 30], [-44, -44]], [[-30, 30], [44, 44]],
];
function corridorDist(x, z) {
  let m = 1e9;
  for (const [a, b] of CORRIDORS) {
    m = Math.min(m, distPointSeg(x, z, a[0], a[1], b[0], b[1]));
    m = Math.min(m, distPointSeg(x, z, -a[0], -a[1], -b[0], -b[1]));
  }
  return m;
}

// ---------------- Navigation grid + A* -----------------
export class NavGrid {
  constructor(obstacles, statics) {
    this.cell = MAP.cell;
    this.half = MAP.bound + 2;
    this.n = Math.ceil((this.half * 2) / this.cell);
    this.blocked = new Uint8Array(this.n * this.n);
    const pad = 0.7;
    const mark = (o) => {
      const rr = o.r + pad;
      const i0 = this.toCell(o.x - rr), i1 = this.toCell(o.x + rr);
      const j0 = this.toCell(o.z - rr), j1 = this.toCell(o.z + rr);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue;
          const cx = this.toWorld(i), cz = this.toWorld(j);
          if (dist(cx, cz, o.x, o.z) < rr) this.blocked[j * this.n + i] = 1;
        }
    };
    obstacles.forEach(mark);
    statics.forEach(mark);
    // out of bounds
    for (let i = 0; i < this.n; i++)
      for (let j = 0; j < this.n; j++) {
        const x = this.toWorld(i), z = this.toWorld(j);
        if (Math.abs(x) > MAP.bound || Math.abs(z) > MAP.bound) this.blocked[j * this.n + i] = 1;
      }
  }
  toCell(v) { return Math.floor((v + this.half) / this.cell); }
  toWorld(i) { return -this.half + (i + 0.5) * this.cell; }
  isBlocked(x, z) {
    const i = this.toCell(x), j = this.toCell(z);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return true;
    return this.blocked[j * this.n + i] === 1;
  }
  nearestOpen(i, j) {
    if (!this.blocked[j * this.n + i]) return [i, j];
    for (let r = 1; r < 8; r++)
      for (let di = -r; di <= r; di++)
        for (let dj = -r; dj <= r; dj++) {
          const a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < this.n && b < this.n && !this.blocked[b * this.n + a]) return [a, b];
        }
    return [i, j];
  }
  lineClear(ax, az, bx, bz) {
    const d = dist(ax, az, bx, bz);
    const steps = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (this.isBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }
  // A* with octile heuristic; returns smoothed list of waypoints [{x,z}]
  findPath(ax, az, bx, bz) {
    if (this.lineClear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
    const n = this.n;
    let [si, sj] = this.nearestOpen(this.toCell(ax), this.toCell(az));
    let [ti, tj] = this.nearestOpen(this.toCell(bx), this.toCell(bz));
    const start = sj * n + si, goal = tj * n + ti;
    if (!this._g) {
      this._g = new Float32Array(n * n);
      this._f = new Float32Array(n * n);
      this._from = new Int32Array(n * n);
      this._stamp = new Uint32Array(n * n);
      this._closed = new Uint32Array(n * n);
      this._gen = 0;
    }
    const gen = ++this._gen;
    const g = this._g, from = this._from, stamp = this._stamp, closed = this._closed;
    const h = (k) => {
      const dx = Math.abs((k % n) - ti), dz = Math.abs(((k / n) | 0) - tj);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    const heap = new MinHeap();
    stamp[start] = gen; g[start] = 0; from[start] = -1;
    heap.push(start, h(start));
    let found = false, iter = 0;
    while (heap.size && iter++ < 16000) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      const ci = cur % n, cj = (cur / n) | 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue;
          const ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
          const k = nj * n + ni;
          if (this.blocked[k] || closed[k] === gen) continue;
          if (di && dj && (this.blocked[cj * n + ni] || this.blocked[nj * n + ci])) continue;
          const ng = g[cur] + (di && dj ? Math.SQRT2 : 1);
          if (stamp[k] !== gen || ng < g[k]) {
            stamp[k] = gen; g[k] = ng; from[k] = cur;
            heap.push(k, ng + h(k));
          }
        }
    }
    if (!found) return [{ x: bx, z: bz }];
    const cells = [];
    for (let k = goal; k !== -1; k = from[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => ({ x: this.toWorld(k % n), z: this.toWorld((k / n) | 0) }));
    pts[pts.length - 1] = { x: bx, z: bz };
    // string-pull smoothing
    const out = [];
    let cx = ax, cz = az, i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !this.lineClear(cx, cz, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      cx = pts[j].x; cz = pts[j].z;
      i = j + 1;
    }
    return out;
  }
}

class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    const k = this.k, p = this.p;
    k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= p[i]) break;
      [k[par], k[i]] = [k[i], k[par]]; [p[par], p[i]] = [p[i], p[par]];
      i = par;
    }
  }
  pop() {
    const k = this.k, p = this.p;
    const top = k[0];
    const lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk; p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [p[m], p[i]] = [p[i], p[m]];
        i = m;
      }
    }
    return top;
  }
}
