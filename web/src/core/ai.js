// AI: hero bots (teammates + enemies), minions, towers and jungle monsters.
import { dist, dist2, norm } from './util.js';
import { BASES, lanePath, MAP } from './map.js';
import { AI_HINTS, autoTarget } from './abilities.js';

const DIFF = {
  easy: { react: 0.55, aim: 1.6, skillChance: 0.45, aggression: 0.8, dodge: 0 },
  normal: { react: 0.35, aim: 0.8, skillChance: 0.75, aggression: 1.0, dodge: 0.3 },
  hard: { react: 0.2, aim: 0.25, skillChance: 0.95, aggression: 1.15, dodge: 0.6 },
};

// --------------------------------------------------------------- minions
export function minionThink(game, u) {
  if (u.stunned) return;
  // re-evaluate target periodically
  u.thinkT = (u.thinkT || 0) - game.constructor.STEP;
  if (u.thinkT > 0 && u.target && game.canTarget(u, u.target) && dist(u.x, u.z, u.target.x, u.target.z) < 10) return;
  u.thinkT = 0.4;
  let best = null, bs = 1e9;
  for (const o of game.units) {
    if (!o.alive || o.team === u.team || o.team === 2) continue;
    if (!game.canTarget(u, o)) continue;
    const d = dist(u.x, u.z, o.x, o.z);
    if (d > 9) continue;
    let s = d;
    if (o.kind === 'hero') s += 4; // prefer minions
    if (o.kind === 'tower' || o.kind === 'nexus') s += 2;
    // protect allied heroes being attacked by enemy heroes
    if (o.kind === 'hero' && o.target && o.target.kind === 'hero' && o.target.team === u.team) s -= 6;
    if (s < bs) { bs = s; best = o; }
  }
  u.target = best;
  if (!best) {
    // advance along lane
    const p = u.lanePath;
    while (u.wp < p.length - 1 && dist(u.x, u.z, p[u.wp].x, p[u.wp].z) < 3) u.wp++;
    const wp = p[Math.min(u.wp, p.length - 1)];
    if (game.nav.lineClear(u.x, u.z, wp.x, wp.z)) { u.moveDir = norm(wp.x - u.x, wp.z - u.z); u.path = null; u.goal = null; }
    else { u.moveDir = null; game.moveTo(u, wp.x, wp.z); }
  } else u.moveDir = null;
}

// --------------------------------------------------------------- towers
export function towerThink(game, u) {
  // keep current target while valid & in range; switch to hero that attacks an ally hero
  const range = u.stats.range + 1;
  const inRange = (o) => game.canTarget(u, o) && dist(u.x, u.z, o.x, o.z) <= range + o.radius;
  for (const h of game.heroes) {
    if (h.team !== u.team && h.alive && inRange(h) && h.target && h.target.kind === 'hero' && h.target.team === u.team && game.time - (h.lastAttackOnHero || -9) < 1.5) {
      u.target = h; return;
    }
  }
  if (u.target && inRange(u.target)) return;
  let best = null, bs = 1e9;
  for (const o of game.units) {
    if (o.team === u.team || o.team === 2 || !inRange(o)) continue;
    const s = dist(u.x, u.z, o.x, o.z) + (o.kind === 'hero' ? 20 : 0);
    if (s < bs) { bs = s; best = o; }
  }
  u.target = best;
}

