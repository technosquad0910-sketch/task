// In-match HUD (DOM overlay): top score bar, minimap, skill buttons, joystick,
// hero status, shop, scoreboard, kill feed, announcements, pause menu.
import { BASES, LANES, MAP } from '../core/map.js';
import { ASSET_BASE } from '../render/materials.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function iconUrl(id) { return `${ASSET_BASE}icons/${id}.png`; }
export function iconImg(id, fallbackColor = '#456', letter = '?') {
  const img = new Image();
  img.src = iconUrl(id);
  img.draggable = false;
  img.onerror = () => { img.replaceWith(Object.assign(h('div', 'icon-fallback', letter), { style: `background:${fallbackColor}` })); };
  return img;
}

export class HUD {
  constructor(root, game, opts) {
    this.game = game;
    this.opts = opts;
    this.root = root;
    root.innerHTML = '';
    const el = (this.el = {});
    const p = game.player;

    // ---------- top bar
    const top = h('div', 'hud-top');
    top.innerHTML = `<div class="score blue"><span id="kb">0</span></div><div class="clock" id="clock">0:00</div><div class="score red"><span id="kr">0</span></div>`;
    root.appendChild(top);
    el.kb = top.querySelector('#kb'); el.kr = top.querySelector('#kr'); el.clock = top.querySelector('#clock');
    const kda = h('div', 'hud-kda', '');
    root.appendChild(kda); el.kda = kda;
    const fps = h('div', 'hud-fps', ''); root.appendChild(fps); el.fps = fps;

    // ---------- minimap
    const mm = h('div', 'minimap');
    const mmc = h('canvas'); mmc.width = mmc.height = 220;
    mm.appendChild(mmc);
    root.appendChild(mm);
    el.minimap = mmc;
    this.mmBg = this.buildMinimapBg();
    const mmMove = (e) => {
      const r = mmc.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1, z = ((e.clientY - r.top) / r.height) * 2 - 1;
      opts.view.camFree = { x: x * (MAP.bound + 6), z: z * (MAP.bound + 6) };
    };
    mmc.addEventListener('pointerdown', (e) => { e.preventDefault(); mmc.setPointerCapture(e.pointerId); this.mmDrag = true; mmMove(e); });
    mmc.addEventListener('pointermove', (e) => this.mmDrag && mmMove(e));
    const mmUp = () => { this.mmDrag = false; opts.view.camFree = null; };
    mmc.addEventListener('pointerup', mmUp); mmc.addEventListener('pointercancel', mmUp);

    // ---------- left buttons: shop, scoreboard, pause
    const left = h('div', 'hud-leftbtns');
    el.shopBtn = h('button', 'gold-btn', `<span class="coin"></span><span id="gold">0</span>`);
    el.gold = el.shopBtn.querySelector('#gold');
    el.shopBtn.onclick = () => this.toggleShop();
    el.quickBuy = h('button', 'quick-buy', '');
    el.quickBuy.onclick = () => { const id = this.nextRecommended(); if (id) game.issue({ t: 'buy', id }); };
    left.append(el.shopBtn, el.quickBuy);
    root.appendChild(left);
    const tr = h('div', 'hud-rightbtns');
    const scoreBtn = h('button', 'icon-btn', '☰'); scoreBtn.title = 'Scoreboard (Tab)'; scoreBtn.onclick = () => this.toggleScore();
    const pauseBtn = h('button', 'icon-btn', '⏸'); pauseBtn.title = 'Menu (Esc)'; pauseBtn.onclick = () => this.togglePause();
    el.autoBtn = h('button', 'icon-btn', 'AI'); el.autoBtn.title = 'Auto-pilot (Y)'; el.autoBtn.onclick = () => { game.issue({ t: 'auto', on: !p.autoPilot }); };
    tr.append(el.autoBtn, scoreBtn, pauseBtn);
    root.appendChild(tr);

    // ---------- hero status (bottom-left above joystick on desktop / top-left under minimap on mobile)
    const st = h('div', 'hero-status');
    st.innerHTML = `<div class="portrait" style="border-color:${p.def.colors.primary}"><span class="plv" id="plv">1</span></div>
      <div class="bars"><div class="pname">${p.name} <small>${p.def.title}</small></div>
      <div class="bar hp"><i id="php"></i><b id="phpt"></b></div><div class="bar mp"><i id="pmp"></i><b id="pmpt"></b></div><div class="bar xp"><i id="pxp"></i></div></div>`;
    root.appendChild(st);
    el.php = st.querySelector('#php'); el.phpt = st.querySelector('#phpt'); el.pmp = st.querySelector('#pmp'); el.pmpt = st.querySelector('#pmpt'); el.pxp = st.querySelector('#pxp'); el.plv = st.querySelector('#plv');
    if (opts.portrait) { const im = new Image(); im.src = opts.portrait; st.querySelector('.portrait').appendChild(im); }
    el.buffs = h('div', 'buff-row'); st.appendChild(el.buffs);
    el.items = h('div', 'item-row'); root.appendChild(el.items);

    // ---------- joystick zone
    el.joyZone = h('div', 'joy-zone');
    el.joyBase = h('div', 'joy-base'); el.joyKnob = h('div', 'joy-knob');
    el.joyBase.appendChild(el.joyKnob);
    root.append(el.joyZone, el.joyBase);
    this.hideJoystick();

    // ---------- skill cluster
    const sk = h('div', 'skills');
    el.attackBtn = h('button', 'attack-btn', '');
    el.attackBtn.appendChild(iconImg('attack', '#844', '⚔'));
    sk.appendChild(el.attackBtn);
    el.skillBtns = []; el.skillCd = []; el.skillUp = []; el.skillLv = [];
    for (let i = 0; i < 3; i++) {
      const a = p.abilityDef(i);
      const b = h('button', `skill-btn s${i}`);
      b.appendChild(iconImg(a.id, p.def.colors.primary, a.name[0]));
      const cd = h('div', 'cd'); b.appendChild(cd);
      const lv = h('div', 'lvdots'); b.appendChild(lv);
      const up = h('button', `skill-up u${i}`, '+');
      up.onclick = (e) => { e.stopPropagation(); game.issue({ t: 'lvl', i }); };
      sk.append(b, up);
      el.skillBtns.push(b); el.skillCd.push(cd); el.skillUp.push(up); el.skillLv.push(lv);
    }
    el.spellBtn = h('button', 'mini-btn spell'); el.spellBtn.appendChild(iconImg(p.battleSpell, '#664', 'F'));
    el.spellCd = h('div', 'cd'); el.spellBtn.appendChild(el.spellCd);
    el.recallBtn = h('button', 'mini-btn recall'); el.recallBtn.appendChild(iconImg('recall', '#468', 'B'));
    sk.append(el.spellBtn, el.recallBtn);
    root.appendChild(sk);
    el.cancel = h('div', 'cancel-zone', '✕<small>Cancel</small>');
    root.appendChild(el.cancel);

    // ---------- feeds
    el.feed = h('div', 'kill-feed'); root.appendChild(el.feed);
    el.announce = h('div', 'announce'); root.appendChild(el.announce);
    el.respawn = h('div', 'respawn-overlay'); root.appendChild(el.respawn);
    el.recallBar = h('div', 'recall-bar', '<i></i><span>Recalling…</span>'); root.appendChild(el.recallBar);

    // ---------- panels
    el.shop = h('div', 'panel shop hidden'); root.appendChild(el.shop);
    el.score = h('div', 'panel score hidden'); root.appendChild(el.score);
    el.pause = h('div', 'panel pause hidden'); root.appendChild(el.pause);
    this.buildShop();
    this.buildPause();

    // events
    game.on('heroKill', (e) => this.onKill(e));
    game.on('announce', (e) => this.announce(e.text, e.kind));
    game.on('levelUp', (e) => { if (e.unit === p) this.pulse(el.plv); });
    this.lastMini = 0;
    this.fpsAcc = { t: 0, n: 0 };
  }

