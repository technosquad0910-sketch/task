import fs from 'node:fs';
import { Game } from '../src/core/game.js';
const D = (f) => JSON.parse(fs.readFileSync(new URL('../../data/' + f, import.meta.url)));
const heroesData = D('heroes.json'), itemsData = D('items.json'), balance = D('balance.json');
const blue = ['thorne','vex','lyra','kaelen','mira'], red=['bram','ryn','seren','grak','nyx'];
const g = new Game({ heroesData, itemsData, balance, blueHeroes: blue, redHeroes: red, playerHero: blue[0] });
g.player.autoPilot = true;
const last = new Map();
let t=0;
while (g.time < 300) {
  g.update(Game.STEP);
  if (g.time - t > 10) { t = g.time;
    for (const h of g.heroes) { const p = last.get(h); 
      if (p && h.alive && Math.hypot(p[0]-h.x,p[1]-h.z) < 1 && !h.target) console.log(g.time.toFixed(0), 'STILL', h.heroId, h.lane, h.x.toFixed(1), h.z.toFixed(1), h.ai.mode, 'hp', h.hpPct.toFixed(2), 'goal', JSON.stringify(h.goal), 'recall', h.recall.toFixed(1));
      last.set(h,[h.x,h.z]); }
  }
}