// --------------------------------------------------------------- monsters
export function monsterThink(game, u) {
  const leash = u.monsterType === 'wyrm' || u.monsterType === 'golem' ? 16 : 12;
  const home = dist(u.x, u.z, u.homeX, u.homeZ);
  if (u.aggro && (!u.aggro.alive || home > leash || dist(u.aggro.x, u.aggro.z, u.homeX, u.homeZ) > leash + 4 || u.aggro.untargetable)) {
    // switch to another nearby attacker or reset
    const other = game.heroes.find((h) => h.alive && h.team !== 2 && dist(h.x, h.z, u.homeX, u.homeZ) < leash && game.time - (u.damagers.get(h.id) ?? -99) < 4);
    u.aggro = other || null;
    if (!other) { u.resetting = true; u.target = null; }
  }
  if (u.resetting) {
    game.moveTo(u, u.homeX, u.homeZ);
    u.hp = Math.min(u.stats.hp, u.hp + u.stats.hp * 0.2 * game.constructor.STEP * 3);
    if (home < 1) { u.resetting = false; u.hp = u.stats.hp; game.stop(u); }
    return;
  }
  u.target = u.aggro || null;
  if (u.target) u.target.team === 2 && (u.target = null);
  if (!u.target && home > 1) game.moveTo(u, u.homeX, u.homeZ);
  // epic monsters: area slam
  if (u.target && (u.monsterType === 'wyrm' || u.monsterType === 'golem')) {
    u.slamT = (u.slamT ?? 6) - game.constructor.STEP;
    if (u.slamT <= 0) {
      u.slamT = 7;
      const r = u.monsterType === 'wyrm' ? 7 : 5;
      game.vfx('telegraph', { x: u.x, z: u.z, radius: r, color: '#ff4040', dur: 1 });
      game.schedule(1, () => {
        if (!u.alive) return;
        for (const e of game.enemiesOf(u, u.x, u.z, r)) if (e.kind === 'hero' || e.kind === 'minion') game.damage(u, e, u.stats.atk * 1.5, 'magic');
        game.vfx('quake', { x: u.x, z: u.z, radius: r, color: u.monsterType === 'wyrm' ? '#ff7a4a' : '#c0a080' });
      });
    }
  }
}

// --------------------------------------------------------------- heroes
export class HeroAI {
  static assignLanes(heroes) {
    // assign by preferred lane, resolving duplicates
    const want = { top: null, mid: null, bot: null, jungle: null, roam: null };
    const order = ['jungle', 'mid', 'bot', 'top', 'roam'];
    const rest = [];
    for (const h of heroes) {
      const p = h.def.lane;
      if (!want[p]) { want[p] = h; h.lane = p; } else rest.push(h);
    }
    for (const h of rest) {
      const free = order.find((k) => !want[k]);
      want[free] = h; h.lane = free;
    }
    // jungle and roam heroes still need a lane path for fallback
  }

  constructor(game, h) {
    this.game = game;
    this.h = h;
    this.t = game.rng() * 0.3;
    this.diff = DIFF[game.difficulty] || DIFF.normal;
    this.mode = 'lane';
    this.focus = null;
    this.buildIdx = 0;
    this.build = game.itemsData.builds[h.role].slice();
    this.lastAttacked = -99;
    this.campIdx = 0;
  }

  get laneName() { return this.h.lane === 'jungle' || this.h.lane === 'roam' ? (this.h.lane === 'roam' ? 'bot' : 'mid') : this.h.lane; }

  onDamaged(src) {
    this.lastAttacked = this.game.time;
    this.lastAttacker = src;
  }

  autoLevel() {
    const h = this.h;
    let guard = 0;
    while (h.skillPoints > 0 && guard++ < 10) {
      if (h.canLevelSkill(2)) { h.levelSkill(2); continue; }
      // prefer main damage skill first
      const order = [0, 1];
      if (h.skillLv[1] < h.skillLv[0] - 1 || (h.skillLv[1] === 0 && h.skillLv[0] >= 1)) order.reverse();
      let done = false;
      for (const i of order) if (h.canLevelSkill(i)) { h.levelSkill(i); done = true; break; }
      if (!done) break;
    }
  }

