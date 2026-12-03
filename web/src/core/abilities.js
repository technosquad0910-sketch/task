// Hero ability + passive implementations built from a small set of gameplay
// primitives (damage, heal, shield, dash, skillshot, area, buff, crowd control).
// Numbers come from data/heroes.json; behaviour lives here.
import { Projectile } from './entities.js';
import { dist, norm, levelValue, angleOf, angDiff, clamp } from './util.js';

// ---------------------------------------------------------------- helpers
export function skillDamage(h, idx) {
  const a = h.abilityDef(idx);
  const lv = Math.max(1, h.skillLv[idx]);
  let d = levelValue(a.dmg, lv);
  const r = a.ratio || {};
  if (r.atk) d += h.stats.atk * r.atk;
  if (r.mp) d += h.stats.mp * r.mp;
  if (r.hp) d += h.stats.hp * r.hp;
  return d;
}

function enemiesInCircle(game, h, x, z, r) {
  return game.enemiesOf(h, x, z, r).filter((u) => u.kind !== 'tower' && u.kind !== 'nexus' && !(u.kind === 'hero' && u.respawnTimer > 0) && !u.untargetable);
}

function hitSkill(game, h, t, dmg, dtype) {
  game.damage(h, t, dmg, dtype, { skill: true });
  if (h.heroId === 'nyx' && t.alive) t.addBuff({ id: 'nyx_shred', dur: 3, stats: { mdef: -12 } });
}

export function stun(t, dur, extra = {}) { return t.addBuff({ id: 'stun', stun: true, dur, ...extra }); }
export function slow(t, amt, dur) { return t.addBuff({ id: 'slow', slow: amt, dur }); }
export function root(t, dur) { return t.addBuff({ id: 'root', root: true, dur }); }
export function knockup(t, dur) { return t.addBuff({ id: 'knockup', stun: true, airborne: true, dur }); }

// Resolve where the player/AI is aiming.
export function resolveAim(game, h, a, aim) {
  const range = a.range;
  let px = aim.x, pz = aim.z;
  if (aim.unit && aim.unit.alive) { px = aim.unit.x; pz = aim.unit.z; }
  if (px === undefined && aim.dx !== undefined) { px = h.x + aim.dx * range; pz = h.z + aim.dz * range; }
  if (px === undefined) {
    const t = autoTarget(game, h, range + 2);
    if (t) { px = t.x; pz = t.z; aim.unit = aim.unit || t; }
    else { px = h.x + Math.sin(h.face) * range; pz = h.z + Math.cos(h.face) * range; }
  }
  let dx = px - h.x, dz = pz - h.z;
  let d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.01) { dx = Math.sin(h.face); dz = Math.cos(h.face); d = 1; }
  const n = { x: dx / d, z: dz / d };
  const cd = Math.min(d, range);
  return { dir: n, x: h.x + n.x * cd, z: h.z + n.z * cd, dist: cd };
}

export function autoTarget(game, h, range) {
  let best = null, bs = 1e9;
  for (const u of game.units) {
    if (!game.canTarget(h, u) || u.kind === 'tower' || u.kind === 'nexus') continue;
    const d = dist(h.x, h.z, u.x, u.z);
    if (d > range + u.radius) continue;
    const s = d + (u.kind === 'hero' ? -6 : 0) + (u.hpPct * 2);
    if (s < bs) { bs = s; best = u; }
  }
  return best;
}

function skillshot(game, h, dir, o) {
  const p = new Projectile({ x: h.x + dir.x * 0.6, z: h.z + dir.z * 0.6, y: 1.2, dx: dir.x, dz: dir.z, team: h.team, src: h, ...o });
  game.projectiles.push(p);
  return p;
}

function dashTo(game, h, dir, distance, speed, o = {}) {
  h.dash = { dx: dir.x, dz: dir.z, remaining: distance, speed, hit: new Set(), ...o };
  h.path = null; h.goal = null;
  if (o.trail !== false) game.vfx('trail', { unit: h, color: o.color || h.def.colors.accent, dur: distance / speed + 0.2 });
}

// Collide during a dash with enemies within radius
function dashCollider(game, h, radius, fn) {
  return (u) => {
    for (const e of enemiesInCircle(game, h, u.x, u.z, radius)) {
      if (u.dash && u.dash.hit.has(e.id)) continue;
      if (u.dash) u.dash.hit.add(e.id);
      fn(e);
    }
  };
}

