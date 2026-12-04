// Core entity types. Pure gameplay state — rendering reads these, never writes.
import { clamp, levelValue } from './util.js';

let NEXT_ID = 1;
export function resetIds() { NEXT_ID = 1; }
// Each Game keeps its own id counter so several matches can run in one process (server).
export function getNextId() { return NEXT_ID; }
export function setNextId(v) { NEXT_ID = v; }

export const TEAM_BLUE = 0, TEAM_RED = 1, TEAM_NEUTRAL = 2;

export class Unit {
  constructor(o) {
    this.id = NEXT_ID++;
    this.kind = o.kind; // hero | minion | tower | nexus | monster
    this.team = o.team;
    this.x = o.x; this.z = o.z;
    this.px = o.x; this.pz = o.z; // previous step position (render interpolation)
    this.y = 0; // vertical offset (airborne)
    this.face = o.face ?? 0;
    this.radius = o.radius ?? 0.8;
    this.base = { hp: 1000, mana: 0, atk: 50, mp: 0, armor: 0, mdef: 0, as: 1, range: 2, ms: 5, regen: 0, manaRegen: 0, ...o.base };
    this.stats = { ...this.base, crit: 0, cdr: 0, lifesteal: 0, spellvamp: 0, ppen: 0, mpen: 0, reflect: 0, dr: 0 };
    this.hp = this.stats.hp;
    this.mana = this.stats.mana;
    this.alive = true;
    this.buffs = [];
    this.shields = [];
    this.target = null;
    this.atkCd = 0;
    this.windup = 0; // >0 while an attack is winding up
    this.windTarget = null;
    this.animAttack = 0; // render hint: time since last attack began
    this.animCast = 0;
    this.castLock = 0;
    this.moving = false;
    this.dash = null;
    this.static = !!o.static;
    this.dtype = o.dtype || 'phys';
    this.melee = o.melee ?? true;
    this.projectile = o.projectile || null;
    this.lastHitBy = null;
    this.lastDamagedAt = -99;
    this.damagers = new Map(); // heroId -> time (assists)
    this.invuln = false;
    this.goldValue = o.gold ?? 0;
    this.xpValue = o.xp ?? 0;
    this.deathTime = 0;
  }

  get hpPct() { return this.hp / this.stats.hp; }

  hasFlag(f) {
    for (const b of this.buffs) if (b[f]) return true;
    return false;
  }
  get stunned() { return this.hasFlag('stun'); }
  get rooted() { return this.hasFlag('root') || this.stunned; }
  get silenced() { return this.hasFlag('silence') || this.stunned; }
  get untargetable() { return this.hasFlag('stealth'); }
  get ccImmune() { return this.hasFlag('ccImmune'); }
  get airborne() { return this.hasFlag('airborne'); }

  slowMult() {
    let s = 0;
    for (const b of this.buffs) if (b.slow) s = Math.max(s, b.slow);
    return 1 - s;
  }

  addBuff(b) {
    if ((b.stun || b.root || b.slow || b.taunt || b.airborne) && this.ccImmune) return null;
    if (b.id) {
      const ex = this.buffs.find((x) => x.id === b.id);
      if (ex) { Object.assign(ex, b, { t: 0 }); return ex; }
    }
    const buff = { t: 0, dur: 1, ...b };
    this.buffs.push(buff);
    this.statsDirty = true;
    return buff;
  }
  removeBuff(id) {
    this.buffs = this.buffs.filter((b) => b.id !== id);
    this.statsDirty = true;
  }
  cleanse() {
    this.buffs = this.buffs.filter((b) => !(b.stun || b.root || b.slow || b.taunt || b.airborne || b.silence));
  }

  addShield(amount, dur) { this.shields.push({ amount, t: dur }); }
  get shieldTotal() { let s = 0; for (const x of this.shields) s += x.amount; return s; }