  shop() {
    const h = this.h, g = this.game;
    while (this.buildIdx < this.build.length) {
      const id = this.build[this.buildIdx];
      if (h.items.includes(id)) { this.buildIdx++; continue; }
      if (h.gold >= g.itemsById[id].cost) { g.buyItem(h, id); this.buildIdx++; } else break;
    }
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = this.diff.react * (0.8 + this.game.rng() * 0.4);
    const h = this.h, g = this.game;
    if (!h.alive) return;
    if (h.skillPoints > 0) this.autoLevel();
    this.shop();
    if (h.recall > 0) {
      if (g.time - this.lastAttacked < 1) h.recall = 0; else return;
    }

    const enemies = g.heroes.filter((e) => e.team !== h.team && e.alive && !e.untargetable && dist(h.x, h.z, e.x, e.z) < 13);
    const allies = g.heroes.filter((e) => e.team === h.team && e.alive && e !== h && dist(h.x, h.z, e.x, e.z) < 13);
    const base = BASES[h.team];
    const atBase = dist(h.x, h.z, base.fountain[0], base.fountain[1]) < 12;

    // ---- retreat / recall logic
    const low = h.hpPct < 0.28 || (h.def.stats.mana > 0 && h.mana < 60 && h.hpPct < 0.6 && !enemies.length);
    if (atBase && (h.hpPct < 0.95 || (h.stats.mana > 0 && h.mana / h.stats.mana < 0.9))) { this.idleAt(base.fountain[0] + (h.team ? -3 : 3), base.fountain[1] + (h.team ? 3 : -3)); return; }
    if (this.mode === 'retreat' && h.hpPct > 0.85) this.mode = 'lane';
    if (low && this.mode !== 'retreat') {
      const winning = enemies.length && enemies.every((e) => e.hpPct < 0.15) && h.hpPct > 0.15;
      if (!winning) this.mode = 'retreat';
    }
    if (this.mode === 'retreat') {
      h.target = null;
      if (!enemies.length && g.time - this.lastAttacked > 2.5) { g.startRecall(h); return; }
      // use escape skills / heal spell
      this.useEscape(enemies);
      if (h.hpPct < 0.18 && h.battleSpell === 'heal') g.castSpell(h);
      g.moveTo(h, base.spawn[0], base.spawn[1]);
      return;
    }

    // ---- defend: allied structure under attack nearby
    // ---- fight evaluation
    const myPower = this.power(h) + allies.reduce((s, a) => s + this.power(a), 0);
    const enPower = enemies.reduce((s, e) => s + this.power(e), 0);
    const towerDanger = this.enemyTowerDanger(h.x, h.z);
    let target = null;
    if (enemies.length) {
      const favorable = myPower * this.diff.aggression >= enPower * 0.85;
      const killable = enemies.filter((e) => e.hpPct < 0.3);
      const pool = favorable ? enemies : killable.length && h.hpPct > 0.45 ? killable : [];
      let bs = 1e9;
      for (const e of pool) {
        const d = dist(h.x, h.z, e.x, e.z);
        const underTower = this.enemyTowerDanger(e.x, e.z);
        if (underTower && !(e.hpPct < 0.2 && h.hpPct > 0.5)) continue;
        const s = d * 0.6 + e.hp / 300 + (e === this.focus ? -3 : 0);
        if (s < bs) { bs = s; target = e; }
      }
      if (!target && !favorable && enemies.some((e) => dist(h.x, h.z, e.x, e.z) < 8) && h.hpPct < 0.6) {
        // kite back towards our side
        this.useEscape(enemies);
        g.moveTo(h, h.x + (base.spawn[0] - h.x) * 0.15, h.z + (base.spawn[1] - h.z) * 0.15);
        h.target = null;
        return;
      }
    }

    if (target) {
      this.focus = target;
      this.fight(target, enemies, allies);
      return;
    }

    // ---- avoid tower if no minions tanking
    if (towerDanger && !this.minionsTanking(towerDanger)) {
      h.target = null;
      const n = norm(h.x - towerDanger.x, h.z - towerDanger.z);
      g.moveTo(h, towerDanger.x + n.x * (towerDanger.stats.range + 4), towerDanger.z + n.z * (towerDanger.stats.range + 4));
      return;
    }

    // ---- objective modes
    const late = g.time > 600;
    if (h.lane === 'jungle' && !late && this.jungle()) return;
    if (late && this.groupObjective()) return;
    this.laning();
  }

  power(u) {
    return (u.hp / 1000 + u.level * 0.35 + u.items.length * 0.6) * (u.alive ? 1 : 0);
  }

  enemyTowerDanger(x, z) {
    const g = this.game;
    for (const t of g.towers.concat(g.nexus)) {
      if (!t.alive || t.team === this.h.team) continue;
      if (dist(x, z, t.x, t.z) < t.stats.range + 2) return t;
    }
    return null;
  }