// ---------------------------------------------------------------- abilities
const IMPL = {
  // ---------------- Kaelen
  kaelen_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    dashTo(game, h, A.dir, a.range, 30, {
      onStep: dashCollider(game, h, 1.6, (e) => { hitSkill(game, h, e, dmg, 'phys'); slow(e, 0.35, 1.5); game.vfx('hit', { x: e.x, z: e.z, color: '#ffd36a' }); }),
    });
  },
  kaelen_2(game, h, a) {
    const dmg = skillDamage(h, 1);
    for (const e of enemiesInCircle(game, h, h.x, h.z, a.range)) hitSkill(game, h, e, dmg, 'phys');
    h.addShield(levelValue(a.shield, h.skillLv[1]) + h.stats.atk * 0.5, 3);
    game.vfx('slash', { x: h.x, z: h.z, radius: a.range, color: '#ffcf5a', arc: Math.PI * 2, face: h.face });
    game.vfx('shield', { unit: h, color: '#ffe9a0', dur: 3 });
  },
  kaelen_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    game.vfx('telegraph', { x: A.x, z: A.z, radius: a.radius, color: '#ffb02e', dur: 0.45 });
    dashTo(game, h, A.dir, A.dist, A.dist / 0.45, { ignoreWalls: true, trail: true, color: '#ffb02e',
      onStep: (u) => { const p = 1 - u.dash.remaining / A.dist; u.y = Math.sin(p * Math.PI) * 4; },
      onEnd: (u) => {
        u.y = 0;
        if (game.nav.isBlocked(u.x, u.z)) { const p = game.nav.nearestOpen(game.nav.toCell(u.x), game.nav.toCell(u.z)); u.x = game.nav.toWorld(p[0]); u.z = game.nav.toWorld(p[1]); }
        for (const e of enemiesInCircle(game, h, u.x, u.z, a.radius)) { hitSkill(game, h, e, dmg, 'phys'); stun(e, 1); }
        game.vfx('explosion', { x: u.x, z: u.z, radius: a.radius, color: '#ffb02e' });
        game.emit('shake', { power: 0.6 });
      } });
  },

  // ---------------- Lyra
  lyra_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    const boom = (x, z) => {
      for (const e of enemiesInCircle(game, h, x, z, 2.2)) hitSkill(game, h, e, dmg, 'magic');
      game.vfx('explosion', { x, z, radius: 2.2, color: '#8fb3ff' });
    };
    skillshot(game, h, A.dir, { speed: a.speed, range: a.range, width: a.width, visual: 'star', color: '#a8c6ff', size: 0.7,
      onHit: (u) => boom(u.x, u.z), onExpire: (p) => boom(p.x, p.z) });
  },
  lyra_2(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 1);
    game.vfx('telegraph', { x: A.x, z: A.z, radius: a.radius, color: '#9fe8ff', dur: 0.5 });
    game.schedule(0.5, () => {
      for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) { hitSkill(game, h, e, dmg, 'magic'); slow(e, 0.45, 2); }
      game.vfx('frost', { x: A.x, z: A.z, radius: a.radius, color: '#bff4ff' });
    });
  },
  lyra_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    game.vfx('telegraph', { x: A.x, z: A.z, radius: a.radius, color: '#ff8a3a', dur: 1.6 });
    for (let i = 0; i < 3; i++) {
      game.vfx('meteor', { x: A.x + (Math.random() - 0.5) * 2, z: A.z + (Math.random() - 0.5) * 2, radius: a.radius, color: '#ff7a2a', delay: 0.15 + i * 0.5, fall: 0.35 });
      game.schedule(0.5 + i * 0.5, () => {
        for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) hitSkill(game, h, e, dmg, 'magic');
        game.emit('shake', { power: 0.35 });
      });
    }
  },

  // ---------------- Thorne
  thorne_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    dashTo(game, h, A.dir, a.range, 24, {
      onStep: (u) => {
        const hit = enemiesInCircle(game, h, u.x, u.z, 1.7).filter((e) => e.kind === 'hero' || e.kind === 'monster' || e.kind === 'minion');
        if (hit.length) {
          const e = hit.sort((p, q) => (q.kind === 'hero') - (p.kind === 'hero'))[0];
          hitSkill(game, h, e, dmg, 'phys'); stun(e, 1);
          game.vfx('explosion', { x: e.x, z: e.z, radius: 1.8, color: '#9ad8ff' });
          game.endDash(u);
        }
      } });
  },
  thorne_2(game, h, a) {
    h.addBuff({ id: 'bulwark', dur: 3, stats: { dr: 0.4 } });
    for (const e of enemiesInCircle(game, h, h.x, h.z, a.range)) if (e.kind !== 'tower') e.addBuff({ id: 'taunt', taunt: true, src: h, dur: 1.2 });
    game.vfx('ring', { x: h.x, z: h.z, radius: a.range, color: '#5fd0ff', dur: 0.5 });
    game.vfx('shield', { unit: h, color: '#5fd0ff', dur: 3 });
  },
  thorne_u(game, h, a) {
    const dmg = skillDamage(h, 2);
    game.vfx('telegraph', { x: h.x, z: h.z, radius: a.radius, color: '#c7a46a', dur: 0.4 });
    h.castLock = 0.45;
    game.schedule(0.4, () => {
      if (!h.alive) return;
      for (const e of enemiesInCircle(game, h, h.x, h.z, a.radius)) { hitSkill(game, h, e, dmg, 'magic'); knockup(e, 1.25); }
      game.vfx('quake', { x: h.x, z: h.z, radius: a.radius, color: '#c7a46a' });
      game.emit('shake', { power: 0.8 });
    });
  },

  // ---------------- Vex
  vex_1(game, h, a, aim) {
    let t = aim.unit && game.canTarget(h, aim.unit) ? aim.unit : autoTarget(game, h, a.range + 1);
    if (!t || dist(h.x, h.z, t.x, t.z) > a.range + t.radius + 1) return false;
    const dmg = skillDamage(h, 0);
    game.vfx('blink', { x: h.x, z: h.z, color: '#c04dff' });
    const n = norm(h.x - t.x, h.z - t.z);
    h.x = t.x + n.x * (t.radius + 0.9); h.z = t.z + n.z * (t.radius + 0.9);
    h.px = h.x; h.pz = h.z;
    h.face = angleOf(t.x - h.x, t.z - h.z);
    h.target = t;
    hitSkill(game, h, t, dmg * vexIsolation(game, h, t), 'phys');
    game.vfx('slash', { x: t.x, z: t.z, radius: 2, color: '#d27bff', arc: 2, face: h.face });
    if (!t.alive && t.kind === 'hero') game.schedule(0.01, () => { h.cds[0] = 0.5; });
  },
  vex_2(game, h) {
    h.addBuff({ id: 'smoke', stealth: true, dur: 2.5, stats: { msBonus: 0.4 } });
    game.vfx('smoke', { x: h.x, z: h.z, radius: 3, color: '#6a4a8a' });
    for (const u of game.units) if (u.target === h) u.target = null;
  },
  vex_u(game, h, a, aim) {
    let t = aim.unit && game.canTarget(h, aim.unit) ? aim.unit : autoTarget(game, h, a.range + 1);
    if (!t || dist(h.x, h.z, t.x, t.z) > a.range + t.radius + 1.5) return false;
    const dmg = skillDamage(h, 2);
    game.vfx('mark', { unit: t, color: '#c04dff', dur: 1.2 });
    h.target = t;
    game.schedule(1.2, () => {
      if (!t.alive) return;
      const missing = t.stats.hp - t.hp;
      hitSkill(game, h, t, (dmg + missing * 0.3) * vexIsolation(game, h, t), 'phys');
      game.vfx('explosion', { x: t.x, z: t.z, radius: 2.5, color: '#c04dff' });
    });
  },

  // ---------------- Seren
  seren_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    const base = angleOf(A.dir.x, A.dir.z);
    for (let i = -2; i <= 2; i++) {
      const ang = base + i * 0.13;
      skillshot(game, h, { x: Math.sin(ang), z: Math.cos(ang) }, { speed: a.speed, range: a.range, width: a.width, visual: 'arrow', color: '#c8ffd8',
        onHit: (u) => hitSkill(game, h, u, dmg, 'phys') });
    }
  },
  seren_2(game, h) {
    h.addBuff({ id: 'hawk', dur: 4, stats: { asBonus: 0.6, range: 1.5 } });
    game.vfx('aura', { unit: h, color: '#b8ffcf', dur: 4 });
  },
  seren_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    skillshot(game, h, A.dir, { speed: a.speed, range: a.range, width: a.width, visual: 'bigArrow', color: '#9effc2', heroesOnly: true, size: 1.6,
      onHit: (u, p) => { hitSkill(game, h, u, dmg, 'phys'); stun(u, clamp(1 + p.traveled / 25, 1, 2.5)); game.vfx('explosion', { x: u.x, z: u.z, radius: 2.5, color: '#9effc2' }); game.emit('shake', { power: 0.4 }); } });
  },

  // ---------------- Mira
  mira_1(game, h, a, aim) {
    // smart aim: heal allies if any are hurt near aim
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    const heal = levelValue(a.heal, h.skillLv[0]) + h.stats.mp * 0.6;
    game.vfx('bloom', { x: A.x, z: A.z, radius: a.radius, color: '#ff9fd0' });
    for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) hitSkill(game, h, e, dmg, 'magic');
    for (const al of game.alliesOf(h, A.x, A.z, a.radius, true)) game.heal(h, al, heal);
  },
  mira_2(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 1);
    skillshot(game, h, A.dir, { speed: a.speed, range: a.range, width: a.width, visual: 'vine', color: '#7bd36a',
      onHit: (u) => { hitSkill(game, h, u, dmg, 'magic'); root(u, 1.5); game.vfx('roots', { unit: u, color: '#5fbf4a', dur: 1.5 }); } });
  },
  mira_u(game, h, a) {
    const heal = levelValue(a.heal, h.skillLv[2]) + h.stats.mp * 1.0;
    const sh = levelValue(a.shield, h.skillLv[2]) + h.stats.mp * 0.5;
    for (const al of game.alliesOf(h, h.x, h.z, a.range, true)) {
      game.heal(h, al, heal); al.addShield(sh, 3); al.cleanse();
      game.vfx('shield', { unit: al, color: '#fff0a8', dur: 3 });
    }
    game.vfx('sanctuary', { x: h.x, z: h.z, radius: a.range, color: '#fff0a8' });
  },

  // ---------------- Grak
  grak_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    const face = angleOf(A.dir.x, A.dir.z);
    h.face = face;
    let heroes = 0;
    for (const e of enemiesInCircle(game, h, h.x, h.z, a.range)) {
      const ang = angleOf(e.x - h.x, e.z - h.z);
      if (Math.abs(angDiff(ang, face)) > 1.1) continue;
      hitSkill(game, h, e, dmg, 'phys');
      if (e.kind === 'hero') heroes++;
    }
    if (heroes) game.heal(h, h, heroes * (60 + h.stats.hp * 0.03));
    game.vfx('slash', { x: h.x, z: h.z, radius: a.range, color: '#ff4a3a', arc: 2.2, face });
  },
  grak_2(game, h, a) {
    h.addBuff({ id: 'warcry', dur: 4, stats: { asBonus: 0.35, msBonus: 0.25 } });
    for (const e of enemiesInCircle(game, h, h.x, h.z, a.range)) slow(e, 0.3, 2);
    game.vfx('ring', { x: h.x, z: h.z, radius: a.range, color: '#ff6a3a', dur: 0.6 });
    game.vfx('aura', { unit: h, color: '#ff6a3a', dur: 4 });
  },
  grak_u(game, h) {
    h.cleanse();
    h.addBuff({ id: 'rampage', dur: 6, ccImmune: true, enlarge: 1.3, stats: { atkMult: 0.4, lifesteal: 0.25 } });
    game.vfx('aura', { unit: h, color: '#ff2a1a', dur: 6 });
    game.vfx('ring', { x: h.x, z: h.z, radius: 5, color: '#ff2a1a', dur: 0.6 });
  },

  // ---------------- Nyx
  nyx_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    skillshot(game, h, A.dir, { speed: a.speed, range: a.range, width: a.width, pierce: true, visual: 'void', color: '#b06bff', size: 1.1,
      onHit: (u) => hitSkill(game, h, u, dmg, 'magic') });
  },
  nyx_2(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 1);
    game.vfx('telegraph', { x: A.x, z: A.z, radius: a.radius, color: '#7b4dff', dur: 0.6 });
    game.vfx('vortex', { x: A.x, z: A.z, radius: a.radius, color: '#9b6bff', dur: 0.9 });
    game.schedule(0.6, () => {
      for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) {
        hitSkill(game, h, e, dmg, 'magic');
        if (!e.ccImmune && e.kind !== 'monster') {
          const n = norm(A.x - e.x, A.z - e.z); const d = dist(e.x, e.z, A.x, A.z) * 0.8;
          const nx = e.x + n.x * d, nz = e.z + n.z * d;
          if (!game.nav.isBlocked(nx, nz)) { e.x = nx; e.z = nz; }
          stun(e, 0.4);
        }
      }
    });
  },
  nyx_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    game.vfx('zone', { x: A.x, z: A.z, radius: a.radius, color: '#5a1d9a', dur: 3 });
    for (let i = 0; i < 6; i++) game.schedule(0.5 * i + 0.1, () => {
      for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) { hitSkill(game, h, e, dmg, 'magic'); slow(e, 0.5, 0.6); }
    });
  },

  // ---------------- Bram
  bram_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    skillshot(game, h, A.dir, { speed: a.speed, range: a.range, width: a.width, visual: 'hammer', color: '#7fd8ff', size: 1,
      onHit: (u) => { hitSkill(game, h, u, dmg, 'magic'); stun(u, 0.8); game.vfx('lightning', { x: u.x, z: u.z, tx: u.x, tz: u.z, color: '#7fd8ff' }); } });
  },
  bram_2(game, h, a) {
    const dmg = skillDamage(h, 1);
    for (const e of enemiesInCircle(game, h, h.x, h.z, a.range)) { hitSkill(game, h, e, dmg, 'magic'); slow(e, 0.5, 1.5); }
    game.vfx('quake', { x: h.x, z: h.z, radius: a.range, color: '#b5652e' });
    game.emit('shake', { power: 0.3 });
  },
  bram_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    dashTo(game, h, A.dir, a.range, 26, { color: '#7fd8ff',
      onStep: dashCollider(game, h, 2.2, (e) => { hitSkill(game, h, e, dmg, 'magic'); knockup(e, 1); game.vfx('lightning', { x: e.x, z: e.z, tx: e.x, tz: e.z, color: '#7fd8ff' }); }) });
  },

  // ---------------- Ryn
  ryn_1(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 0);
    const base = angleOf(A.dir.x, A.dir.z);
    for (let i = -1; i <= 1; i++) {
      const ang = base + i * 0.22;
      skillshot(game, h, { x: Math.sin(ang), z: Math.cos(ang) }, { speed: a.speed, range: a.range, width: a.width, pierce: true, visual: 'pellet', color: '#ffb13a',
        onHit: (u) => hitSkill(game, h, u, dmg / (u.kind === 'hero' ? 1 : 1.5), 'phys') });
    }
    game.vfx('muzzle', { unit: h, color: '#ffb13a' });
  },
  ryn_2(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    dashTo(game, h, A.dir, a.range, 22, { color: '#ffb13a' });
    h.addBuff({ id: 'ryn_roll', dur: 3, rynEmpower: true });
  },
  ryn_u(game, h, a, aim) {
    const A = resolveAim(game, h, a, aim);
    const dmg = skillDamage(h, 2);
    game.vfx('telegraph', { x: A.x, z: A.z, radius: a.radius, color: '#ff6a1a', dur: 2.2 });
    for (let i = 0; i < 8; i++) {
      const rx = A.x + (Math.random() - 0.5) * a.radius * 1.2, rz = A.z + (Math.random() - 0.5) * a.radius * 1.2;
      game.vfx('meteor', { x: rx, z: rz, radius: 2.2, color: '#ff8a2a', delay: i * 0.25, fall: 0.3, small: true });
      game.schedule(i * 0.25 + 0.3, () => {
        for (const e of enemiesInCircle(game, h, A.x, A.z, a.radius)) hitSkill(game, h, e, dmg, 'phys');
      });
    }
  },
};

