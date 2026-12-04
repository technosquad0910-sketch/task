// Lockstep precondition: two Games with the same seed, picks and command stream
// must stay bit-identical. Also checks two matches interleaved in one process
// (as the server runs them) do not disturb each other.
import fs from 'node:fs';
import { Game } from '../src/core/game.js';
const D = (f) => JSON.parse(fs.readFileSync(new URL('../../data/' + f, import.meta.url)));
const data = { heroesData: D('heroes.json'), itemsData: D('items.json'), balance: D('balance.json') };
const blue = ['kaelen', 'lyra', 'thorne', 'vex', 'seren'], red = ['mira', 'grak', 'nyx', 'bram', 'ryn'];
const humans = [{ team: 0, heroId: 'lyra', spell: 'flash' }, { team: 1, heroId: 'nyx', spell: 'heal' }];
const mk = (seed) => new Game({ ...data, blueHeroes: blue, redHeroes: red, humans, seed, local: null });
const A = mk(42), B = mk(42), C = mk(7);
// scripted human inputs (both humans) keyed by tick
const script = (g, tick) => {
  const out = [];
  if (tick % 90 === 1) out.push([0, { t: 'go', x: -20 + (tick % 7), z: 10 }]);
  if (tick % 150 === 5) out.push([1, { t: 'mv', x: 0.6, z: -0.8 }]);
  if (tick % 200 === 9) out.push([0, { t: 'lvl', i: (tick / 200 | 0) % 3 }], [1, { t: 'lvl', i: 0 }]);
  if (tick % 120 === 13) out.push([0, { t: 'cast', i: 0, x: -10, z: 0 }], [1, { t: 'cast', i: 0 }]);
  if (tick === 3000) out.push([0, { t: 'auto', on: true }], [1, { t: 'auto', on: true }], [0, { t: 'autoskill', on: true }], [1, { t: 'autoskill', on: true }]);
  return out;
};
const MAX = 30 * 60 * 25; // 25 min
let diverged = -1;
for (let tick = 1; tick <= MAX && !A.over; tick++) {
  for (const g of [A, B, C]) {
    for (const [slot, c] of script(g, tick)) g.applyCommand(g.humans[slot], c);
    g.update(Game.STEP);
  }
  if (tick % 30 === 0 && A.stateHash() !== B.stateHash()) { diverged = tick; break; }
}
console.log(`ticks=${A.tick} over=${A.over} winner=${A.winner} hashA=${A.stateHash()} hashB=${B.stateHash()} C=${C.stateHash()}`);
if (diverged >= 0 || A.stateHash() !== B.stateHash() || A.winner !== B.winner) { console.log('DETERMINISM FAIL at tick', diverged); process.exit(1); }
console.log('DETERMINISM PASS');
