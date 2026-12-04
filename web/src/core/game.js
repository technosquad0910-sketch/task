// Game simulation: the authoritative match state. Renderer-agnostic.
// Fixed timestep (Game.STEP). All gameplay rules live here and in abilities.js / ai.js.
import { Unit, Hero, Projectile, TEAM_BLUE, TEAM_RED, TEAM_NEUTRAL, resetIds, getNextId, setNextId } from './entities.js';
import { MAP, BASES, towerLayout, lanePath, campLayout, buildObstacles, NavGrid } from './map.js';
import { clamp, dist, dist2, norm, angleOf, levelValue, mulberry32 } from './util.js';
import { castAbility, onBasicAttackHit, passiveTick } from './abilities.js';
import { HeroAI, minionThink, towerThink, monsterThink } from './ai.js';

export class Game {
  static STEP = 1 / 30;

  // humans: [{ team, heroId, spell, name }] — heroes controlled by people (offline: just the local player).
  // local: index into humans of the hero this client controls (null on a headless server).
  constructor({ heroesData, itemsData, balance, blueHeroes, redHeroes, playerHero, difficulty = 'normal', playerSpell = 'flash', seed, humans, local = 0 }) {
    resetIds();
    this.seed = (seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
    this.rng = mulberry32(this.seed);
    this.tick = 0;
    this.heroesData = heroesData;
    this.heroDefs = Object.fromEntries(heroesData.heroes.map((h) => [h.id, h]));
    this.itemsData = itemsData;
    this.itemsById = Object.fromEntries(itemsData.items.map((i) => [i.id, i]));
    this.balance = balance;
    this.difficulty = difficulty;
    this.time = 0;
    this.units = [];
    this.projectiles = [];
    this.timers = [];
    this.listeners = {};
    this.over = false;
    this.winner = -1;
    this.kills = [0, 0];
    this.teamBuff = [null, null];
    this.nextWave = balance.minion.firstWave;
    this.waveCount = 0;

    this.obstacles = buildObstacles();
    this.towerDefs = towerLayout();
    this.nav = new NavGrid(this.obstacles, this.towerDefs.map((t) => ({ x: t.x, z: t.z, r: 1.6 })).concat(BASES.map((b) => ({ x: b.nexus[0], z: b.nexus[1], r: 3.2 }))));

    this.spawnStructures();
    this.spawnCamps();
    this.heroes = [];
    const lanes = ['top', 'mid', 'bot'];
    const spawnTeam = (team, ids) => ids.forEach((id, i) => {
      const b = BASES[team];
      const h = new Hero(this.heroDefs[id], team, b.spawn[0] + (i - 2) * 1.6 * (team ? -1 : 1), b.spawn[1] + (i - 2) * 1.2, this);
      h.slot = i;
      this.units.push(h);
      this.heroes.push(h);
    });
    spawnTeam(TEAM_BLUE, blueHeroes);
    spawnTeam(TEAM_RED, redHeroes);
    if (!humans) humans = [{ team: TEAM_BLUE, heroId: playerHero, spell: playerSpell }];
    this.humans = [];
    for (const hu of humans) {
      const h = this.heroes.find((x) => x.team === hu.team && x.heroId === hu.heroId && !x.isPlayer);
      if (!h) continue;
      h.isPlayer = true; h.human = true;
      h.playerSpell = hu.spell || 'flash';
      if (hu.name) h.playerName = hu.name;
      this.humans.push(h);
    }
    this.player = (local !== null && this.humans[local]) || this.humans[0] || this.heroes[0];
    // AI for everyone else (player can toggle auto-pilot too)
    for (const team of [0, 1]) {
      const hs = this.heroes.filter((h) => h.team === team);
      HeroAI.assignLanes(hs);
      for (const h of hs) {
        h.ai = new HeroAI(this, h);
        h.battleSpell = h.isPlayer ? h.playerSpell : (h.role === 'Support' || h.role === 'Tank' ? 'heal' : 'flash');
      }
    }
    void lanes;
    this.nextId = getNextId();
  }

  // ------------------------------------------------------------ events
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { const l = this.listeners[ev]; if (l) for (const fn of l) fn(data); }
  vfx(type, data) { this.emit('vfx', { type, ...data }); }
  schedule(delay, fn) { this.timers.push({ t: this.time + delay, fn }); }

  // ------------------------------------------------------------ spawning
  spawnStructures() {
    const tb = this.balance.tower;
    this.towers = [];
    for (const t of this.towerDefs) {
      const u = new Unit({ kind: 'tower', team: t.team, x: t.x, z: t.z, radius: 1.6, static: true, melee: false, projectile: 'tower',
        base: { hp: t.tier === 2 ? tb.baseHp : tb.hp, atk: tb.atk, armor: tb.armor, mdef: tb.mdef, as: tb.as, range: tb.range, ms: 0 } });
      u.lane = t.lane; u.tier = t.tier; u.goldValue = tb.gold;
      u.recomputeStats(); u.hp = u.stats.hp;
      this.units.push(u); this.towers.push(u);
    }
    const nb = this.balance.nexus;
    this.nexus = BASES.map((b) => {
      const u = new Unit({ kind: 'nexus', team: b.team, x: b.nexus[0], z: b.nexus[1], radius: 3.2, static: true, melee: false, projectile: 'tower',
        base: { hp: nb.hp, atk: nb.atk, armor: nb.armor, mdef: nb.mdef, as: nb.as, range: nb.range, ms: 0 } });
      u.recomputeStats(); u.hp = u.stats.hp;
      this.units.push(u);
      return u;
    });
  }

  spawnCamps() {
    this.camps = campLayout().map((c) => ({ ...c, unit: null, respawnAt: 0 }));
    for (const c of this.camps) {
      const md = this.balance.monsters[c.type];
      c.respawnAt = md.spawn ?? 0;
    }
  }

  spawnMonster(camp) {
    const md = this.balance.monsters[camp.type];
    const scale = 1 + Math.floor(this.time / 60) * 0.06;
    const u = new Unit({ kind: 'monster', team: TEAM_NEUTRAL, x: camp.x, z: camp.z, radius: md.radius, melee: true,
      base: { hp: md.hp * scale, atk: md.atk * scale, armor: md.armor, mdef: md.mdef, as: md.as, range: md.range, ms: 6, regen: 0 },
      gold: md.gold, xp: md.xp * scale });
    u.recomputeStats(); u.hp = u.stats.hp;
    u.monsterType = camp.type; u.camp = camp; u.name = md.name;
    u.homeX = camp.x; u.homeZ = camp.z;
    u.face = this.rng() * 6.28;
    camp.unit = u;
    this.units.push(u);
    this.emit('spawn', { unit: u });
    if (camp.type === 'wyrm' || camp.type === 'golem') this.emit('announce', { text: `${md.name} has appeared!`, kind: 'objective' });
  }

  spawnWave() {
    this.waveCount++;
    const m = this.balance.minion;
    const scale = 1 + (this.time / 60) * m.scalePerMinute;
    const siege = this.waveCount % m.siegeEvery === 0;
    for (const team of [0, 1]) {
      const empowered = this.teamBuff[team] && this.teamBuff[team].type === 'wyrm';
      for (const lane of ['top', 'mid', 'bot']) {
        const path = lanePath(team, lane);
        const types = ['melee', 'melee', 'melee', 'caster', 'caster'];
        if (siege) types.push('siege');
        // super minions when the enemy lost the base tower of this lane
        const enemyBase = this.towers.find((t) => t.team !== team && t.lane === lane && t.tier === 2);
        const superM = enemyBase && !enemyBase.alive;
        types.forEach((type, i) => {
          this.schedule(i * 0.9, () => {
            const d = m[type];
            const k = (superM ? 1.6 : 1) * scale * (empowered ? 1.3 : 1);
            const u = new Unit({ kind: 'minion', team, x: path[0].x + (this.rng() - 0.5), z: path[0].z + (this.rng() - 0.5), radius: d.radius * (superM ? 1.25 : 1),
              melee: type === 'melee', projectile: type === 'melee' ? null : type === 'siege' ? 'cannon' : 'bolt',
              base: { hp: d.hp * k, atk: d.atk * k, armor: d.armor, mdef: d.mdef, as: d.as, range: d.range, ms: d.ms },
              gold: d.gold, xp: d.xp });
            u.recomputeStats(); u.hp = u.stats.hp;
            u.minionType = type; u.lane = lane; u.lanePath = path; u.wp = 1; u.superMinion = superM;
            this.units.push(u);
            this.emit('spawn', { unit: u });
          });
        });
      }
    }
  }

  // ------------------------------------------------------------ queries
  enemiesOf(u, x, z, r, filter) {
    const out = [];
    const r2 = r * r;
    for (const o of this.units) {
      if (!o.alive || o.team === u.team) continue;
      if (u.team !== TEAM_NEUTRAL && o.team === TEAM_NEUTRAL && filter === 'noNeutral') continue;
      const rr = r + o.radius;
      if (dist2(x, z, o.x, o.z) > (filter === 'center' ? r2 : rr * rr)) continue;
      out.push(o);
    }
    return out;
  }
  alliesOf(u, x, z, r, heroesOnly = false) {
    const out = [];
    for (const o of this.units) {
      if (!o.alive || o.team !== u.team) continue;
      if (heroesOnly && o.kind !== 'hero') continue;
      if (dist(x, z, o.x, o.z) <= r + o.radius) out.push(o);
    }
    return out;
  }
  canTarget(attacker, t) {
    if (!t || !t.alive || t.team === attacker.team) return false;
    if (t.untargetable) return false;
    if (t.invuln) return false;
    if (t.kind === 'hero' && t.respawnTimer > 0) return false;
    return true;
  }

  // structure protection: tower invulnerable until previous tier in lane falls
  updateInvulnerability() {
    for (const t of this.towers) {
      if (!t.alive) continue;
      t.invuln = t.tier > 0 && this.towers.some((o) => o.alive && o.team === t.team && o.lane === t.lane && o.tier === t.tier - 1);
    }
    for (const n of this.nexus) {
      n.invuln = !this.towers.some((t) => !t.alive && t.team === n.team && t.tier === 2);
    }
  }

  // ------------------------------------------------------------ combat
  damage(src, target, amount, dtype = 'phys', opts = {}) {
    if (!target.alive || target.invuln || amount <= 0) return 0;
    if (target.kind === 'hero' && target.respawnTimer > 0) return 0;
    const s = src ? src.stats : null;
    let dmg = amount;
    if (dtype === 'phys') {
      const def = Math.max(0, target.stats.armor - (s ? s.ppen : 0));
      dmg *= 120 / (120 + def);
    } else if (dtype === 'magic') {
      const def = Math.max(0, target.stats.mdef - (s ? s.mpen : 0));
      dmg *= 120 / (120 + def);
    }
    // structures: backdoor protection (no attacking minions nearby)
    if ((target.kind === 'tower' || target.kind === 'nexus') && src) {
      const minionsNear = this.units.some((m) => m.alive && m.kind === 'minion' && m.team === src.team && dist2(m.x, m.z, target.x, target.z) < 121);
      if (!minionsNear) dmg *= 0.4;
      if (src.kind === 'hero' && opts.skill) dmg *= 0.5;
      if (target.kind === 'tower' && target.tier === 0 && this.time < 300) dmg *= 0.6; // early fortification
    }
    if (target.stats.dr) dmg *= 1 - clamp(target.stats.dr, 0, 0.8);
    // shields
    let absorbed = 0;
    for (const sh of target.shields) {
      if (dmg <= 0) break;
      const a = Math.min(sh.amount, dmg);
      sh.amount -= a; dmg -= a; absorbed += a;
    }
    target.shields = target.shields.filter((x) => x.amount > 0.5);
    target.hp -= dmg;
    target.lastDamagedAt = this.time;
    if (src) {
      target.lastHitBy = src;
      if (src.kind === 'hero') {
        if (target.kind === 'hero') src.lastAttackOnHero = this.time;
        target.damagers.set(src.id, this.time);
        src.dmgDealt += dmg + absorbed;
        // lifesteal / spell vamp
        const ls = opts.attack ? src.stats.lifesteal : opts.skill ? src.stats.spellvamp : 0;
        if (ls > 0) this.heal(src, src, (dmg + absorbed) * ls, true);
      }
      // reflect (thornmail) on basic attacks
      if (opts.attack && target.stats.reflect > 0 && src.alive && src.kind === 'hero') {
        this.damage(target, src, (dmg + absorbed) * target.stats.reflect, 'magic', { reflect: true });
      }
      if (target.ai && src.team !== target.team) target.ai.onDamaged(src);
      if (target.kind === 'monster' && !target.aggro) target.aggro = src;
    }
    if (target.kind === 'hero' && target.recall > 0) { target.recall = 0; this.emit('recallCancel', { unit: target }); }
    this.emit('damage', { src, target, amount: dmg + absorbed, dtype, crit: !!opts.crit, attack: !!opts.attack });
    if (target.hp <= 0) this.kill(target, src);
    return dmg + absorbed;
  }

  heal(src, target, amount, silent = false) {
    if (!target.alive) return;
    const before = target.hp;
    target.hp = Math.min(target.stats.hp, target.hp + amount);
    if (!silent && target.hp - before > 1) this.emit('heal', { src, target, amount: target.hp - before });
  }

  kill(u, src) {
    if (!u.alive) return;
    u.alive = false;
    u.hp = 0;
    u.deathTime = this.time;
    u.target = null; u.dash = null; u.buffs = []; u.shields = [];
    const B = this.balance;
    let killerHero = src && src.kind === 'hero' ? src : null;
    // credit to last hero damager if killed by tower/minion shortly after hero damage
    if (!killerHero && u.kind === 'hero') {
      let best = null, bt = -1;
      for (const [id, t] of u.damagers) if (this.time - t < 10 && t > bt) { bt = t; best = this.heroes.find((h) => h.id === id); }
      if (best && best.team !== u.team) killerHero = best;
    }
    this.emit('death', { unit: u, killer: src, killerHero });

    if (u.kind === 'hero') {
      u.deaths++; u.respawnTimer = B.respawnBase + B.respawnPerLevel * u.level + Math.min(20, this.time / 60);
      u.alive = false; u.recall = 0;
      const streakBonus = Math.min(u.streak, 6) * 40;
      u.streak = 0;
      const enemyTeam = 1 - u.team;
      this.kills[enemyTeam]++;
      const assists = [];
      for (const [id, t] of u.damagers) {
        if (this.time - t > 10) continue;
        const h = this.heroes.find((x) => x.id === id);
        if (h && h !== killerHero && h.team === enemyTeam) assists.push(h);
      }
      // supports/healers nearby also get assists
      for (const h of this.heroes) if (h.team === enemyTeam && h.alive && h !== killerHero && !assists.includes(h) && dist(h.x, h.z, u.x, u.z) < 12) assists.push(h);
      if (killerHero) {
        killerHero.kills++; killerHero.streak++;
        this.giveGold(killerHero, B.heroKillGold + streakBonus);
      }
      for (const a of assists) { a.assists++; this.giveGold(a, B.assistGold); }
      this.shareXp(u, B.heroKillXp + u.level * 25, enemyTeam, killerHero);
      this.emit('heroKill', { victim: u, killer: killerHero || src, assists });
      u.damagers.clear();
    } else if (u.kind === 'minion' || u.kind === 'monster') {
      const enemyTeam = u.team === TEAM_NEUTRAL ? (killerHero ? killerHero.team : src ? src.team : 0) : 1 - u.team;
      if (killerHero) {
        killerHero.cs++;
        this.giveGold(killerHero, u.goldValue);
      } else {
        const near = this.heroes.filter((h) => h.alive && h.team === enemyTeam && dist(h.x, h.z, u.x, u.z) < B.goldShareRadius);
        for (const h of near) this.giveGold(h, (u.goldValue * 0.6) / near.length, true);
      }
      this.shareXp(u, u.xpValue, enemyTeam, killerHero);
      if (u.kind === 'monster') this.onMonsterKilled(u, killerHero, enemyTeam);
    } else if (u.kind === 'tower') {
      const enemyTeam = 1 - u.team;
      for (const h of this.heroes) if (h.team === enemyTeam) this.giveGold(h, B.tower.teamGold, true);
      if (killerHero) this.giveGold(killerHero, B.tower.gold);
      this.emit('announce', { text: `${u.team === 0 ? 'An allied' : 'An enemy'} turret has been destroyed!`, kind: u.team === this.player.team ? 'bad' : 'good' });
    } else if (u.kind === 'nexus') {
      this.over = true;
      this.winner = 1 - u.team;
      this.emit('gameOver', { winner: this.winner });
    }
  }

  onMonsterKilled(u, killer, team) {
    const md = this.balance.monsters[u.monsterType];
    u.camp.unit = null;
    u.camp.respawnAt = this.time + md.respawn;
    if (md.teamGold) for (const h of this.heroes) if (h.team === team) this.giveGold(h, md.teamGold, true);
    if (u.monsterType === 'ember' || u.monsterType === 'frost') {
      if (killer) killer.addBuff({ id: 'buff_' + u.monsterType, jungle: u.monsterType, dur: this.balance.buffs[u.monsterType].duration,
        stats: u.monsterType === 'frost' ? { cdr: 0.2, manaRegen: 10 } : { atk: 15 } });
    }
    if (u.monsterType === 'wyrm') {
      this.teamBuff[team] = { type: 'wyrm', until: this.time + this.balance.buffs.wyrm.duration };
      for (const h of this.heroes) if (h.team === team) h.addBuff({ id: 'buff_wyrm', jungle: 'wyrm', dur: this.balance.buffs.wyrm.duration, stats: { atk: 30, mp: 40, regen: 20 } });
    }
    if (md.teamGold) this.emit('announce', { text: `${team === this.player.team ? 'Your team' : 'The enemy'} slew the ${md.name}!`, kind: team === this.player.team ? 'good' : 'bad' });
  }

  giveGold(h, amount, silent = false) {
    h.gold += amount; h.goldEarned += amount;
    if (!silent) this.emit('gold', { unit: h, amount });
  }

  shareXp(victim, xp, team, killer) {
    const near = this.heroes.filter((h) => h.alive && h.team === team && dist(h.x, h.z, victim.x, victim.z) < this.balance.xpShareRadius);
    if (killer && killer.alive && !near.includes(killer)) near.push(killer);
    if (!near.length) return;
    const each = (xp * (1 + 0.15 * (near.length - 1))) / near.length;
    for (const h of near) this.giveXp(h, each);
  }

  giveXp(h, xp) {
    const B = this.balance;
    if (h.level >= B.maxLevel) return;
    h.xp += xp;
    while (h.level < B.maxLevel && h.xp >= B.xpTable[h.level]) {
      h.level++;
      h.skillPoints++;
      h.recomputeStats();
      h.hp = Math.min(h.stats.hp, h.hp + h.def.stats.hpGrow);
      h.mana = Math.min(h.stats.mana, h.mana + h.def.stats.manaGrow);
      this.emit('levelUp', { unit: h });
      if (h.ai && !h.isPlayer) h.ai.autoLevel();
      else if (h.isPlayer && h.autoSkill) h.ai.autoLevel();
    }
  }

  // ------------------------------------------------------------ actions
  buyItem(h, id) {
    const it = this.itemsById[id];
    if (!it || h.gold < it.cost || h.items.length >= 6) return false;
    if (it.boots && h.items.some((x) => this.itemsById[x].boots)) return false;
    h.gold -= it.cost;
    h.items.push(id);
    h.recomputeStats();
    this.emit('buy', { unit: h, item: it });
    return true;
  }
  sellItem(h, idx) {
    const id = h.items[idx];
    if (!id) return false;
    h.items.splice(idx, 1);
    h.gold += Math.floor(this.itemsById[id].cost * 0.6);
    h.recomputeStats();
    this.emit('sell', { unit: h });
    return true;
  }

  // Order a unit to move along the nav grid.
  moveTo(u, x, z) {
    x = clamp(x, -MAP.bound + 1, MAP.bound - 1); z = clamp(z, -MAP.bound + 1, MAP.bound - 1);
    if (u.goal && Math.abs(u.goal.x - x) < 1.2 && Math.abs(u.goal.z - z) < 1.2 && u.path && u.path.length) return;
    u.goal = { x, z };
    u.path = this.nav.findPath(u.x, u.z, x, z);
  }
  stop(u) { u.goal = null; u.path = null; }

  tryCast(h, idx, aim) {
    if (!h.alive || h.respawnTimer > 0) return false;
    if (h.skillLv[idx] <= 0 || h.cds[idx] > 0 || h.silenced || h.dash) return false;
    const cost = h.manaCost(idx);
    if (h.mana < cost) return false;
    const ok = castAbility(this, h, idx, aim || {});
    if (ok === false) return false;
    h.mana -= cost;
    const cd = levelValue(h.abilityDef(idx).cd, h.skillLv[idx]) * (1 - h.stats.cdr);
    h.cds[idx] = cd;
    h.cdMax = h.cdMax || [1, 1, 1];
    h.cdMax[idx] = cd;
    h.animCast = 0.0001; h.castIndex = idx;
    h.castLock = Math.max(h.castLock, 0.18);
    if (h.recall > 0) h.recall = 0;
    if (h.heroId === 'lyra') h.passive.ready = true;
    this.emit('cast', { unit: h, index: idx });
    return true;
  }

  castSpell(h, aim) {
    if (!h.alive || h.spellCd > 0 || h.stunned) return false;
    const sp = this.balance.battleSpells[h.battleSpell];
    if (h.battleSpell === 'flash') {
      let dx = aim?.dx, dz = aim?.dz;
      if (dx === undefined) { dx = Math.sin(h.face); dz = Math.cos(h.face); }
      const n = norm(dx, dz);
      let tx = h.x + n.x * sp.range, tz = h.z + n.z * sp.range;
      for (let k = 0; k < 10 && this.nav.isBlocked(tx, tz); k++) { tx -= n.x * 0.5; tz -= n.z * 0.5; }
      this.vfx('blink', { x: h.x, z: h.z, color: '#ffe680' });
      h.x = tx; h.z = tz; h.px = tx; h.pz = tz; h.path = null; h.goal = null;
      this.vfx('blink', { x: tx, z: tz, color: '#ffe680' });
    } else {
      for (const a of this.alliesOf(h, h.x, h.z, 8, true)) this.heal(h, a, a.stats.hp * 0.15);
      this.vfx('heal', { x: h.x, z: h.z, radius: 8, color: '#7dff9a' });
    }
    h.spellCd = sp.cd;
    this.emit('spell', { unit: h, spell: h.battleSpell });
    return true;
  }

  startRecall(h) {
    if (!h.alive || h.recall > 0) return;
    h.recall = this.balance.recallTime;
    this.stop(h); h.target = null;
    this.emit('recallStart', { unit: h });
  }


  // ------------------------------------------------------------ player commands
  // Every human action goes through a plain-data command so that matches can be
  // replayed / run in lockstep over the network. Offline, issue() applies at once;
  // online, the network layer replaces issue() and applies commands at the tick
  // the server assigns them to.
  issue(cmd) { return this.applyCommand(this.player, cmd); }

  unitById(id) { for (const u of this.units) if (u.id === id) return u; return null; }

  applyCommand(h, c) {
    if (!h || !c || this.over) return false;
    setNextId(this.nextId);
    try { return this._apply(h, c); } finally { this.nextId = getNextId(); }
  }

  _apply(h, c) {
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    switch (c.t) {
      case 'mv': { // joystick / WASD direction; null x = release
        const x = num(c.x), z = num(c.z);
        if (x === null || z === null || (x === 0 && z === 0)) { if (!h.autoPilot) h.moveDir = null; return true; }
        if (h.autoPilot) return false;
        const n = norm(x, z);
        h.moveDir = { x: n.x, z: n.z };
        h.target = null; h.path = null; h.goal = null;
        if (h.recall > 0) h.recall = 0;
        return true;
      }
      case 'go': {
        const x = num(c.x), z = num(c.z);
        if (x === null || z === null) return false;
        h.target = null; h.moveDir = null;
        this.moveTo(h, x, z);
        return true;
      }
      case 'atk': {
        const t = this.unitById(c.id);
        if (!h.alive || !t || !this.canTarget(h, t)) return false;
        h.target = t; h.path = null; h.goal = null; h.moveDir = null;
        if (h.recall > 0) h.recall = 0;
        return true;
      }
      case 'cast': {
        const i = c.i | 0;
        if (i < 0 || i > 2) return false;
        const aim = {};
        if (c.u !== undefined) { const u = this.unitById(c.u); if (u) aim.unit = u; }
        else if (num(c.x) !== null && num(c.z) !== null) { aim.x = c.x; aim.z = c.z; }
        return this.tryCast(h, i, aim);
      }
      case 'spell': return this.castSpell(h, num(c.dx) !== null && num(c.dz) !== null ? { dx: c.dx, dz: c.dz } : undefined);
      case 'recall': this.startRecall(h); return true;
      case 'buy': return this.buyItem(h, String(c.id));
      case 'sell': return this.sellItem(h, c.i | 0);
      case 'lvl': return h.levelSkill(c.i | 0);
      case 'auto': h.autoPilot = !!c.on; if (!h.autoPilot) { h.moveDir = null; } return true;
      case 'autoskill': h.autoSkill = !!c.on; if (h.autoSkill && h.ai) h.ai.autoLevel(); return true;
      case 'surrender': this.forceEnd(1 - h.team); return true;
      default: return false;
    }
  }

  forceEnd(winner) {
    if (this.over) return;
    this.over = true; this.winner = winner;
    this.emit('gameOver', { winner });
  }

  // Cheap deterministic fingerprint of the match state (desync detection).
  stateHash() {
    let a = 0x811c9dc5 ^ this.tick;
    const mix = (v) => { a = Math.imul(a ^ (Math.round(v * 64) | 0), 16777619) >>> 0; };
    for (const u of this.units) { mix(u.id); mix(u.x); mix(u.z); mix(u.hp); }
    for (const h of this.heroes) { mix(h.gold); mix(h.xp); mix(h.mana); }
    mix(this.projectiles.length);
    return a >>> 0;
  }

  // ------------------------------------------------------------ simulation step
  update(dt) {
    if (this.over) { this.tick++; return; } // keep tick numbering in step with the server after the end
    setNextId(this.nextId);
    try { this.step(dt); } finally { this.nextId = getNextId(); }
  }

  step(dt) {
    this.tick++;
    this.time += dt;
    // timers
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.t <= this.time);
      if (due.length) {
        this.timers = this.timers.filter((t) => t.t > this.time);
        for (const t of due) t.fn();
      }
    }
    if (this.time >= this.nextWave) { this.spawnWave(); this.nextWave += this.balance.minion.interval; }
    for (const c of this.camps) if (!c.unit && this.time >= c.respawnAt) this.spawnMonster(c);
    for (const tb of [0, 1]) if (this.teamBuff[tb] && this.time > this.teamBuff[tb].until) this.teamBuff[tb] = null;
    this.updateInvulnerability();

