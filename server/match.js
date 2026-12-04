// One online match: draft → loading → live lockstep → results.
//
// Netcode: deterministic lockstep with an authoritative server simulation.
// Every client runs the same core Game (seeded RNG, fixed 30 Hz step). The server
// collects player commands, stamps them with the tick they apply to, runs its own
// copy of the simulation and broadcasts { tick, commands } every step. Clients
// report a state hash every second; a client whose hash differs (or who
// reconnects) is sent the full command log and re-simulates from the start.
// The server's simulation decides the result, so a modified client cannot win
// by editing its local state.
import crypto from 'node:crypto';
import { Game } from '../web/src/core/game.js';

const STEP = Game.STEP;
const CMD_TYPES = new Set(['mv', 'go', 'atk', 'cast', 'spell', 'recall', 'buy', 'sell', 'lvl', 'auto', 'autoskill']);
const MAX_TICKS = 30 * 60 * 50; // 50 minutes hard cap
const ROLE_ORDER = ['Marksman', 'Mage', 'Tank', 'Fighter', 'Assassin', 'Support'];

const fin = (v, lim = 1e4) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, Math.round(v * 1000) / 1000)) : undefined);

// Whitelist + normalise a command coming from a client.
export function sanitizeCommand(c) {
  if (!c || typeof c !== 'object' || !CMD_TYPES.has(c.t)) return null;
  const o = { t: c.t };
  switch (c.t) {
    case 'mv': case 'go': o.x = fin(c.x, 200) ?? 0; o.z = fin(c.z, 200) ?? 0; break;
    case 'atk': if (!Number.isInteger(c.id)) return null; o.id = c.id; break;
    case 'cast':
      o.i = Math.max(0, Math.min(2, c.i | 0));
      if (Number.isInteger(c.u)) o.u = c.u;
      else if (fin(c.x, 200) !== undefined && fin(c.z, 200) !== undefined) { o.x = fin(c.x, 200); o.z = fin(c.z, 200); }
      break;
    case 'spell': if (fin(c.dx, 10) !== undefined && fin(c.dz, 10) !== undefined) { o.dx = fin(c.dx, 10); o.dz = fin(c.dz, 10); } break;
    case 'buy': if (typeof c.id !== 'string' || c.id.length > 40) return null; o.id = c.id; break;
    case 'sell': case 'lvl': o.i = Math.max(0, Math.min(5, c.i | 0)); break;
    case 'auto': case 'autoskill': o.on = !!c.on; break;
  }
  return o;
}

export class Match {
  constructor(server, { mode, entries, opts }) {
    this.server = server;
    this.id = crypto.randomBytes(6).toString('hex');
    this.mode = mode;
    this.opts = opts;
    this.heroesData = server.data.heroesData;
    this.phase = 'draft';
    this.created = Date.now();
    this.slots = [];
    // balance humans across teams by MMR (snake order A B B A A B ...)
    const humans = entries.slice().sort((a, b) => b.user.mmr - a.user.mmr);
    const teams = [[], []];
    humans.forEach((e, i) => { const t = [0, 1, 1, 0][i % 4]; (teams[t].length < 5 ? teams[t] : teams[1 - t]).push(e); });
    for (const t of [0, 1]) {
      for (let i = 0; i < 5; i++) {
        const e = teams[t][i];
        this.slots.push(e
          ? { team: t, bot: false, user: e.user, key: e.user.name.toLowerCase(), name: e.user.name, conn: e.conn, connected: true, hero: null, spell: 'flash', locked: false, ready: false, bucket: 60, vote: 0 }
          : { team: t, bot: true, name: 'Bot', hero: null, locked: true, connected: false });
      }
    }
    for (const s of this.slots) if (!s.bot) { s.conn.match = this; server.activeMatch.set(s.key, this); }
    this.draftEnds = Date.now() + opts.draftSecs * 1000;
    this.broadcastDraft();
  }

  get humans() { return this.slots.filter((s) => !s.bot); }
  send(slot, msg) { if (slot.conn && slot.connected) slot.conn.send(msg); }
  broadcast(msg) { const str = JSON.stringify(msg); for (const s of this.humans) if (s.connected && s.conn) s.conn.sendRaw(str); }

  // ---------------------------------------------------------------- draft
  draftView(forSlot) {
    return { op: 'draft', matchId: this.id, mode: this.mode, endsIn: Math.max(0, this.draftEnds - Date.now()),
      you: this.slots.indexOf(forSlot),
      slots: this.slots.map((s) => ({ team: s.team, name: s.bot ? 'Bot' : s.name, bot: s.bot, hero: s.hero, locked: s.locked,
        rank: s.bot ? null : this.server.auth.publicUser(s.user).rank })) };
  }
  broadcastDraft() { for (const s of this.humans) this.send(s, this.draftView(s)); }

