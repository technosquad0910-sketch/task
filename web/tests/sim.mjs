// Headless full-match simulation: verifies the core runs without a renderer
// and that an AI-vs-AI match reaches a victory condition.
import fs from 'node:fs';
import { Game } from '../src/core/game.js';
const D = (f) => JSON.parse(fs.readFileSync(new URL('../../data/' + f, import.meta.url)));
const heroesData = D('heroes.json'), itemsData = D('items.json'), balance = D('balance.json');
const ids = heroesData.heroes.map((h) => h.id);
const seedArg = Number(process.argv[2] || 1);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = shuffle(ids);
const blue = pool.slice(0, 5), red = pool.slice(5, 10);
const g = new Game({ heroesData, itemsData, balance, blueHeroes: blue, redHeroes: red, playerHero: blue[0], difficulty: process.argv[3] || 'normal' });
g.player.autoPilot = true; g.player.autoSkill = true;
let kills = 0; g.on('heroKill', () => kills++);
let towers = 0; g.on('death', (e) => { if (e.unit.kind === 'tower') towers++; });
const t0 = Date.now();
const maxT = 40 * 60;
let lastLog = 0;
while (!g.over && g.time < maxT) {
  g.update(Game.STEP);
  if (g.time - lastLog > 120) {
    lastLog = g.time;
    const tw = [0, 1].map((t) => g.towers.filter((x) => x.team === t && x.alive).length);
    const lv = g.heroes.map((h) => h.level).join(',');
    console.log(`t=${(g.time / 60).toFixed(1)}m units=${g.units.length} kills=${g.kills} towers(b/r)=${tw} lv=${lv} gold=${g.heroes.map((h) => h.items.length).join('')}`);
  }
}
console.log('blue', blue.join(','), 'red', red.join(','));
console.log(`RESULT over=${g.over} winner=${g.winner} time=${(g.time / 60).toFixed(1)}min kills=${g.kills} towersDown=${towers} wall=${((Date.now() - t0) / 1000).toFixed(1)}s`);
for (const h of g.heroes) console.log(h.team, h.heroId.padEnd(7), 'L' + h.level, `${h.kills}/${h.deaths}/${h.assists}`, 'cs', h.cs, 'items', h.items.length, 'gold', Math.round(h.goldEarned));