    for (const u of this.units) { u.px = u.x; u.pz = u.z; }

    for (const u of this.units) {
      if (u.kind === 'hero') this.updateHero(u, dt);
      if (!u.alive) continue;
      this.updateBuffs(u, dt);
      if (u.kind === 'minion') minionThink(this, u, dt);
      else if (u.kind === 'tower' || u.kind === 'nexus') towerThink(this, u, dt);
      else if (u.kind === 'monster') monsterThink(this, u, dt);
      this.updateCombat(u, dt);
      this.updateMovement(u, dt);
    }
    this.separate();
    this.updateProjectiles(dt);
    this.updateFountains(dt);
    // cleanup dead non-heroes after a delay (renderer plays death anim)
    this.units = this.units.filter((u) => u.alive || u.kind === 'hero' || u.kind === 'tower' || u.kind === 'nexus' || this.time - u.deathTime < 1.5);
    this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  updateHero(h, dt) {
    if (!h.alive) {
      h.respawnTimer -= dt;
      if (h.respawnTimer <= 0) {
        const b = BASES[h.team];
        h.alive = true; h.respawnTimer = 0;
        h.x = h.px = b.spawn[0] + (this.rng() - 0.5) * 3; h.z = h.pz = b.spawn[1] + (this.rng() - 0.5) * 3;
        h.recomputeStats(); h.hp = h.stats.hp; h.mana = h.stats.mana;
        h.path = null; h.goal = null; h.target = null;
        this.emit('respawn', { unit: h });
      }
      return;
    }
    for (let i = 0; i < 3; i++) h.cds[i] = Math.max(0, h.cds[i] - dt);
    if (this.time > 10) { h.gold += this.balance.passiveGoldPerSec * dt; h.goldEarned += this.balance.passiveGoldPerSec * dt; }
    h.spellCd = Math.max(0, h.spellCd - dt);
    if (h.recall > 0) {
      h.recall -= dt;
      if (h.recall <= 0) {
        const b = BASES[h.team];
        h.x = h.px = b.spawn[0]; h.z = h.pz = b.spawn[1];
        h.path = null; h.goal = null; h.recall = 0;
        this.emit('recallDone', { unit: h });
      }
    }
    h.recomputeStats();
    h.hp = Math.min(h.stats.hp, h.hp + h.stats.regen * dt);
    h.mana = Math.min(h.stats.mana, h.mana + h.stats.manaRegen * dt);
    passiveTick(this, h, dt);
    if (h.ai && (!h.isPlayer || h.autoPilot)) h.ai.update(dt);
  }

