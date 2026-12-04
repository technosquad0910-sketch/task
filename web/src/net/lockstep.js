// Client side of the lockstep protocol (pure JS: runs in the browser and in Node tests).
// The server sends { k: tick, c: [[humanIndex, command], ...] } for every tick;
// we apply exactly those commands, then advance the simulation one fixed step.
import { Game } from '../core/game.js';

export class Lockstep {
  constructor(data, start, { onHash } = {}) {
    this.data = data;
    this.start = start;
    this.onHash = onHash || (() => {});
    this.queue = [];
    this.lastQueued = 0;
    this.game = this.makeGame();
  }

  makeGame() {
    const s = this.start, d = this.data;
    const g = new Game({ heroesData: d.heroesData, itemsData: d.itemsData, balance: d.balance, blueHeroes: s.blue, redHeroes: s.red,
      humans: s.humans, seed: s.seed, difficulty: s.difficulty, local: s.local });
    g.net = true;
    g.humans.forEach((h, i) => { h.playerName = s.humans[i].name; });
    return g;
  }

  push(k, cmds) {
    if (k <= this.lastQueued) return; // already covered by a replay
    this.lastQueued = k;
    this.queue.push([k, cmds]);
  }
  get backlog() { return this.queue.length; }

  applyTick(g, k, cmds) {
    for (const [hi, c] of cmds) {
      if (hi < 0) { if (c.t === 'end') g.forceEnd(c.w); continue; }
      g.applyCommand(g.humans[hi], c);
    }
    g.update(Game.STEP);
    if (g.tick !== k && !g.over) console.warn(`[lockstep] tick mismatch local=${g.tick} server=${k}`);
  }

  stepOne() {
    const [k, cmds] = this.queue.shift();
    this.applyTick(this.game, k, cmds);
    if (k % 30 === 0) this.onHash(k, this.game.stateHash());
    return k;
  }

  // Rebuild the match from the server's command log (reconnect / desync recovery).
  // Runs in chunks so the page stays responsive; returns the new Game.
  async replay(log, upto, onProgress) {
    const g = this.makeGame();
    const byTick = new Map(log.map(([k, c]) => [k, c]));
    for (let k = 1; k <= upto; k++) {
      this.applyTick(g, k, byTick.get(k) || []);
      if (k % 600 === 0) { onProgress?.(k / upto); await new Promise((r) => setTimeout(r, 0)); }
    }
    this.game = g;
    this.queue = this.queue.filter(([k]) => k > upto);
    this.lastQueued = Math.max(this.lastQueued, upto);
    return g;
  }
}
