// Entry point: wires core simulation, renderer, audio, input and UI together.
import { Game } from './core/game.js';
import { GameView } from './render/view.js';
import { AudioManager } from './audio/audio.js';
import { PlayerController } from './input/controls.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { OnlineMenus } from './ui/online.js';
import { Lockstep } from './net/lockstep.js';
import heroes from '../../data/heroes.json';
import items from '../../data/items.json';
import balance from '../../data/balance.json';

const data = { heroes, items, balance, heroesData: heroes, itemsData: items };
const settings = Object.assign(
  { quality: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'medium' : 'high', music: 0.45, sfx: 0.8, voice: 0.9, showFps: false },
  (() => { try { return JSON.parse(localStorage.getItem('loe_settings') || '{}'); } catch { return {}; } })(),
);
settings.save = () => { const { save, ...rest } = settings; void save; try { localStorage.setItem('loe_settings', JSON.stringify(rest)); } catch { /* storage unavailable */ } };

const audio = new AudioManager();
audio.volume.music = settings.music; audio.volume.sfx = settings.sfx; audio.volume.voice = settings.voice;
const canvas = document.getElementById('game');
const menuRoot = document.getElementById('menu');
const hudRoot = document.getElementById('hud');
const labels = document.getElementById('labels');

let session = null;
const menus = new Menus(menuRoot, data, settings, audio, startMatch);
const onlineMenus = new OnlineMenus(menus, { startOnline });
menus.onOnline = () => onlineMenus.enter();

// ---------------------------------------------------------------- offline match vs AI
function startMatch(cfg) {
  const game = new Game({ heroesData: heroes, itemsData: items, balance, blueHeroes: cfg.blue, redHeroes: cfg.red, playerHero: cfg.player, difficulty: cfg.difficulty, playerSpell: cfg.spell });
  buildSession(game, cfg, null);
}