  updateBuffs(u, dt) {
    let changed = false;
    for (const b of u.buffs) {
      b.t += dt;
      if (b.tick && b.t >= (b.nextTick ?? 0)) { b.nextTick = (b.nextTick ?? 0) + b.tickEvery; b.tick(u); }
    }
    const before = u.buffs.length;
    u.buffs = u.buffs.filter((b) => b.t < b.dur);
    if (u.buffs.length !== before) changed = true;
    for (const s of u.shields) s.t -= dt;
    u.shields = u.shields.filter((s) => s.t > 0 && s.amount > 0);
    if ((changed || u.statsDirty) && u.kind !== 'hero') u.recomputeStats();
    u.y = u.airborne ? Math.max(u.y, 0) + (1.6 - u.y) * Math.min(1, dt * 10) : Math.max(0, u.y - dt * 12);
    // taunt forces target
    const taunt = u.buffs.find((b) => b.taunt);
    if (taunt && taunt.src && taunt.src.alive) u.target = taunt.src;
  }

  updateCombat(u, dt) {
    u.atkCd = Math.max(0, u.atkCd - dt);
    u.castLock = Math.max(0, u.castLock - dt);
    if (u.animAttack > 0) u.animAttack += dt;
    if (u.animCast > 0) u.animCast += dt;
    if (u.stunned) { u.windup = 0; return; }
    if (u.windup > 0) {
      u.windup -= dt;
      if (u.windup <= 0) this.resolveAttack(u, u.windTarget);
      return;
    }
    const t = u.target;
    if (!t) return;
    if (!this.canTarget(u, t) && !(u.team === TEAM_NEUTRAL && t.alive)) { u.target = null; return; }
    const range = u.stats.range + u.radius + t.radius;
    const d = dist(u.x, u.z, t.x, t.z);
    if (d <= range) {
      u.face = angleOf(t.x - u.x, t.z - u.z);
      if (u.atkCd <= 0 && u.castLock <= 0 && !u.dash) {
        const interval = 1 / u.stats.as;
        u.atkCd = interval;
        u.windup = Math.min(0.3, interval * 0.3);
        u.windTarget = t;
        u.animAttack = 0.0001;
        u.attackSeq = (u.attackSeq || 0) + 1;
        if (u.kind === 'hero' && u.recall > 0) u.recall = 0;
      }
    }
  }