  pick(slot, hero, spell, lock) {
    if (this.phase !== 'draft' || slot.locked) return;
    if (hero !== undefined) {
      if (!this.heroesData.heroes.some((h) => h.id === hero)) return;
      if (this.slots.some((s) => s !== slot && s.hero === hero)) return; // each legend once per match
      slot.hero = hero;
    }
    if (spell === 'flash' || spell === 'heal') slot.spell = spell;
    if (lock && slot.hero) slot.locked = true;
    this.broadcastDraft();
    if (this.humans.every((s) => s.locked || !s.connected)) this.finishDraft();
  }

  finishDraft() {
    if (this.phase !== 'draft') return;
    const all = this.heroesData.heroes;
    const taken = new Set(this.slots.map((s) => s.hero).filter(Boolean));
    const free = () => all.filter((h) => !taken.has(h.id));
    for (const s of this.humans) if (!s.hero) { const f = free(); s.hero = f[crypto.randomInt(f.length)].id; taken.add(s.hero); }
    for (const s of this.humans) s.locked = true;
    // bots fill missing roles for their team
    for (const t of [0, 1]) {
      const team = this.slots.filter((s) => s.team === t);
      for (const s of team.filter((x) => x.bot)) {
        const have = new Set(team.filter((x) => x.hero).map((x) => all.find((h) => h.id === x.hero).role));
        const f = free();
        const want = ROLE_ORDER.find((r) => !have.has(r) && f.some((h) => h.role === r));
        const pool = want ? f.filter((h) => h.role === want) : f;
        s.hero = pool[crypto.randomInt(pool.length)].id;
        s.name = all.find((h) => h.id === s.hero).name.split(' ')[0] + ' (AI)';
        taken.add(s.hero);
      }
    }
    this.startLoading();
  }

  // ---------------------------------------------------------------- loading / live
  startConfig() {
    const humans = this.humans;
    const avg = humans.reduce((a, s) => a + s.user.mmr, 0) / Math.max(1, humans.length);
    this.difficulty ??= this.mode === 'ranked' ? (avg >= 1250 ? 'hard' : 'normal') : 'normal';
    this.seed ??= crypto.randomInt(2 ** 31);
    return {
      matchId: this.id, mode: this.mode, seed: this.seed, difficulty: this.difficulty,
      blue: this.slots.filter((s) => s.team === 0).map((s) => s.hero),
      red: this.slots.filter((s) => s.team === 1).map((s) => s.hero),
      humans: humans.map((s) => ({ team: s.team, heroId: s.hero, spell: s.spell, name: s.name })),
      names: this.slots.map((s) => s.name),
    };
  }

  startLoading() {
    this.phase = 'loading';
    this.cfg = this.startConfig();
    const d = this.server.data;
    this.sim = new Game({ heroesData: d.heroesData, itemsData: d.itemsData, balance: d.balance, blueHeroes: this.cfg.blue, redHeroes: this.cfg.red,
      humans: this.cfg.humans, seed: this.cfg.seed, difficulty: this.cfg.difficulty, local: null });
    this.log = []; // [[tick, cmds]] for ticks that had commands
    this.hashes = new Map();
    this.pending = [];
    this.loadEnds = Date.now() + this.opts.loadSecs * 1000;
    this.humans.forEach((s, i) => this.send(s, { op: 'start', ...this.cfg, local: i }));
  }

  ready(slot) {
    slot.ready = true;
    if (this.phase === 'loading' && this.humans.every((s) => s.ready || !s.connected)) this.goLive();
  }

  goLive() {
    if (this.phase !== 'loading') return;
    this.phase = 'live';
    this.t0 = performance.now();
    this.broadcast({ op: 'go' });
  }

  command(slot, raw) {
    if (process.env.LOE_DEBUG) console.log('[cmd]', slot.name, JSON.stringify(raw), this.phase, slot.connected, slot.bucket);
    if (this.phase !== 'live' || !slot.connected) return;
    // token bucket: ~30 commands/s sustained, bursts of 60
    if (slot.bucket < 1) return;
    slot.bucket -= 1;
    const c = sanitizeCommand(raw);
    if (c) this.pending.push([this.humans.indexOf(slot), c]);
  }

  step() {
    const cmds = this.pending; this.pending = [];
    for (const [hi, c] of cmds) {
      if (hi < 0) { if (c.t === 'end') this.sim.forceEnd(c.w); continue; }
      if (this.sim.applyCommand(this.sim.humans[hi], c) && c.t === 'surrender') this.endReason = 'surrender';
    }
    this.sim.update(STEP);
    const k = this.sim.tick;
    if (cmds.length) this.log.push([k, cmds]);
    if (k % 30 === 0) {
      this.hashes.set(k, this.sim.stateHash());
      if (this.hashes.size > 1200) this.hashes.delete(this.hashes.keys().next().value);
      for (const s of this.humans) s.bucket = Math.min(60, s.bucket + 30);
    }
    this.broadcast({ op: 't', k, c: cmds });
    if (k >= MAX_TICKS && !this.sim.over) {
      // time limit: the team whose crystal has more health wins
      const n = this.sim.nexus;
      this.pending.push([-1, { t: 'end', w: n[0].hp >= n[1].hp ? 0 : 1 }]);
    }
    if (this.sim.over) this.finish(this.endReason || (k >= MAX_TICKS ? 'time limit' : 'nexus'));
  }