// Shared by offline and online matches: view, HUD, input and audio around a Game.
function buildSession(game, cfg, net) {
  menuRoot.innerHTML = '';
  document.body.classList.add('in-game');
  const view = new GameView(canvas, game, { quality: settings.quality, labelLayer: labels });
  view.audio = audio;
  audio.init();
  audio.bindGame(game);
  audio.playMusic('music_battle');
  const s = { game, view, paused: false, acc: 0, last: performance.now(), overT: 0, cfg, net };
  const hud = new HUD(hudRoot, game, {
    view, audio, settings, portrait: cfg.portrait, saveSettings: () => settings.save(),
    onPause: (on) => { s.paused = on && !net; },
    onSurrender: () => { if (net) net.online.send({ op: 'surrender' }); else game.issue({ t: 'surrender' }); },
  });
  const ctl = new PlayerController(game, view, hud);
  if (game.time < 1) {
    setTimeout(() => hud.announce('Welcome to the Eternal Battleground!', 'objective'), 800);
    game.schedule(10, () => game.emit('announce', { text: 'Minions will spawn in 5 seconds', kind: 'objective' }));
  }
  let firstBlood = game.heroes.some((x) => x.kills > 0);
  game.on('heroKill', (e) => { if (!firstBlood) { firstBlood = true; setTimeout(() => hud.announce(`FIRST BLOOD — ${e.killer?.name || 'Turret'}!`, e.victim.team === game.player.team ? 'bad' : 'good'), 1200); } });
  s.hud = hud; s.ctl = ctl;
  game.on('gameOver', (e) => {
    const loser = game.nexus.find((n) => n.team !== e.winner);
    view.camFree = { x: loser.x, z: loser.z };
    audio.play(e.winner === game.player.team ? 'victory' : 'defeat');
    audio.stopMusic();
  });
  if (net) s.chat = quickChat(net, hud);
  session = s;
  window.__game = game; // debugging / automated tests
  window.__view = view;
  requestAnimationFrame(loop);
  return s;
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

// ---------------------------------------------------------------- online match (lockstep)
let net = null;
const overlay = (() => { const e = document.createElement('div'); e.id = 'net-overlay'; e.className = 'hidden'; document.body.appendChild(e); return e; })();
const showOverlay = (text) => { overlay.textContent = text; overlay.classList.toggle('hidden', !text); };

function startOnline(online, start, portrait) {
  if (session) endMatch();
  if (!net || net.matchId !== start.matchId) {
    net?.offs.forEach((f) => f());
    net = { online, matchId: start.matchId, offs: [] };
    const n = net;
    const on = (op, fn) => n.offs.push(online.on(op, (m) => { if (net === n) fn(m); }));
    on('t', (m) => n.ls.push(m.k, m.c));
    on('go', () => showOverlay(''));
    on('replay', async (m) => {
      showOverlay(m.reason === 'desync' ? 'Resynchronising with the server…' : 'Rejoining the battle…');
      if (session) endMatch();
      const game = await n.ls.replay(m.log, m.upto, (p) => showOverlay(`Rejoining the battle… ${Math.round(p * 100)}%`));
      if (net !== n) return;
      bindNetGame(n, game);
      buildSession(game, n.cfg, n);
      showOverlay(m.live ? '' : 'Waiting for other players…');
      if (!m.live) online.send({ op: 'ready' });
    });
    on('end', (m) => { n.end = m; });
    on('sys', (m) => session?.hud.announce(m.text, 'objective'));
    on('chat', (m) => session?.chat?.show(m));
    on('aborted', () => { showOverlay(''); endMatch(); leaveOnline(); });
    on('disconnected', () => { if (session && !session.game.over) showOverlay('Connection lost — reconnecting…'); });
  }
  net.start = start;
  net.cfg = { blue: start.blue, red: start.red, portrait, online: true };
  net.ls = new Lockstep(data, start, { onHash: (k, h) => online.send({ op: 'hash', k, h }) });
  window.__net = net; // debugging / automated tests
  if (start.resume) { showOverlay('Rejoining the battle…'); return; } // the replay follows
  bindNetGame(net, net.ls.game);
  buildSession(net.ls.game, net.cfg, net);
  showOverlay('Waiting for other players…');
  online.send({ op: 'ready' });
}

// Online, input is sent to the server; it comes back stamped with a tick for everyone.
function bindNetGame(n, game) {
  game.issue = (c) => { if (game.over) return false; n.online.send({ op: 'cmd', c }); return undefined; };
}

function leaveOnline() {
  if (!net) return;
  net.offs.forEach((f) => f());
  net.online.send({ op: 'leave' });
  net = null;
}

function quickChat(n, hud) {
  const lines = ['Attack!', 'Retreat!', 'Gather at the Wyrm', 'Defend our base', 'Push mid', 'On my way', 'Well played!'];
  const wrap = document.createElement('div'); wrap.className = 'qchat';
  const btn = document.createElement('button'); btn.className = 'icon-btn qchat-btn'; btn.textContent = '💬'; btn.title = 'Quick chat';
  const menu = document.createElement('div'); menu.className = 'qchat-menu hidden';
  for (const l of lines) { const b = document.createElement('button'); b.textContent = l; b.onclick = () => { n.online.send({ op: 'chat', text: l }); menu.classList.add('hidden'); }; menu.appendChild(b); }
  btn.onclick = () => menu.classList.toggle('hidden');
  wrap.append(btn, menu);
  hudRoot.appendChild(wrap);
  return { show: (m) => { const r = document.createElement('div'); r.className = 'feed-row chat'; r.textContent = `${m.from}: ${m.text}`; hud.el.feed.prepend(r); setTimeout(() => r.remove(), 7000); } };
}

// ---------------------------------------------------------------- frame loop
function loop(now) {
  const s = session;
  if (!s) return;
  const dt = Math.min(0.1, (now - s.last) / 1000);
  s.last = now;
  const STEP = Game.STEP;
  if (s.net) {
    // Lockstep: run the ticks the server has confirmed; catch up quickly if behind.
    s.ctl.update(dt);
    const ls = s.net.ls;
    s.acc += dt;
    // Time-budgeted catch-up: slow devices skip render work, not simulation.
    const t0 = performance.now();
    while (ls.backlog > 0 && (s.acc >= STEP || ls.backlog > 3) && performance.now() - t0 < 24) { ls.stepOne(); s.acc = Math.max(0, s.acc - STEP); }
    if (!ls.backlog) s.acc = Math.min(s.acc, STEP);
  } else if (!s.paused) {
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
    const ready = !s.net || s.net.end || now - s.overAt > 8000;
    if (now - s.overAt > 3000 && ready && !s.resultsShown) {
      s.resultsShown = true;
      const cfg = s.cfg;
      if (s.net) onlineMenus.results(s.game, s.net.end, () => { endMatch(); leaveOnline(); });
      else menus.results(s.game, () => { endMatch(); menus.loading(cfg.blue, cfg.red, () => startMatch(cfg)); }, () => { endMatch(); menus.title(); });
    }
  }
  requestAnimationFrame(loop);
}

addEventListener('resize', () => session && session.view.resize());
// Android WebView / browser back button closes panels
addEventListener('popstate', () => session && session.hud.togglePause(true));
menus.title();