  minionsTanking(t) {
    const g = this.game;
    let n = 0;
    for (const m of g.units) if (m.alive && m.kind === 'minion' && m.team === this.h.team && dist(m.x, m.z, t.x, t.z) < t.stats.range + 1) n++;
    return n >= 2;
  }

  idleAt(x, z) {
    const h = this.h;
    h.target = null;
    if (dist(h.x, h.z, x, z) > 2) this.game.moveTo(h, x, z); else this.game.stop(h);
  }

  // Hit a target with abilities and attacks.
  fight(t, enemies, allies) {
    const g = this.game, h = this.h;
    h.target = t;
    if (h.castLock > 0 || h.dash) return;
    const d = dist(h.x, h.z, t.x, t.z);
    // battle spell
    if (h.battleSpell === 'heal' && h.hpPct < 0.3) g.castSpell(h);
    if (h.battleSpell === 'flash' && t.hpPct < 0.2 && d > h.stats.range + 2 && d < h.stats.range + 6 && h.hpPct > 0.4) g.castSpell(h, { dx: t.x - h.x, dz: t.z - h.z });
    const order = [2, 0, 1];
    for (const i of order) {
      if (h.skillLv[i] <= 0 || h.cds[i] > 0 || h.mana < h.manaCost(i)) continue;
      if (this.game.rng() > this.diff.skillChance) continue;
      if (this.tryAbility(i, t, enemies, allies)) return;
    }
    // reposition for ranged kiting is implicit (attack-move)
  }

  predict(t, time) {
    const err = this.diff.aim;
    let vx = 0, vz = 0;
    if (t.moving) { vx = (t.x - t.px) / this.game.constructor.STEP; vz = (t.z - t.pz) / this.game.constructor.STEP; }
    return { x: t.x + vx * time * 0.7 + (this.game.rng() - 0.5) * err, z: t.z + vz * time * 0.7 + (this.game.rng() - 0.5) * err };
  }

  tryAbility(i, t, enemies, allies) {
    const g = this.game, h = this.h;
    const a = h.abilityDef(i);
    const hint = AI_HINTS[a.id] || { use: 'poke' };
    const d = dist(h.x, h.z, t.x, t.z);
    const R = a.range;
    const cast = (aim) => g.tryCast(h, i, aim);
    switch (hint.use) {
      case 'poke': case 'cone': {
        if (d > R * 0.92) return false;
        const p = this.predict(t, d / (a.speed || 30));
        return cast({ x: p.x, z: p.z });
      }
      case 'poke_long':
        if (d > 25 || (t.hpPct > 0.5 && d > 10)) return false;
        { const p = this.predict(t, d / (a.speed || 30)); return cast({ x: p.x, z: p.z }); }
      case 'aoe': case 'engage_aoe': {
        if (d > R + (a.radius || 2) * 0.5) return false;
        if (i === 2 && t.hpPct > 0.85 && enemies.length < 2 && h.role !== 'Mage') return false;
        const p = this.predict(t, 0.5);
        return cast({ x: p.x, z: p.z });
      }
      case 'engage':
        if (d > R || d < (hint.minRange || 0)) return false;
        if (i === 2 && t.hpPct > 0.9 && enemies.length < 2) return false;
        return cast({ x: t.x, z: t.z });
      case 'target': case 'execute':
        if (d > R) return false;
        if (hint.use === 'execute' && t.hpPct > 0.6) return false;
        return cast({ unit: t });
      case 'pbaoe': case 'pbaoe_cc': {
        const r = a.radius || R;
        const n = enemies.filter((e) => dist(h.x, h.z, e.x, e.z) < r * 0.9).length;
        if (!n) return false;
        if (hint.use === 'pbaoe_cc' && n < 2 && t.hpPct > 0.5) return false;
        return cast({});
      }
      case 'selfbuff':
        if (d > h.stats.range + 3) return false;
        return cast({});
      case 'selfbuff_ult':
        if (d > h.stats.range + 4) return false;
        if (h.hpPct > 0.75 && t.hpPct > 0.6) return false;
        return cast({});
      case 'escape':
        if (h.hpPct < 0.35 || (d < h.stats.range + 1 && enemies.length >= 2)) return cast({});
        return false;
      case 'escape_dash':
        if (h.hpPct < 0.4 && d < 5) {
          const b = BASES[h.team];
          return cast({ x: b.spawn[0], z: b.spawn[1] });
        }
        if (d < 4 && !h.def.melee) return cast({ x: h.x - (t.x - h.x), z: h.z - (t.z - h.z) });
        return false;
      case 'heal_aoe': {
        const hurt = allies.concat([h]).filter((al) => al.hpPct < 0.7 && dist(h.x, h.z, al.x, al.z) < R);
        if (hurt.length) return cast({ x: hurt[0].x, z: hurt[0].z });
        if (d < R) return cast({ x: t.x, z: t.z });
        return false;
      }
      case 'team_heal': {
        const hurt = allies.concat([h]).filter((al) => al.hpPct < 0.45 && dist(h.x, h.z, al.x, al.z) < R);
        if (hurt.length) return cast({});
        return false;
      }
    }
    return false;
  }