  // Called by the server loop ~every 16 ms; keeps real time with catch-up.
  advance(now) {
    if (this.phase === 'draft' && Date.now() >= this.draftEnds) this.finishDraft();
    else if (this.phase === 'loading' && Date.now() >= this.loadEnds) this.goLive();
    if (this.phase !== 'live') return;
    if (this.humans.some((s) => s.connected)) this.emptySince = 0;
    else if (!this.emptySince) this.emptySince = Date.now();
    else if (Date.now() - this.emptySince > 120000) { this.abort('everyone left'); return; }
    const due = Math.floor((now - this.t0) / (STEP * 1000) * (this.opts.speed || 1));
    let n = 0;
    while (this.sim.tick < due && n++ < 8 && this.phase === 'live') this.step();
    if (n >= 8) this.t0 = now - this.sim.tick * STEP * 1000 / (this.opts.speed || 1); // overloaded: slow down rather than spiral
  }

  hash(slot, k, h) {
    if (this.phase !== 'live' || !this.hashes.has(k)) return;
    if (this.hashes.get(k) === h >>> 0) return;
    slot.desyncs = (slot.desyncs || 0) + 1;
    console.warn(`[match ${this.id}] desync ${slot.name} at tick ${k} (#${slot.desyncs})`);
    if (slot.desyncs <= 3) this.sendReplay(slot, 'desync');
  }

  sendReplay(slot, reason) {
    this.send(slot, { op: 'start', ...this.cfg, local: this.humans.indexOf(slot), resume: true });
    this.send(slot, { op: 'replay', reason, upto: this.sim.tick, log: this.log, live: this.phase === 'live' });
  }

  // ---------------------------------------------------------------- connection changes
  disconnected(slot) {
    if (!slot.connected) return;
    slot.connected = false;
    slot.conn = null;
    if (this.phase === 'live') this.pending.push([this.humans.indexOf(slot), { t: 'auto', on: true }]);
    if (this.phase === 'draft') { this.broadcastDraft(); if (this.humans.every((s) => s.locked || !s.connected)) this.finishDraft(); }
    if (this.phase === 'loading' && this.humans.every((s) => s.ready || !s.connected)) this.goLive();
    this.broadcast({ op: 'sys', text: `${slot.name} disconnected — AI takes over.` });
  }

  reconnected(slot, conn) {
    slot.conn = conn; slot.connected = true; conn.match = this;
    if (this.phase === 'draft') { this.broadcastDraft(); return; }
    if (this.phase === 'ended') return;
    this.sendReplay(slot, 'reconnect');
    if (this.phase === 'live') {
      this.pending.push([this.humans.indexOf(slot), { t: 'auto', on: false }]);
      this.broadcast({ op: 'sys', text: `${slot.name} reconnected.` });
    }
  }

  // ---------------------------------------------------------------- chat & surrender
  chat(slot, text) {
    text = String(text || '').replace(/[<>]/g, '').trim().slice(0, 120);
    const now = Date.now();
    if (!text || now - (slot.lastChat || 0) < 1000) return;
    slot.lastChat = now;
    for (const s of this.humans) if (s.team === slot.team) this.send(s, { op: 'chat', from: slot.name, hero: slot.hero, text });
  }

  surrender(slot) {
    if (this.phase !== 'live') return;
    if (this.sim.time < this.opts.surrenderAfter) { this.send(slot, { op: 'sys', text: `Surrender is available after ${Math.round(this.opts.surrenderAfter / 60)} minutes.` }); return; }
    slot.vote = Date.now();
    const team = this.humans.filter((s) => s.team === slot.team && s.connected);
    const yes = team.filter((s) => Date.now() - s.vote < 30000).length;
    for (const s of team) this.send(s, { op: 'sys', text: `Surrender vote: ${yes}/${team.length}` });
    if (yes >= team.length) this.pending.push([this.humans.indexOf(slot), { t: 'surrender' }]);
  }

  // ---------------------------------------------------------------- end
  finish(reason) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const results = this.server.recordResult(this, reason);
    this.broadcast({ op: 'end', winner: this.sim ? this.sim.winner : -1, reason, tick: this.sim?.tick, results });
    for (const s of this.humans) { this.server.activeMatch.delete(s.key); if (s.conn) s.conn.match = null; }
    this.server.removeMatch(this);
  }

  abort(reason) {
    this.phase = 'ended';
    this.broadcast({ op: 'aborted', reason });
    for (const s of this.humans) { this.server.activeMatch.delete(s.key); if (s.conn) s.conn.match = null; }
    this.server.removeMatch(this);
  }
}
