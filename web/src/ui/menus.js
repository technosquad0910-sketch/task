// Front-end screens: title, hero select (draft), settings, how-to-play, results.
import * as THREE from 'three';
import { buildHeroModel } from '../render/models.js';
import { iconImg } from './hud.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

// Render hero portraits once with a tiny offscreen renderer.
export function renderPortraits(heroes, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#445566', 1.6));
  const d = new THREE.DirectionalLight('#fff4e0', 2.2); d.position.set(2, 4, 5); scene.add(d);
  const rim = new THREE.DirectionalLight('#88aaff', 1.4); rim.position.set(-3, 2, -4); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const out = {}, full = {};
  for (const def of heroes) {
    const m = buildHeroModel(def);
    m.root.rotation.y = -0.35;
    scene.add(m.root);
    // pose a little
    if (m.P.armR) m.P.armR.rotation.x = -0.6;
    cam.position.set(0.3, 2.35, 2.6); cam.lookAt(0, 2.0, 0);
    r.render(scene, cam);
    out[def.id] = canvas.toDataURL();
    cam.position.set(0.6, 1.6, 6.2); cam.lookAt(0, 1.25, 0);
    r.render(scene, cam);
    full[def.id] = canvas.toDataURL();
    scene.remove(m.root);
  }
  r.dispose();
  r.forceContextLoss?.();
  return { face: out, full };
}

export class Menus {
  constructor(root, data, settings, audio, onStart) {
    this.root = root;
    this.data = data;
    this.settings = settings;
    this.audio = audio;
    this.onStart = onStart;
  }

  clear() { this.root.innerHTML = ''; }
  click() { this.audio.init(); this.audio.play('ui_click'); }

  title() {
    this.clear();
    const s = h('div', 'screen title-screen');
    s.innerHTML = `<div class="title-bg"></div><div class="title-wrap">
      <div class="logo"><span class="l1">LEGENDS</span><span class="l2">of</span><span class="l3">ETERNITY</span></div>
      <p class="tag">5v5 Fantasy Battle Arena</p>
      <div class="row"><button class="big play">⚔ Battle vs AI</button><button class="big online">🌐 Online</button></div>
      <div class="row"><button class="big ghost howto">How to Play</button><button class="big ghost settings">Settings</button></div>
      <p class="foot">Original game · Three lanes · 10 heroes · Touch & keyboard</p></div>`;
    this.root.appendChild(s);
    s.querySelector('.play').onclick = () => { this.click(); this.audio.playMusic('music_menu'); this.heroSelect(); };
    s.querySelector('.online').onclick = () => { this.click(); this.audio.playMusic('music_menu'); this.onOnline?.(); };
    s.querySelector('.howto').onclick = () => { this.click(); this.howTo(); };
    s.querySelector('.settings').onclick = () => { this.click(); this.settingsScreen(); };
  }

  howTo() {
    this.clear();
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card"><h2>How to Play</h2>
      <p><b>Goal:</b> destroy the enemy <b>Eternal Crystal</b> (nexus) in their base. Each lane has three turrets — a turret is invulnerable until the one before it falls, and the crystal is shielded until a base turret is destroyed. Turrets take heavily reduced damage unless your minions are nearby, so push with your waves.</p>
      <p><b>Economy:</b> last-hit minions and monsters for gold, kill heroes for bounties, buy items in the Armory (gold button). Gain XP nearby to level up (max 15); spend skill points with the <b>+</b> buttons. Ultimates unlock at levels 4 / 8 / 12.</p>
      <p><b>Jungle:</b> the Ember Sprite grants burning attacks, the Frost Spirit grants cooldown reduction, the Ancient Golem gives team gold and the Eternal Wyrm (8:00) empowers your whole team and minions.</p>
      <h3>Touch</h3><p>Left thumb: virtual joystick. Right thumb: big button attacks the best nearby target. Tap a skill to auto-cast at the nearest enemy, or <b>drag</b> it to aim; drag onto ✕ to cancel. Small buttons: battle spell and recall. Drag on the minimap to look around.</p>
      <h3>Keyboard & Mouse</h3><p><b>WASD</b> move (or right-click to walk) · <b>Space</b> attack · hold <b>Q / E / R</b> to aim at cursor, release to cast · <b>Ctrl+Q/E/R</b> level skill · <b>F</b> battle spell · <b>B</b> recall · <b>P</b> shop · <b>Tab</b> scoreboard · <b>Y</b> auto-pilot · <b>Esc</b> menu.</p>
      <button class="big back">Back</button></div>`;
    this.root.appendChild(s);
    s.querySelector('.back').onclick = () => { this.click(); this.title(); };
  }

  settingsScreen() {
    this.clear();
    const S = this.settings;
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card"><h2>Settings</h2>
      <label>Graphics quality <select id="q"><option value="low">Low (best battery)</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label>Music volume <input type="range" id="vm" min="0" max="1" step="0.05"></label>
      <label>Effects volume <input type="range" id="vs" min="0" max="1" step="0.05"></label>
      <label>Voice volume <input type="range" id="vv" min="0" max="1" step="0.05"></label>
      <label><input type="checkbox" id="fps"> Show FPS counter</label>
      <button class="big back">Save & Back</button></div>`;
    this.root.appendChild(s);
    const q = s.querySelector('#q'); q.value = S.quality;
    const vm = s.querySelector('#vm'); vm.value = S.music;
    const vs = s.querySelector('#vs'); vs.value = S.sfx;
    const vv = s.querySelector('#vv'); vv.value = S.voice ?? 0.9;
    vv.oninput = () => this.audio.setVolume('voice', +vv.value);
    vv.onchange = () => { this.audio.init(); this.audio.announce?.('welcome'); };
    const fps = s.querySelector('#fps'); fps.checked = !!S.showFps;
    vm.oninput = () => this.audio.setVolume('music', +vm.value);
    vs.oninput = () => this.audio.setVolume('sfx', +vs.value);
    s.querySelector('.back').onclick = () => {
      Object.assign(S, { quality: q.value, music: +vm.value, sfx: +vs.value, voice: +vv.value, showFps: fps.checked });
      S.save();
      this.click(); this.title();
    };
  }