  resolveAttack(u, t) {
    if (!t || !t.alive || !u.alive) return;
    let dmg = u.stats.atk;
    let crit = false;
    if (u.kind === 'hero' && this.rng() < u.stats.crit) { dmg *= 1.75; crit = true; }
    if (u.kind === 'tower' || u.kind === 'nexus') {
      if (t.kind === 'hero') {
        u.ramp = u.lastShot === t ? Math.min((u.ramp || 0) + this.balance.tower.rampPerShot, 1.5) : 0;
        dmg *= 1 + u.ramp;
      } else if (t.kind === 'minion') dmg = t.stats.hp * (t.minionType === 'siege' ? 0.22 : 0.45);
      u.lastShot = t;
    }
    if (u.kind === 'minion' && t.kind === 'hero') dmg *= 0.75;
    if (u.kind === 'minion' && t.kind === 'tower') dmg *= u.minionType === 'siege' ? 2.2 : 1.1;
    const apply = () => {
      if (!t.alive) return;
      const extra = u.kind === 'hero' ? onBasicAttackHit(this, u, t, dmg) : { dmg, dtype: u.dtype };
      this.damage(u, t, extra.dmg, extra.dtype || 'phys', { attack: true, crit });
      if (extra.after) extra.after();
    };
    if (u.melee) {
      apply();
      this.vfx('hit', { x: t.x, z: t.z, color: u.kind === 'hero' ? (u.def.colors.accent) : '#ffffff', small: u.kind !== 'hero' });
    } else {
      const speed = u.kind === 'tower' || u.kind === 'nexus' ? 28 : 24;
      this.projectiles.push(new Projectile({ x: u.x, z: u.z, y: u.kind === 'tower' ? 5 : u.kind === 'nexus' ? 6 : 1.3, homing: t, speed, team: u.team, src: u, visual: u.projectile || 'bolt',
        color: u.kind === 'hero' ? u.def.colors.accent : u.team === 0 ? '#5ab4ff' : '#ff5a5a', onHit: apply }));
    }
    this.emit('attack', { unit: u, target: t });
  }