function vexIsolation(game, h, t) {
  const near = game.units.some((u) => u !== t && u.alive && u.team === t.team && (u.kind === 'hero' || u.kind === 'minion' || u.kind === 'tower') && dist(u.x, u.z, t.x, t.z) < 5);
  return near ? 1 : 1.2;
}

export function castAbility(game, h, idx, aim) {
  const a = h.abilityDef(idx);
  const fn = IMPL[a.id];
  if (!fn) return false;
  const r = fn(game, h, a, aim);
  if (r === false) return false;
  // face the aim direction
  if (aim && (aim.x !== undefined || aim.unit)) {
    const tx = aim.unit ? aim.unit.x : aim.x, tz = aim.unit ? aim.unit.z : aim.z;
    if (!h.dash) h.face = angleOf(tx - h.x, tz - h.z);
  }
  return true;
}

// ---------------------------------------------------------------- passives
export function onBasicAttackHit(game, h, t, dmg) {
  const P = h.passive;
  let dtype = h.dtype === 'magic' ? 'magic' : 'phys';
  let after = null;
  // jungle ember buff: bonus true damage burn
  if (h.buffs.some((b) => b.jungle === 'ember')) {
    const burn = 20 + h.level * 6;
    after = () => t.alive && t.addBuff({ id: 'burn', dur: 2, tickEvery: 0.5, tick: (u) => game.damage(h, u, burn / 4, 'true') });
  }
  switch (h.heroId) {
    case 'kaelen':
      P.counter++;
      if (P.counter % 3 === 0) {
        dmg *= 1.6;
        const prev = after;
        after = () => { prev && prev(); game.heal(h, h, dmg * 0.4); game.vfx('slash', { x: t.x, z: t.z, radius: 2.2, color: '#ffd36a', arc: 2, face: h.face }); };
      }
      break;
    case 'lyra':
      if (P.ready) { P.ready = false; const extra = 80 + h.stats.mp * 0.4; const prev = after; after = () => { prev && prev(); game.damage(h, t, extra, 'magic', { skill: true }); game.vfx('explosion', { x: t.x, z: t.z, radius: 1.2, color: '#a8f0ff' }); }; }
      dmg += h.stats.mp * 0.25;
      break;
    case 'vex':
      dmg *= vexIsolation(game, h, t);
      break;
    case 'seren':
      P.stacks = Math.min(5, P.stacks + 1);
      h.addBuff({ id: 'seren_ms', dur: 2, stats: { msBonus: 0.04 * P.stacks } });
      break;
    case 'grak': {
      const ls = 0.25 * (1 - h.hp / h.stats.hp);
      const prev = after; after = () => { prev && prev(); game.heal(h, h, dmg * ls, true); };
      break;
    }
    case 'ryn': {
      P.counter++;
      const roll = h.buffs.find((b) => b.rynEmpower);
      if (roll) { dmg *= 1.5; h.removeBuff('ryn_roll'); }
      if (P.counter % 4 === 0) {
        const prev = after;
        after = () => {
          prev && prev();
          for (const e of game.enemiesOf(h, t.x, t.z, 2.5)) if (e !== t && e.kind !== 'tower' && e.kind !== 'nexus') game.damage(h, e, dmg * 0.7, 'phys');
          game.vfx('explosion', { x: t.x, z: t.z, radius: 2.5, color: '#ff8a2a' });
        };
      }
      break;
    }
    case 'mira': case 'nyx':
      dmg += h.stats.mp * 0.25;
      break;
  }
  return { dmg, dtype, after };
}