  // ------------------------------------------------------------ minimap
  buildMinimapBg() {
    const c = document.createElement('canvas');
    c.width = c.height = 220;
    const g = c.getContext('2d');
    const S = 220 / ((MAP.bound + 6) * 2);
    const P = (v) => (v + MAP.bound + 6) * S;
    g.fillStyle = '#2f5a2a'; g.fillRect(0, 0, 220, 220);
    // forest speckle
    for (const o of this.game.obstacles) { g.fillStyle = o.type === 'rock' ? '#5a5a50' : '#1f4420'; g.beginPath(); g.arc(P(o.x), P(o.z), Math.max(1, o.r * S), 0, 7); g.fill(); }
    g.strokeStyle = '#3a8acc'; g.lineWidth = 9 * S; g.beginPath(); g.moveTo(P(-104), P(-104)); g.lineTo(P(104), P(104)); g.stroke();
    g.strokeStyle = '#b8955a'; g.lineWidth = 7 * S; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const k of Object.keys(LANES)) { g.beginPath(); LANES[k].forEach((p, i) => (i ? g.lineTo(P(p[0]), P(p[1])) : g.moveTo(P(p[0]), P(p[1])))); g.stroke(); }
    for (const b of BASES) { g.fillStyle = b.team === 0 ? 'rgba(60,140,255,0.45)' : 'rgba(255,70,70,0.45)'; g.beginPath(); g.arc(P(b.nexus[0]), P(b.nexus[1]), 22 * S, 0, 7); g.fill(); }
    this.mmScale = S; this.mmP = P;
    return c;
  }

  drawMinimap() {
    const g = this.el.minimap.getContext('2d');
    const P = this.mmP, game = this.game, me = game.player;
    g.drawImage(this.mmBg, 0, 0);
    for (const u of game.units) {
      if (!u.alive || u.seen === false) continue;
      const x = P(u.x), y = P(u.z);
      const col = u.team === 0 ? '#5ab4ff' : u.team === 1 ? '#ff5a5a' : '#ffd24a';
      if (u.kind === 'minion') { g.fillStyle = col; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
      else if (u.kind === 'tower' || u.kind === 'nexus') { g.fillStyle = col; g.strokeStyle = '#000'; const s = u.kind === 'nexus' ? 6 : 4; g.fillRect(x - s, y - s, s * 2, s * 2); g.strokeRect(x - s, y - s, s * 2, s * 2); }
      else if (u.kind === 'monster') { g.fillStyle = col; g.beginPath(); g.arc(x, y, u.monsterType === 'wyrm' || u.monsterType === 'golem' ? 5 : 3, 0, 7); g.fill(); }
    }
    for (const u of game.heroes) {
      if (!u.alive) continue;
      if (u.team !== me.team && (u.untargetable || u.seen === false)) continue;
      const x = P(u.x), y = P(u.z);
      g.fillStyle = u.team === 0 ? '#2a7aff' : '#ff3030';
      g.strokeStyle = u === me ? '#7affb0' : '#fff';
      g.lineWidth = u === me ? 2.5 : 1.5;
      g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText(u.name[0], x, y + 3);
    }
    // camera view rect
    const v = this.opts.view.focus;
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1;
    g.strokeRect(P(v.x - 22), P(v.z - 16), 44 * this.mmScale, 28 * this.mmScale);
  }

  // ------------------------------------------------------------ joystick
  showJoystick(x, y, dx, dy) {
    const b = this.el.joyBase;
    b.style.display = 'block';
    b.style.left = x + 'px'; b.style.top = y + 'px';
    b.classList.add('active');
    this.el.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  hideJoystick() {
    const b = this.el.joyBase;
    b.classList.remove('active');
    b.style.left = ''; b.style.top = '';
    this.el.joyKnob.style.transform = '';
  }
  showCancel(on) { this.el.cancel.classList.toggle('show', on); }
  isOverCancel(x, y) { const r = this.el.cancel.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
  flashSkill(i) { const b = this.el.skillBtns[i]; b.classList.remove('deny'); void b.offsetWidth; b.classList.add('deny'); }
  pulse(e) { e.classList.remove('pulse'); void e.offsetWidth; e.classList.add('pulse'); }

  // ------------------------------------------------------------ feeds
  onKill(e) {
    const me = this.game.player;
    const k = e.killer;
    const v = e.victim;
    const row = h('div', 'feed-row ' + (v.team === me.team ? 'bad' : 'good'));
    const kName = k ? (k.kind === 'hero' ? k.name : k.kind === 'tower' ? 'Turret' : k.kind === 'minion' ? 'Minion' : k.name || 'Monster') : 'Fountain';
    row.innerHTML = `<b class="${k && k.team === 0 ? 'blue' : 'red'}">${kName}</b> <span class="sw">⚔</span> <b class="${v.team === 0 ? 'blue' : 'red'}">${v.name}</b>`;
    this.el.feed.prepend(row);
    setTimeout(() => row.remove(), 6000);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    if (k === me) {
      const streak = me.streak;
      const t = streak >= 5 ? 'LEGENDARY!' : streak === 4 ? 'UNSTOPPABLE!' : streak === 3 ? 'TRIPLE KILL!' : streak === 2 ? 'DOUBLE KILL!' : 'You have slain an enemy!';
      this.announce(t, 'good');
    } else if (v === me) this.announce('You have been slain!', 'bad');
    else if (e.killer && e.killer.kind === 'hero' && e.killer.streak === 3) this.announce(`${e.killer.name} is on a rampage!`, e.killer.team === me.team ? 'good' : 'bad');
  }
  announce(text, kind = '') {
    const a = this.el.announce;
    a.className = 'announce show ' + kind;
    a.textContent = text;
    clearTimeout(this.annT);
    this.annT = setTimeout(() => (a.className = 'announce'), 2600);
  }

  // ------------------------------------------------------------ shop
  nextRecommended() {
    const p = this.game.player;
    const b = this.game.itemsData.builds[p.role];
    return b.find((id) => !p.items.includes(id)) || null;
  }
  buildShop() {
    const g = this.game, p = g.player;
    const s = this.el.shop;
    s.innerHTML = `<div class="panel-head"><h2>Armory</h2><span class="gold-show"><span class="coin"></span><b id="sg">0</b></span><button class="close">✕</button></div>
      <div class="shop-tabs"></div><div class="shop-body"><div class="shop-grid"></div><div class="shop-detail"></div></div><div class="shop-inv"></div>`;
    s.querySelector('.close').onclick = () => this.toggleShop(false);
    const tabs = s.querySelector('.shop-tabs');
    const cats = ['Recommended', ...g.itemsData.categories];
    this.shopCat = 'Recommended';
    cats.forEach((c) => { const b = h('button', c === this.shopCat ? 'on' : '', c); b.onclick = () => { this.shopCat = c; tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); this.renderShop(); }; tabs.appendChild(b); });
    this.renderShop();
  }
  itemIcon(it) {
    const d = h('div', 'item-icon cat-' + it.cat.toLowerCase());
    d.textContent = it.name.split(' ').map((w) => w[0]).filter((c) => /[A-Z]/.test(c)).slice(0, 2).join('');
    return d;
  }
  renderShop() {
    const g = this.game, p = g.player;
    const grid = this.el.shop.querySelector('.shop-grid');
    grid.innerHTML = '';
    const list = this.shopCat === 'Recommended' ? g.itemsData.builds[p.role].map((id) => g.itemsById[id]) : g.itemsData.items.filter((i) => i.cat === this.shopCat);
    for (const it of list) {
      const c = h('button', 'shop-item' + (p.items.includes(it.id) ? ' owned' : '') + (p.gold >= it.cost ? '' : ' poor'));
      c.appendChild(this.itemIcon(it));
      c.appendChild(h('div', 'nm', it.name));
      c.appendChild(h('div', 'cost', `<span class="coin"></span>${it.cost}`));
      c.onclick = () => this.selectItem(it);
      grid.appendChild(c);
    }
    if (!this.selItem) this.selectItem(list[0]);
    this.renderInv();
  }
  selectItem(it) {
    const g = this.game, p = g.player;
    this.selItem = it;
    const d = this.el.shop.querySelector('.shop-detail');
    d.innerHTML = '';
    d.appendChild(this.itemIcon(it));
    d.appendChild(h('h3', '', it.name));
    d.appendChild(h('p', 'desc', it.desc));
    const hasBoots = it.boots && p.items.some((x) => g.itemsById[x].boots);
    const btn = h('button', 'buy-btn', hasBoots ? 'Boots owned' : p.items.length >= 6 ? 'Inventory full' : `Buy <span class="coin"></span>${it.cost}`);
    btn.disabled = p.gold < it.cost || p.items.length >= 6 || hasBoots;
    btn.onclick = () => { const r = g.issue({ t: 'buy', id: it.id }); if (r !== false) { const re = () => { this.renderShop(); this.selectItem(it); }; if (g.net) setTimeout(re, 150); else re(); } };
    d.appendChild(btn);
  }
  renderInv() {
    const g = this.game, p = g.player;
    const inv = this.el.shop.querySelector('.shop-inv');
    inv.innerHTML = '<span class="lbl">Inventory (tap to sell for 60%)</span>';
    for (let i = 0; i < 6; i++) {
      const id = p.items[i];
      const slot = h('button', 'inv-slot');
      if (id) { slot.appendChild(this.itemIcon(g.itemsById[id])); slot.title = g.itemsById[id].name; slot.onclick = () => { g.issue({ t: 'sell', i }); if (g.net) setTimeout(() => this.renderShop(), 150); else this.renderShop(); }; }
      inv.appendChild(slot);
    }
    this.el.shop.querySelector('#sg').textContent = Math.floor(p.gold);
  }
  toggleShop(force) {
    const on = force ?? this.el.shop.classList.contains('hidden');
    this.el.shop.classList.toggle('hidden', !on);
    if (on) { this.renderShop(); this.el.score.classList.add('hidden'); }
    this.opts.onPanel?.();
  }

  // ------------------------------------------------------------ scoreboard
  toggleScore(force) {
    const on = force ?? this.el.score.classList.contains('hidden');
    this.el.score.classList.toggle('hidden', !on);
    if (on) { this.renderScore(); this.el.shop.classList.add('hidden'); }
  }
  renderScore() {
    const g = this.game;
    const row = (u) => `<tr class="${u.isPlayer ? 'me' : ''}"><td class="hn"><span class="dot" style="background:${u.def.colors.primary}"></span>${u.name}<small>${u.playerName ? '👤 ' + u.playerName : u.role}</small></td><td>${u.level}</td><td>${u.kills}/${u.deaths}/${u.assists}</td><td>${u.cs}</td><td>${Math.round(u.goldEarned)}</td><td class="its">${u.items.map((i) => `<span title="${g.itemsById[i].name}">${g.itemsById[i].name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</span>`).join('')}</td><td>${u.alive ? '' : Math.ceil(u.respawnTimer) + 's'}</td></tr>`;
    const team = (t) => `<table><tr><th>${t === 0 ? 'Blue Alliance' : 'Red Horde'}</th><th>Lv</th><th>K/D/A</th><th>CS</th><th>Gold</th><th>Items</th><th></th></tr>${g.heroes.filter((x) => x.team === t).map(row).join('')}</table>`;
    this.el.score.innerHTML = `<div class="panel-head"><h2>Battle Report</h2><button class="close">✕</button></div>${team(0)}${team(1)}`;
    this.el.score.querySelector('.close').onclick = () => this.toggleScore(false);
  }

  // ------------------------------------------------------------ pause
  buildPause() {
    const p = this.el.pause;
    p.innerHTML = `<div class="panel-head"><h2>${this.game.net ? 'Menu — the match keeps running' : 'Paused'}</h2></div>
      <div class="pause-body">
      <label>Music <input type="range" min="0" max="1" step="0.05" id="vm"></label>
      <label>Effects <input type="range" min="0" max="1" step="0.05" id="vs"></label>
      <label><input type="checkbox" id="autoskill"> Auto level-up skills</label>
      <label><input type="checkbox" id="showfps"> Show FPS</label>
      <div class="help">Desktop: <b>WASD</b> move · <b>Space</b> attack · <b>Q/E/R</b> hold to aim, release to cast · <b>Ctrl+Q/E/R</b> level skill · <b>F</b> spell · <b>B</b> recall · <b>P</b> shop · <b>Tab</b> scores · <b>Y</b> auto-pilot · right-click to walk</div>
      <button class="big" id="resume">Resume</button><button class="big ghost" id="surrender">Surrender</button></div>`;
    const a = this.opts.audio;
    const vm = p.querySelector('#vm'), vs = p.querySelector('#vs');
    vm.value = a.volume.music; vs.value = a.volume.sfx;
    vm.oninput = () => a.setVolume('music', +vm.value);
    vs.oninput = () => a.setVolume('sfx', +vs.value);
    const as = p.querySelector('#autoskill');
    as.checked = !!this.game.player.autoSkill;
    as.onchange = () => { this.game.issue({ t: 'autoskill', on: as.checked }); };
    const sf = p.querySelector('#showfps');
    sf.checked = !!this.opts.settings.showFps;
    sf.onchange = () => { this.opts.settings.showFps = sf.checked; this.opts.saveSettings?.(); };
    p.querySelector('#resume').onclick = () => this.togglePause(false);
    p.querySelector('#surrender').onclick = () => { this.togglePause(false); this.opts.onSurrender?.(); };
  }
  togglePause(force) {
    const on = force ?? this.el.pause.classList.contains('hidden');
    this.el.pause.classList.toggle('hidden', !on);
    this.paused = on;
    this.opts.onPause?.(on);
  }

  // ------------------------------------------------------------ per-frame
  update(dt) {
    const g = this.game, p = g.player, el = this.el;
    el.kb.textContent = g.kills[0]; el.kr.textContent = g.kills[1];
    el.clock.textContent = fmtTime(g.time);
    el.kda.textContent = `${p.kills} / ${p.deaths} / ${p.assists}  ·  CS ${p.cs}`;
    el.gold.textContent = Math.floor(p.gold);
    el.php.style.width = (100 * p.hp) / p.stats.hp + '%';
    el.phpt.textContent = `${Math.ceil(p.hp)} / ${Math.round(p.stats.hp)}`;
    el.pmp.style.width = p.stats.mana > 0 ? (100 * p.mana) / p.stats.mana + '%' : '0%';
    el.pmpt.textContent = p.stats.mana > 0 ? `${Math.floor(p.mana)} / ${Math.round(p.stats.mana)}` : 'No mana';
    const B = g.balance;
    const cur = B.xpTable[p.level - 1], nxt = B.xpTable[p.level] ?? cur;
    el.pxp.style.width = p.level >= B.maxLevel ? '100%' : (100 * (p.xp - cur)) / (nxt - cur) + '%';
    el.plv.textContent = p.level;
    el.autoBtn.classList.toggle('on', !!p.autoPilot);
    // skills
    for (let i = 0; i < 3; i++) {
      const b = el.skillBtns[i];
      const lv = p.skillLv[i];
      const cd = p.cds[i];
      b.classList.toggle('locked', lv === 0);
      b.classList.toggle('nomana', lv > 0 && p.mana < p.manaCost(i));
      el.skillCd[i].style.display = cd > 0 ? 'flex' : 'none';
      if (cd > 0) { el.skillCd[i].textContent = cd >= 1 ? Math.ceil(cd) : cd.toFixed(1); el.skillCd[i].style.setProperty('--p', (cd / ((p.cdMax || [1, 1, 1])[i] || 1)) * 100 + '%'); }
      el.skillUp[i].classList.toggle('show', p.canLevelSkill(i) && !p.autoSkill);
      const max = p.maxSkillLevel(i);
      if (el.skillLv[i].dataset.v !== String(lv)) { el.skillLv[i].dataset.v = lv; el.skillLv[i].innerHTML = Array.from({ length: max }, (_, k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join(''); }
    }
    el.spellCd.style.display = p.spellCd > 0 ? 'flex' : 'none';
    el.spellCd.textContent = Math.ceil(p.spellCd);
    // quick buy
    const rec = this.nextRecommended();
    if (rec) {
      const it = g.itemsById[rec];
      const can = p.gold >= it.cost && p.items.length < 6;
      el.quickBuy.style.display = can ? 'flex' : 'none';
      if (can && el.quickBuy.dataset.id !== rec) { el.quickBuy.dataset.id = rec; el.quickBuy.innerHTML = ''; el.quickBuy.appendChild(this.itemIcon(it)); el.quickBuy.appendChild(h('span', '', `Buy ${it.name}`)); }
    } else el.quickBuy.style.display = 'none';
    // items row
    const key = p.items.join(',');
    if (el.items.dataset.k !== key) { el.items.dataset.k = key; el.items.innerHTML = ''; for (const id of p.items) el.items.appendChild(this.itemIcon(g.itemsById[id])); }
    // buffs
    const bk = p.buffs.filter((b) => b.jungle).map((b) => b.jungle).join(',');
    if (el.buffs.dataset.k !== bk) { el.buffs.dataset.k = bk; el.buffs.innerHTML = p.buffs.filter((b) => b.jungle).map((b) => `<span class="buff ${b.jungle}">${b.jungle === 'ember' ? '🔥' : b.jungle === 'frost' ? '❄' : '🐉'}</span>`).join(''); }
    // respawn
    if (!p.alive) { el.respawn.classList.add('show'); el.respawn.innerHTML = `<div>Respawning in</div><b>${Math.ceil(p.respawnTimer)}</b>`; }
    else el.respawn.classList.remove('show');
    // recall
    el.recallBar.classList.toggle('show', p.recall > 0);
    if (p.recall > 0) el.recallBar.firstChild.style.width = (100 * (1 - p.recall / B.recallTime)) + '%';
    // minimap
    this.lastMini += dt;
    if (this.lastMini > 0.1) { this.lastMini = 0; this.drawMinimap(); }
    if (!el.shop.classList.contains('hidden')) { el.shop.querySelector('#sg').textContent = Math.floor(p.gold); }
    if (!el.score.classList.contains('hidden')) { this.scoreT = (this.scoreT || 0) + dt; if (this.scoreT > 1) { this.scoreT = 0; this.renderScore(); } }
    // fps
    this.fpsAcc.t += dt; this.fpsAcc.n++;
    if (this.fpsAcc.t > 0.5) { el.fps.textContent = this.opts.settings.showFps ? Math.round(this.fpsAcc.n / this.fpsAcc.t) + ' fps' : ''; this.fpsAcc.t = 0; this.fpsAcc.n = 0; }
  }
}