  heroSelect() {
    this.clear();
    const heroes = this.data.heroes.heroes;
    if (!this.portraits) this.portraits = renderPortraits(heroes);
    let sel = this.settings.lastHero && heroes.find((x) => x.id === this.settings.lastHero) ? this.settings.lastHero : heroes[0].id;
    let diff = this.settings.difficulty || 'normal';
    let spell = this.settings.spell || 'flash';
    const s = h('div', 'screen select-screen');
    s.innerHTML = `<div class="sel-head"><h2>Choose your Legend</h2><div class="diff"></div></div>
      <div class="sel-body"><div class="hero-grid"></div><div class="hero-detail"></div></div>
      <div class="sel-foot"><div class="spells"><span>Battle spell:</span></div><button class="big lock">Lock In ⚔</button></div>`;
    this.root.appendChild(s);
    const grid = s.querySelector('.hero-grid');
    const detail = s.querySelector('.hero-detail');
    const diffEl = s.querySelector('.diff');
    for (const d of ['easy', 'normal', 'hard']) {
      const b = h('button', d === diff ? 'on' : '', d[0].toUpperCase() + d.slice(1));
      b.onclick = () => { diff = d; diffEl.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); this.click(); };
      diffEl.appendChild(b);
    }
    const sp = s.querySelector('.spells');
    for (const k of ['flash', 'heal']) {
      const b = h('button', 'spell-pick' + (k === spell ? ' on' : ''));
      b.appendChild(iconImg(k, '#664', k[0].toUpperCase()));
      b.appendChild(h('span', '', this.data.balance.battleSpells[k].name));
      b.title = this.data.balance.battleSpells[k].desc;
      b.onclick = () => { spell = k; sp.querySelectorAll('.spell-pick').forEach((x) => x.classList.toggle('on', x === b)); this.click(); };
      sp.appendChild(b);
    }
    const show = () => {
      const d = heroes.find((x) => x.id === sel);
      grid.querySelectorAll('.hero-card').forEach((c) => c.classList.toggle('on', c.dataset.id === sel));
      const st = d.stats;
      const bar = (label, v, max) => `<div class="stat"><span>${label}</span><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div>`;
      detail.innerHTML = `<div class="hd-top"><img class="full" src="${this.portraits.full[d.id]}"><div><h3>${d.name}</h3><div class="title">${d.title}</div><div class="role role-${d.role}">${d.role}</div><p class="lore">${d.lore}</p>
        ${bar('Durability', st.hp + st.armor * 20, 3800)}${bar('Offense', st.atk * (d.melee ? 1 : 1.1) + (d.dtype === 'magic' ? 40 : 0), 150)}${bar('Mobility', st.ms, 8)}${bar('Range', st.range, 8)}</div></div>
        <div class="abil"></div>`;
      const ab = detail.querySelector('.abil');
      const pas = h('div', 'ab passive', `<div class="ic">P</div><div><b>${d.passive.name}</b> <small>Passive</small><p>${d.passive.desc}</p></div>`);
      ab.appendChild(pas);
      d.abilities.forEach((a, i) => {
        const row = h('div', 'ab');
        const ic = h('div', 'ic'); ic.appendChild(iconImg(a.id, d.colors.primary, a.name[0]));
        row.appendChild(ic);
        row.appendChild(h('div', '', `<b>${a.name}</b> <small>${i === 2 ? 'Ultimate' : 'Skill ' + (i + 1)} · CD ${a.cd[0]}s</small><p>${a.desc}</p>`));
        ab.appendChild(row);
      });
    };
    for (const d of heroes) {
      const c = h('button', 'hero-card');
      c.dataset.id = d.id;
      c.innerHTML = `<img src="${this.portraits.face[d.id]}"><span class="nm">${d.name}</span><span class="rl role-${d.role}">${d.role}</span>`;
      c.style.setProperty('--hc', d.colors.primary);
      c.onclick = () => { sel = d.id; this.click(); show(); this.audio.playVoice?.(d.id, 'select'); };
      grid.appendChild(c);
    }
    show();
    s.querySelector('.lock').onclick = () => {
      this.click();
      Object.assign(this.settings, { lastHero: sel, difficulty: diff, spell });
      this.settings.save();
      // draft: AI picks distinct heroes for both teams with role balance
      const blue = draftTeam(heroes, [sel]);
      const red = draftTeam(heroes.filter((x) => !blue.includes(x.id)), []);
      this.loading(blue, red, () => this.onStart({ blue, red, player: sel, difficulty: diff, spell, portrait: this.portraits.face[sel] }));
    };
  }

  loading(blue, red, done, names) {
    this.clear();
    const heroes = Object.fromEntries(this.data.heroes.heroes.map((x) => [x.id, x]));
    const s = h('div', 'screen loading-screen');
    if (!this.portraits) this.portraits = renderPortraits(this.data.heroes.heroes);
    const esc = (t) => String(t).replace(/[&<>"']/g, '');
    const card = (id, team, i) => `<div class="lcard ${team}"><img src="${this.portraits.full[id]}"><b>${heroes[id].name}</b><small>${names && names[i] && !/\(AI\)$/.test(names[i]) ? '👤 ' + esc(names[i]) : heroes[id].role}</small></div>`;
    s.innerHTML = `<div class="lrow blue">${blue.map((id, i) => card(id, 'blue', i)).join('')}</div><div class="vs">VS</div><div class="lrow red">${red.map((id, i) => card(id, 'red', i + 5)).join('')}</div><div class="lbar"><i></i></div><div class="ltip">Tip: turrets take reduced damage without your minions nearby.</div>`;
    this.root.appendChild(s);
    const bar = s.querySelector('.lbar i');
    let p = 0;
    const iv = setInterval(() => { p = Math.min(100, p + 9 + Math.random() * 10); bar.style.width = p + '%'; if (p >= 100) { clearInterval(iv); setTimeout(done, 150); } }, 90);
  }

  results(game, onAgain, onMenu) {
    const win = game.winner === game.player.team;
    const s = h('div', 'screen result-screen ' + (win ? 'win' : 'lose'));
    const p = game.player;
    const mvp = [...game.heroes].sort((a, b) => (b.kills * 3 + b.assists * 1.5 - b.deaths + b.dmgDealt / 4000) - (a.kills * 3 + a.assists * 1.5 - a.deaths + a.dmgDealt / 4000))[0];
    const row = (u) => `<tr class="${u.isPlayer ? 'me' : ''}"><td>${u === mvp ? '★ ' : ''}${u.name}</td><td>${u.level}</td><td>${u.kills}/${u.deaths}/${u.assists}</td><td>${Math.round(u.dmgDealt / 1000)}k</td><td>${Math.round(u.goldEarned)}</td></tr>`;
    const tbl = (t) => `<table><tr><th>${t === 0 ? 'Blue' : 'Red'}</th><th>Lv</th><th>KDA</th><th>Dmg</th><th>Gold</th></tr>${game.heroes.filter((x) => x.team === t).map(row).join('')}</table>`;
    s.innerHTML = `<div class="res-title">${win ? 'VICTORY' : 'DEFEAT'}</div><div class="res-sub">${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')} · ${game.kills[0]} – ${game.kills[1]} · You: ${p.kills}/${p.deaths}/${p.assists}</div>
      <div class="res-tables">${tbl(0)}${tbl(1)}</div><div class="row"><button class="big again">Play Again</button><button class="big ghost menu">Main Menu</button></div>`;
    this.root.appendChild(s);
    s.querySelector('.again').onclick = () => { this.click(); onAgain(); };
    s.querySelector('.menu').onclick = () => { this.click(); onMenu(); };
  }
}

// Fill a team of 5 with role coverage: Tank/Support, Fighter, Assassin, Mage, Marksman.
export function draftTeam(heroes, fixed) {
  const team = [...fixed];
  const roleOf = (id) => heroes.find((x) => x.id === id).role;
  const want = ['Marksman', 'Mage', 'Tank', 'Fighter', 'Assassin', 'Support'];
  const shuffled = heroes.map((x) => x.id).sort(() => Math.random() - 0.5);
  for (const role of want) {
    if (team.length >= 5) break;
    if (team.some((id) => roleOf(id) === role)) continue;
    const pick = shuffled.find((id) => !team.includes(id) && roleOf(id) === role);
    if (pick) team.push(pick);
  }
  for (const id of shuffled) { if (team.length >= 5) break; if (!team.includes(id)) team.push(id); }
  return team.slice(0, 5);
}