export function passiveTick(game, h, dt) {
  if (h.heroId === 'mira') {
    h.passive.acc = (h.passive.acc || 0) + dt;
    if (h.passive.acc >= 1) {
      h.passive.acc = 0;
      for (const al of game.alliesOf(h, h.x, h.z, 8, true)) game.heal(h, al, al.stats.hp * 0.006, true);
    }
  } else if (h.heroId === 'bram') {
    if (game.time - h.lastDamagedAt > 5 && h.hp < h.stats.hp) game.heal(h, h, h.stats.hp * 0.02 * dt, true);
  } else if (h.heroId === 'seren') {
    if (!h.buffs.some((b) => b.id === 'seren_ms')) h.passive.stacks = 0;
  }
}

// AI usage hints per ability: how the bot should use it.
export const AI_HINTS = {
  kaelen_1: { use: 'engage', minRange: 2 }, kaelen_2: { use: 'pbaoe' }, kaelen_u: { use: 'engage_aoe' },
  lyra_1: { use: 'poke', farm: true }, lyra_2: { use: 'aoe', farm: true }, lyra_u: { use: 'aoe' },
  thorne_1: { use: 'engage', minRange: 1.5 }, thorne_2: { use: 'pbaoe' }, thorne_u: { use: 'pbaoe_cc' },
  vex_1: { use: 'target' }, vex_2: { use: 'escape' }, vex_u: { use: 'execute' },
  seren_1: { use: 'poke', farm: true }, seren_2: { use: 'selfbuff' }, seren_u: { use: 'poke_long' },
  mira_1: { use: 'heal_aoe' }, mira_2: { use: 'poke' }, mira_u: { use: 'team_heal' },
  grak_1: { use: 'cone', farm: true }, grak_2: { use: 'selfbuff' }, grak_u: { use: 'selfbuff_ult' },
  nyx_1: { use: 'poke', farm: true }, nyx_2: { use: 'aoe' }, nyx_u: { use: 'aoe' },
  bram_1: { use: 'poke' }, bram_2: { use: 'pbaoe', farm: true }, bram_u: { use: 'engage' },
  ryn_1: { use: 'cone', farm: true }, ryn_2: { use: 'escape_dash' }, ryn_u: { use: 'aoe' },
};