  useEscape(enemies) {
    const g = this.game, h = this.h;
    for (let i = 0; i < 3; i++) {
      const a = h.abilityDef(i);
      const hint = AI_HINTS[a.id];
      if (!hint || h.skillLv[i] <= 0 || h.cds[i] > 0 || h.mana < h.manaCost(i)) continue;
      if (hint.use === 'escape' && enemies.length) { g.tryCast(h, i, {}); return; }
      if (hint.use === 'escape_dash' && enemies.length) { const b = BASES[h.team]; g.tryCast(h, i, { x: b.spawn[0], z: b.spawn[1] }); return; }
      if (hint.use === 'team_heal' && h.hpPct < 0.35) { g.tryCast(h, i, {}); return; }
    }
    if (h.battleSpell === 'flash' && h.hpPct < 0.15 && enemies.some((e) => dist(h.x, h.z, e.x, e.z) < 4)) {
      const b = BASES[h.team];
      g.castSpell(h, { dx: b.spawn[0] - h.x, dz: b.spawn[1] - h.z });
    }
  }

  // Farm and push the assigned lane.
  laning(laneOverride) {
    const g = this.game, h = this.h;
    const lane = laneOverride || this.laneName;
    // find front-most allied minion in lane
    const path = lanePath(h.team, lane);
    let front = null, fp = -1;
    for (const m of g.units) {
      if (!m.alive || m.kind !== 'minion' || m.team !== h.team || m.lane !== lane) continue;
      const prog = m.wp * 1000 - dist(m.x, m.z, path[Math.min(m.wp, path.length - 1)].x, path[Math.min(m.wp, path.length - 1)].z);
      if (prog > fp) { fp = prog; front = m; }
    }
    // enemies to farm near me
    const farmR = h.stats.range + 6;
    let best = null, bs = 1e9;
    for (const u of g.units) {
      if (!g.canTarget(h, u) || u.kind === 'hero') continue;
      if (u.team === 2) continue;
      const d = dist(h.x, h.z, u.x, u.z);
      if (d > farmR) continue;
      if ((u.kind === 'tower' || u.kind === 'nexus') && !this.minionsTanking(u)) continue;
      const s = d + u.hp / 150 - (u.kind === 'tower' || u.kind === 'nexus' ? 3 : 0);
      if (s < bs) { bs = s; best = u; }
    }
    // poke enemy heroes in range (handled by fight when favorable); farm otherwise
    if (best) {
      h.target = best;
      // use farm skills on clumps
      if (h.mana > h.stats.mana * 0.5 || h.def.stats.mana === 0) {
        for (let i = 0; i < 2; i++) {
          const a = h.abilityDef(i);
          const hint = AI_HINTS[a.id];
          if (!hint || !hint.farm || h.skillLv[i] <= 0 || h.cds[i] > 0) continue;
          const clump = g.enemiesOf(h, best.x, best.z, 3.5).filter((u) => u.kind === 'minion' || u.kind === 'monster').length;
          if (clump >= 3 && dist(h.x, h.z, best.x, best.z) < a.range) { g.tryCast(h, i, { x: best.x, z: best.z }); break; }
        }
      }
      return;
    }
    h.target = null;
    if (front) {
      // stand slightly behind the minion wave
      const b = BASES[h.team];
      const n = norm(b.spawn[0] - front.x, b.spawn[1] - front.z);
      const back = h.def.melee ? 1.5 : 3.5;
      g.moveTo(h, front.x + n.x * back + (h.slot - 2) * 0.6, front.z + n.z * back);
    } else {
      // wait at outermost alive allied tower of lane
      const tw = g.towers.filter((t) => t.alive && t.team === h.team && t.lane === lane).sort((a, b) => a.tier - b.tier)[0];
      if (tw) {
        const b = BASES[h.team];
        const n = norm(tw.x - b.spawn[0], tw.z - b.spawn[1]);
        g.moveTo(h, tw.x + n.x * 3, tw.z + n.z * 3);
      } else {
        // push towards enemy along lane path
        const tgt = path[path.length - 1];
        g.moveTo(h, tgt.x, tgt.z);
      }
    }
  }