  // base + growth + items + buffs
  recomputeStats() {
    const s = { ...this.base, crit: 0, cdr: 0, lifesteal: 0, spellvamp: 0, ppen: 0, mpen: 0, reflect: 0, dr: 0, asBonus: 0, msBonus: 0, atkMult: 0 };
    this.applyExtraStats(s);
    for (const b of this.buffs) {
      if (!b.stats) continue;
      for (const k in b.stats) s[k] = (s[k] || 0) + b.stats[k];
    }
    s.atk *= 1 + s.atkMult;
    s.as = s.as * (1 + s.asBonus);
    s.as = clamp(s.as, 0.2, 2.8);
    s.ms = (s.ms + 0) * (1 + s.msBonus);
    s.cdr = clamp(s.cdr, 0, 0.45);
    s.crit = clamp(s.crit, 0, 1);
    const hpRatio = this.stats ? this.hp / Math.max(1, this.stats.hp) : 1;
    const oldMax = this.stats ? this.stats.hp : s.hp;
    this.stats = s;
    if (oldMax !== s.hp && this.alive) this.hp = clamp(hpRatio * s.hp, 1, s.hp);
    this.mana = Math.min(this.mana, s.mana);
    this.statsDirty = false;
  }
  applyExtraStats() {}
}

export class Hero extends Unit {
  constructor(def, team, x, z, game) {
    const st = def.stats;
    super({
      kind: 'hero', team, x, z, radius: 0.85, melee: def.melee, dtype: def.dtype, projectile: def.projectile,
      base: { hp: st.hp, mana: st.mana, atk: st.atk, mp: st.mp, armor: st.armor, mdef: st.mdef, as: st.as, range: st.range, ms: st.ms, regen: st.regen, manaRegen: st.manaRegen },
    });
    this.def = def;
    this.heroId = def.id;
    this.name = def.name;
    this.role = def.role;
    this.level = 1;
    this.xp = 0;
    this.gold = game.balance.startGold;
    this.goldEarned = this.gold;
    this.items = [];
    this.skillLv = [0, 0, 0];
    this.skillPoints = 1;
    this.cds = [0, 0, 0];
    this.spellCd = 0;
    this.battleSpell = 'flash';
    this.kills = 0; this.deaths = 0; this.assists = 0; this.cs = 0; this.dmgDealt = 0;
    this.streak = 0;
    this.respawnTimer = 0;
    this.recall = 0; // >0 while channelling recall
    this.passive = { stacks: 0, counter: 0, ready: false, noDmgTime: 0 };
    this.isPlayer = false;
    this.ai = null;
    this.game = game;
    this.recomputeStats();
    this.hp = this.stats.hp; this.mana = this.stats.mana;
  }
  applyExtraStats(s) {
    const st = this.def.stats, L = this.level - 1;
    s.hp = st.hp + st.hpGrow * L;
    s.mana = st.mana + st.manaGrow * L;
    s.atk = st.atk + st.atkGrow * L;
    s.armor = st.armor + st.armorGrow * L;
    s.mdef = st.mdef + st.mdefGrow * L;
    s.as = st.as + st.asGrow * L;
    s.regen = st.regen + L * 0.6;
    s.manaRegen = st.manaRegen + L * 0.3;
    let msFlat = 0, asB = 0;
    for (const id of this.items) {
      const it = this.game.itemsById[id];
      for (const k in it.stats) {
        if (k === 'ms') msFlat += it.stats[k];
        else if (k === 'as') asB += it.stats[k];
        else s[k] = (s[k] || 0) + it.stats[k];
      }
    }
    s.ms = st.ms + msFlat;
    s.asBonus = asB;
    // Thorne passive: Iron Skin
    if (this.heroId === 'thorne' && this.stats) {
      const miss = Math.floor((1 - this.hp / this.stats.hp) * 10);
      s.armor += miss * 4; s.mdef += miss * 4;
    }
  }
  abilityDef(i) { return this.def.abilities[i]; }
  maxSkillLevel(i) { return i === 2 ? 3 : 5; }
  canLevelSkill(i) {
    if (this.skillPoints <= 0) return false;
    const lv = this.skillLv[i];
    if (lv >= this.maxSkillLevel(i)) return false;
    if (i === 2) {
      const req = this.game.balance.ultLevels[lv];
      return this.level >= req;
    }
    // basic skills: level cap ~ ceil(level/2)
    return lv < Math.ceil(this.level / 2);
  }
  levelSkill(i) {
    if (!this.canLevelSkill(i)) return false;
    this.skillLv[i]++;
    this.skillPoints--;
    this.game.emit('skillUp', { unit: this, index: i });
    return true;
  }
  manaCost(i) { return levelValue(this.abilityDef(i).mana, this.skillLv[i]); }
}

export class Projectile {
  constructor(o) {
    Object.assign(this, { alive: true, traveled: 0, hit: new Set(), pierce: false, heroesOnly: false, homing: null, width: 0.5 }, o);
    this.id = NEXT_ID++;
    this.px = this.x; this.pz = this.z;
  }
}