  updateMovement(u, dt) {
    if (u.static) return;
    if (u.dash) {
      const d = u.dash;
      const step = Math.min(d.speed * dt, d.remaining);
      const nx = u.x + d.dx * step, nz = u.z + d.dz * step;
      if (!d.ignoreWalls && this.nav.isBlocked(nx, nz)) { this.endDash(u); return; }
      u.x = nx; u.z = nz; d.remaining -= step;
      u.face = angleOf(d.dx, d.dz);
      if (d.onStep) d.onStep(u);
      if (d.remaining <= 0.01) this.endDash(u);
      u.moving = true;
      return;
    }
    u.moving = false;
    if (u.rooted || u.castLock > 0 || u.windup > 0) return;
    if (u.kind === 'hero' && u.recall > 0) return;
    // chase target if out of range
    let tx, tz;
    const t = u.target;
    if (t && t.alive) {
      const range = u.stats.range + u.radius + t.radius;
      const d = dist(u.x, u.z, t.x, t.z);
      if (d > range * 0.95) {
        if (u.kind === 'hero' || u.kind === 'monster') {
          if (!u.chaseRepath || this.time > u.chaseRepath) { this.moveTo(u, t.x, t.z); u.chaseRepath = this.time + 0.4; }
        } else { tx = t.x; tz = t.z; }
      } else { u.path = null; return; }
    }
    if (tx === undefined && u.path && u.path.length) {
      const wp = u.path[0];
      if (dist(u.x, u.z, wp.x, wp.z) < 0.35) { u.path.shift(); if (!u.path.length) { u.goal = null; return; } }
      tx = u.path[0].x; tz = u.path[0].z;
    }
    if (tx === undefined && u.moveDir) { tx = u.x + u.moveDir.x * 3; tz = u.z + u.moveDir.z * 3; }
    if (tx === undefined) return;
    const dx = tx - u.x, dz = tz - u.z;
    const L = Math.sqrt(dx * dx + dz * dz);
    if (L < 0.01) return;
    const sp = Math.min(L, u.stats.ms * u.slowMult() * dt);
    let nx = u.x + (dx / L) * sp, nz = u.z + (dz / L) * sp;
    let fx = dx / L, fz = dz / L;
    if (this.nav.isBlocked(nx, nz)) {
      // steer around: try rotated directions, prefer remembered side
      let moved = false;
      const side = u.avoidSide || 1;
      for (const a of [0.7 * side, -0.7 * side, 1.4 * side, -1.4 * side, 2.0 * side]) {
        const c = Math.cos(a), s = Math.sin(a);
        const rx = fx * c - fz * s, rz = fx * s + fz * c;
        const tx2 = u.x + rx * sp, tz2 = u.z + rz * sp;
        if (!this.nav.isBlocked(tx2, tz2)) { nx = tx2; nz = tz2; fx = rx; fz = rz; moved = true; u.avoidSide = Math.sign(a); break; }
      }
      if (!moved) {
        u.stuckT = (u.stuckT || 0) + dt;
        if (u.stuckT > 0.5) {
          u.stuckT = 0;
          if (u.goal) u.path = this.nav.findPath(u.x, u.z, u.goal.x, u.goal.z);
          const p = this.nav.nearestOpen(this.nav.toCell(u.x), this.nav.toCell(u.z));
          u.x = this.nav.toWorld(p[0]); u.z = this.nav.toWorld(p[1]);
        }
        return;
      }
    }
    u.stuckT = 0;
    u.x = nx; u.z = nz;
    u.face = angleOf(fx, fz);
    u.moving = true;
  }