  jungle() {
    const g = this.game, h = this.h;
    // gank: if an enemy hero is low and near our lanes within 30
    const victim = g.heroes.find((e) => e.team !== h.team && e.alive && e.hpPct < 0.45 && dist(h.x, h.z, e.x, e.z) < 30 && !this.enemyTowerDanger(e.x, e.z));
    if (victim && h.level >= 4) { g.moveTo(h, victim.x, victim.z); h.target = null; return true; }
    const mySide = (c) => c.side === h.team || c.side === 2;
    const camps = g.camps.filter((c) => c.unit && c.unit.alive && (mySide(c) || h.level >= 6) && (c.type !== 'wyrm' || h.level >= 11) && (c.type !== 'golem' || h.level >= 5));
    if (!camps.length) return false;
    camps.sort((a, b) => dist(h.x, h.z, a.x, a.z) - dist(h.x, h.z, b.x, b.z));
    const c = camps[0];
    const m = c.unit;
    if (dist(h.x, h.z, m.x, m.z) < h.stats.range + m.radius + 3) {
      h.target = m;
      for (let i = 0; i < 2; i++) {
        if (h.skillLv[i] > 0 && h.cds[i] <= 0 && h.mana >= h.manaCost(i)) {
          const a = h.abilityDef(i);
          const hint = AI_HINTS[a.id];
          if (hint && (hint.use === 'target' || hint.use === 'engage' || hint.use === 'cone' || hint.use === 'pbaoe' || hint.use === 'poke' || hint.use === 'aoe')) g.tryCast(h, i, { unit: m, x: m.x, z: m.z });
        }
      }
    } else { h.target = null; g.moveTo(h, m.x, m.z); }
    return true;
  }

  groupObjective() {
    const g = this.game, h = this.h;
    // contest wyrm when available and team is healthy
    const wyrm = g.camps.find((c) => c.type === 'wyrm' && c.unit && c.unit.alive);
    const teamAlive = g.heroes.filter((x) => x.team === h.team && x.alive).length;
    const enemyAlive = g.heroes.filter((x) => x.team !== h.team && x.alive).length;
    if (wyrm && teamAlive >= enemyAlive && teamAlive >= 3) {
      const m = wyrm.unit;
      if (dist(h.x, h.z, m.x, m.z) < h.stats.range + m.radius + 2) h.target = m;
      else { h.target = null; g.moveTo(h, m.x, m.z); }
      return true;
    }
    // push lane with most progress (fewest enemy towers)
    if (!this.pushLane || g.time > this.pushLaneT) {
      const lanes = ['top', 'mid', 'bot'];
      let best = 'mid', bc = 99;
      for (const l of lanes) {
        const c = g.towers.filter((t) => t.alive && t.team !== h.team && t.lane === l).length;
        if (c > 0 && c < bc) { bc = c; best = l; }
      }
      this.pushLane = best;
      this.pushLaneT = g.time + 40;
    }
    // defend: if enemies push our side, follow the lane where our weakest tower is attacked
    this.laning(this.pushLane);
    return true;
  }
}

export { MAP };
void dist2;
void autoTarget;
