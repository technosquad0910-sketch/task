// Entry point: wires core simulation, renderer, audio, input and UI together.
import { Game } from './core/game.js';
import { GameView } from './render/view.js';
import { AudioManager } from './audio/audio.js';
import { PlayerController } from './input/controls.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import heroes from '../../data/heroes.json';
import items from '../../data/items.json';
import balance from '../../data/balance.json';

const data = { heroes, items, balance };
const settings = Object.assign(
  { quality: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'medium' : 'high', music: 0.45, sfx: 0.8, showFps: false },
  (() => { try { return JSON.parse(localStorage.getItem('loe_settings') || '{}'); } catch { return {}; } })(),
);
settings.save = () => { const { save, ...rest } = settings; void save; try { localStorage.setItem('loe_settings', JSON.stringify(rest)); } catch { /* storage unavailable */ } };

const audio = new AudioManager();
audio.volume.music = settings.music; audio.volume.sfx = settings.sfx;
const canvas = document.getElementById('game');
const menuRoot = document.getElementById('menu');
const hudRoot = document.getElementById('hud');
const labels = document.getElementById('labels');

let session = null;
const menus = new Menus(menuRoot, data, settings, audio, startMatch);

function startMatch(cfg) {
  menuRoot.innerHTML = '';
  document.body.classList.add('in-game');
  const game = new Game({ heroesData: heroes, itemsData: items, balance, blueHeroes: cfg.blue, redHeroes: cfg.red, playerHero: cfg.player, difficulty: cfg.difficulty, playerSpell: cfg.spell });
  const view = new GameView(canvas, game, { quality: settings.quality, labelLayer: labels });
  view.audio = audio;
  audio.init();
  audio.bindGame(game);
  audio.playMusic('music_battle');
  const s = { game, view, paused: false, acc: 0, last: performance.now(), overT: 0, cfg };
  const hud = new HUD(hudRoot, game, {
    view, audio, settings, portrait: cfg.portrait, saveSettings: () => settings.save(),
    onPause: (on) => { s.paused = on; },
    onSurrender: () => { game.over = true; game.winner = 1 - game.player.team; game.emit('gameOver', { winner: game.winner }); },
  });
  const ctl = new PlayerController(game, view, hud);
  setTimeout(() => hud.announce('Welcome to the Eternal Battleground!', 'objective'), 800);
  game.schedule(10, () => game.emit('announce', { text: 'Minions will spawn in 5 seconds', kind: 'objective' }));
  let firstBlood = false;
  game.on('heroKill', (e) => { if (!firstBlood) { firstBlood = true; setTimeout(() => hud.announce(`FIRST BLOOD — ${e.killer?.name || 'Turret'}!`, e.victim.team === game.player.team ? 'bad' : 'good'), 1200); } });
  s.hud = hud; s.ctl = ctl;
  game.on('gameOver', (e) => {
    const loser = game.nexus.find((n) => n.team !== e.winner);
    view.camFree = { x: loser.x, z: loser.z };
    audio.play(e.winner === game.player.team ? 'victory' : 'defeat');
    audio.stopMusic();
  });
  session = s;
  window.__game = game; // debugging / automated tests
  window.__view = view;
  requestAnimationFrame(loop);
}

function endMatch() {
  if (!session) return;
  session.ctl.dispose();
  session.view.dispose();
  hudRoot.innerHTML = '';
  labels.innerHTML = '';
  document.body.classList.remove('in-game');
  session = null;
}

function loop(now) {
  const s = session;
  if (!s) return;
  const dt = Math.min(0.1, (now - s.last) / 1000);
  s.last = now;
  const STEP = Game.STEP;
  if (!s.paused) {
    s.ctl.update(dt);
    s.acc += dt;
    let n = 0;
    while (s.acc >= STEP && n++ < 6) { s.game.update(STEP); s.acc -= STEP; }
    if (n >= 6) s.acc = 0;
  }
  s.view.render(s.paused ? 0 : dt, Math.min(1, s.acc / STEP));
  s.hud.update(dt);
  if (s.game.over) {
    s.overAt ??= now;
    if (now - s.overAt > 3000 && !s.resultsShown) {
      s.resultsShown = true;
      const cfg = s.cfg;
      menus.results(s.game, () => { endMatch(); menus.loading(cfg.blue, cfg.red, () => startMatch(cfg)); }, () => { endMatch(); menus.title(); });
    }
  }
  requestAnimationFrame(loop);
}

addEventListener('resize', () => session && session.view.resize());
// Android WebView / browser back button closes panels
addEventListener('popstate', () => session && session.hud.togglePause(true));
menus.title();