  endDash(u) {
    const d = u.dash;
    u.dash = null;
    if (d && d.onEnd) d.onEnd(u);
  }

  separate() {
    // soft collision using spatial hash
    const cell = 4;
    const grid = new Map();
    const movers = [];
    for (const u of this.units) {
      if (!u.alive) continue;
      const key = ((u.x / cell) | 0) * 1000 + ((u.z / cell) | 0);
      let arr = grid.get(key);
      if (!arr) grid.set(key, (arr = []));
      arr.push(u);
      if (!u.static) movers.push(u);
    }
    for (const u of movers) {
      if (u.dash) continue;
      const cx = (u.x / cell) | 0, cz = (u.z / cell) | 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const arr = grid.get((cx + i) * 1000 + (cz + j));
          if (!arr) continue;
          for (const o of arr) {
            if (o === u) continue;
            const r = (u.radius + o.radius) * (o.static ? 1 : 0.8);
            const dx = u.x - o.x, dz = u.z - o.z;
            const d2 = dx * dx + dz * dz;
            if (d2 >= r * r || d2 < 1e-6) continue;
            const d = Math.sqrt(d2);
            const push = (r - d) * (o.static ? 1 : 0.35);
            const nx = u.x + (dx / d) * push, nz = u.z + (dz / d) * push;
            if (!this.nav.isBlocked(nx, nz)) { u.x = nx; u.z = nz; }
          }
        }
    }
  }

  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.px = p.x; p.pz = p.z;
      if (p.homing) {
        const t = p.homing;
        if (!t.alive) { p.alive = false; continue; }
        const dx = t.x - p.x, dz = t.z - p.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        const step = p.speed * dt;
        if (d <= step + t.radius * 0.5) { p.alive = false; p.onHit && p.onHit(t); continue; }
        p.x += (dx / d) * step; p.z += (dz / d) * step;
        p.dx = dx / d; p.dz = dz / d;
        continue;
      }
      const step = p.speed * dt;
      p.x += p.dx * step; p.z += p.dz * step;
      p.traveled += step;
      // collision against enemies
      for (const u of this.units) {
        if (!u.alive || u.team === p.team || p.hit.has(u.id)) continue;
        if (p.heroesOnly && u.kind !== 'hero') continue;
        if (u.kind === 'tower' || u.kind === 'nexus') continue;
        if (u.untargetable || (u.kind === 'hero' && u.respawnTimer > 0)) continue;
        const rr = p.width + u.radius;
        if (dist2(p.x, p.z, u.x, u.z) < rr * rr) {
          p.hit.add(u.id);
          p.onHit && p.onHit(u, p);
          if (!p.pierce) { p.alive = false; break; }
        }
      }
      if (p.alive && p.traveled >= p.range) { p.alive = false; p.onExpire && p.onExpire(p); }
    }
  }

  updateFountains(dt) {
    const F = this.balance.fountain;
    for (const b of BASES) {
      for (const h of this.heroes) {
        if (!h.alive) continue;
        const d = dist(h.x, h.z, b.fountain[0], b.fountain[1]);
        if (d > F.radius) continue;
        if (h.team === b.team) {
          h.hp = Math.min(h.stats.hp, h.hp + h.stats.hp * F.healPerSec * dt);
          h.mana = Math.min(h.stats.mana, h.mana + h.stats.mana * F.healPerSec * dt);
        } else {
          this.damage(null, h, F.laserDps * dt, 'true');
          if (this.rng() < dt * 4) this.vfx('laser', { x: b.fountain[0], z: b.fountain[1], tx: h.x, tz: h.z, color: b.team === 0 ? '#5ab4ff' : '#ff5a5a' });
        }
      }
    }
  }

  // Vision: is unit u seen by team? (allied units/structures within sight radius)
  visibleTo(u, team) {
    if (u.team === team || u.kind === 'tower' || u.kind === 'nexus') return true;
    if (u.untargetable) return false;
    for (const o of this.units) {
      if (!o.alive || o.team !== team) continue;
      const r = o.kind === 'tower' || o.kind === 'nexus' ? 15 : o.kind === 'hero' ? 14 : 9;
      if (dist2(o.x, o.z, u.x, u.z) < r * r) return true;
    }
    return false;
  }
  updateVision(team) {
    if (this.time - (this._visT ?? -1) < 0.2) return;
    this._visT = this.time;
    for (const u of this.units) u.seen = this.visibleTo(u, team);
  }

  // Convenience for UI
  teamHeroes(team) { return this.heroes.filter((h) => h.team === team); }
}

export { TEAM_BLUE, TEAM_RED, TEAM_NEUTRAL };
