// Online screens: sign-in, lobby (profile + rank), queue, draft, leaderboard, history, results.
import { Api } from '../net/api.js';
import { Online } from '../net/online.js';
import { renderPortraits } from './menus.js';
import { iconImg } from './hud.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function rankBadge(rank, big = false) {
  const r = rank || { tier: 'Unranked', label: 'Unranked', color: '#667' };
  return `<span class="rank-badge ${big ? 'lg' : ''}" style="--rc:${r.color}"><i>${r.tier === 'Unranked' ? '?' : r.tier[0]}</i><span>${esc(r.label)}${r.tier !== 'Unranked' && r.tier !== 'Eternal' ? ` <small>${r.points} pts</small>` : ''}</span></span>`;
}

export class OnlineMenus {
  constructor(menus, { startOnline }) {
    this.m = menus;
    this.startOnline = startOnline;
    this.api = new Api();
    this.online = null;
    this.state = 'idle';
  }
  get root() { return this.m.root; }
  get heroes() { return this.m.data.heroes.heroes; }
  click() { this.m.click(); }
  toast(text, bad = true) {
    const t = h('div', 'toast' + (bad ? ' bad' : ''), esc(text));
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  // ---------------------------------------------------------------- entry
  async enter() {
    if (this.api.token && this.api.server) {
      this.loadingCard('Connecting…');
      try { await this.api.me(); this.connect(); this.lobby(); return; } catch (e) { if (e.status === 401) this.api.setToken(''); else this.toast(e.message); }
    }
    this.signIn();
  }

  loadingCard(text) {
    this.m.clear();
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card online-card"><h2>${esc(text)}</h2><div class="spinner"></div></div>`;
    this.root.appendChild(s);
  }

  signIn() {
    this.m.clear();
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card online-card"><h2>Play Online</h2>
      <p class="muted">Sign in to play Ranked and keep your rank, or play Casual as a guest.</p>
      <label>Server <input id="srv" placeholder="https://your-server.example" autocomplete="url"></label>
      <label>Username <input id="un" maxlength="16" autocomplete="username" placeholder="3–16 letters, digits or _"></label>
      <label>Password <input id="pw" type="password" maxlength="72" autocomplete="current-password" placeholder="6+ characters"></label>
      <div class="err"></div>
      <div class="row"><button class="big login">Sign In</button><button class="big ghost reg">Create Account</button></div>
      <div class="row"><button class="big ghost guest">Play as Guest</button><button class="big ghost back">Back</button></div>
      <p class="muted small">Online play needs a running Legends of Eternity server (see server/README.md). Your password is stored only as a salted scrypt hash on that server.</p></div>`;
    this.root.appendChild(s);
    const $ = (q) => s.querySelector(q);
    $('#srv').value = this.api.server;
    const err = $('.err');
    const go = async (kind) => {
      this.click();
      err.textContent = '';
      this.api.setServer($('#srv').value);
      s.querySelectorAll('button').forEach((b) => (b.disabled = true));
      try {
        await this.api.auth(kind, $('#un').value.trim(), $('#pw').value);
        this.connect();
        this.lobby();
      } catch (e) { err.textContent = e.message; s.querySelectorAll('button').forEach((b) => (b.disabled = false)); }
    };
    $('.login').onclick = () => go('login');
    $('.reg').onclick = () => go('register');
    $('.guest').onclick = () => go('guest');
    $('#pw').onkeydown = (e) => { if (e.key === 'Enter') go('login'); };
    $('.back').onclick = () => { this.click(); this.m.title(); };
  }

  // ---------------------------------------------------------------- connection
  connect() {
    if (this.online) return;
    const o = this.online = new Online(this.api);
    o.on('hello', (m) => { this.api.user = m.user; if (this.state === 'lobby') this.lobby(); });
    o.on('queue', (m) => this.onQueue(m));
    o.on('draft', (m) => this.draft(m));
    o.on('start', (m) => this.onStart(m));
    o.on('aborted', (m) => { this.toast(`Match cancelled: ${m.reason}`); this.state = 'lobby'; this.lobby(); });
    o.on('error', (m) => { this.toast(m.text); if (m.code === 'auth') { this.api.setToken(''); this.disconnect(); this.signIn(); } });
    o.on('disconnected', () => { if (this.state === 'queue' || this.state === 'draft') this.toast('Connection lost — reconnecting…'); });
    o.connect();
  }
  disconnect() { this.online?.close(); this.online = null; }

  // ---------------------------------------------------------------- lobby
  async lobby() {
    this.state = 'lobby';
    this.m.clear();
    const u = this.api.user;
    if (!u) return this.signIn();
    const s = h('div', 'screen info-screen lobby-screen');
    const top = Object.entries(u.heroes || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => {
      const d = this.heroes.find((x) => x.id === id); return d ? `<span class="chip">${esc(d.name)} ×${n}</span>` : '';
    }).join('');
    const wr = (b) => (b.games ? `${b.wins}W ${b.games - b.wins}L (${Math.round(b.wins / b.games * 100)}%)` : 'no games yet');
    s.innerHTML = `<div class="info-card online-card lobby">
      <div class="prof"><div class="avatar">${esc(u.name[0])}</div><div><h2>${esc(u.name)}${u.guest ? ' <small>(guest)</small>' : ''}</h2>${rankBadge(u.rank, true)}</div></div>
      <div class="stats"><div><b>Ranked</b><span>${wr(u.ranked)}</span></div><div><b>Casual</b><span>${wr(u.casual)}</span></div><div><b>Peak</b><span>${esc(u.peakRank?.label || '—')}</span></div></div>
      ${top ? `<div class="favs">Most played: ${top}</div>` : ''}
      <div class="row"><button class="big ranked" ${u.guest ? 'disabled title="Create an account to play Ranked"' : ''}>🏆 Ranked</button><button class="big casual">⚔ Casual</button></div>
      <div class="row"><button class="big ghost lb">Leaderboard</button><button class="big ghost hist">Match History</button></div>
      <div class="row"><button class="big ghost out">Sign Out</button><button class="big ghost back">Back</button></div>
      <p class="muted small">Server: ${esc(this.api.server)} · ${this.online?.connected ? 'connected' : 'connecting…'}</p></div>`;
    this.root.appendChild(s);
    const $ = (q) => s.querySelector(q);
    $('.ranked').onclick = () => { this.click(); this.queue('ranked'); };
    $('.casual').onclick = () => { this.click(); this.queue('casual'); };
    $('.lb').onclick = () => { this.click(); this.leaderboard(); };
    $('.hist').onclick = () => { this.click(); this.history(u.name); };
    $('.out').onclick = async () => { this.click(); this.disconnect(); await this.api.logout(); this.signIn(); };
    $('.back').onclick = () => { this.click(); this.state = 'idle'; this.disconnect(); this.m.title(); };
  }

  async refreshUser() { try { await this.api.me(); } catch { /* keep cached */ } }

  // ---------------------------------------------------------------- queue
  queue(mode) {
    this.state = 'queue';
    this.queueMode = mode;
    this.online.send({ op: 'queue', mode });
    this.m.clear();
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card online-card queue"><h2>${mode === 'ranked' ? '🏆 Ranked' : '⚔ Casual'} — Finding a match</h2>
      <div class="spinner"></div><div class="qinfo">Searching…</div><button class="big ghost cancel">Cancel</button></div>`;
    this.root.appendChild(s);
    this.qinfo = s.querySelector('.qinfo');
    s.querySelector('.cancel').onclick = () => { this.click(); this.online.send({ op: 'unqueue' }); this.lobby(); };
  }
  onQueue(m) {
    if (this.state !== 'queue' || !this.qinfo) return;
    if (m.status === 'searching') this.qinfo.innerHTML = `Players in queue: <b>${m.size}</b> · waiting ${mmss(m.wait || 0)}${m.fillIn !== undefined ? `<br><small>AI legends fill empty slots in ${mmss(m.fillIn)}</small>` : ''}`;
  }

  // ---------------------------------------------------------------- draft
  draft(m) {
    if (this.state !== 'draft' || this.draftId !== m.matchId) this.buildDraft(m);
    this.updateDraft(m);
  }

  buildDraft(m) {
    this.state = 'draft';
    this.draftId = m.matchId;
    this.m.clear();
    if (!this.m.portraits) this.m.portraits = renderPortraits(this.heroes);
    this.m.audio.playMusic?.('music_menu');
    const s = h('div', 'screen select-screen draft-screen');
    s.innerHTML = `<div class="sel-head"><h2>${m.mode === 'ranked' ? '🏆 Ranked' : '⚔ Casual'} Draft</h2><div class="dtimer"></div></div>
      <div class="sel-body"><div class="team-col blue"></div><div class="hero-grid"></div><div class="team-col red"></div></div>
      <div class="sel-foot"><div class="spells"><span>Battle spell:</span></div><div class="dpick muted"></div><button class="big lock">Lock In ⚔</button></div>`;
    this.root.appendChild(s);
    this.dEl = { s, grid: s.querySelector('.hero-grid'), blue: s.querySelector('.team-col.blue'), red: s.querySelector('.team-col.red'), timer: s.querySelector('.dtimer'), pick: s.querySelector('.dpick'), lock: s.querySelector('.lock') };
    this.spell = this.m.settings.spell || 'flash';
    const sp = s.querySelector('.spells');
    for (const k of ['flash', 'heal']) {
      const b = h('button', 'spell-pick' + (k === this.spell ? ' on' : ''));
      b.appendChild(iconImg(k, '#664', k[0].toUpperCase()));
      b.appendChild(h('span', '', this.m.data.balance.battleSpells[k].name));
      b.onclick = () => { this.spell = k; sp.querySelectorAll('.spell-pick').forEach((x) => x.classList.toggle('on', x === b)); this.click(); this.online.send({ op: 'pick', spell: k }); };
      sp.appendChild(b);
    }
    for (const d of this.heroes) {
      const c = h('button', 'hero-card');
      c.dataset.id = d.id;
      c.innerHTML = `<img src="${this.m.portraits.face[d.id]}"><span class="nm">${d.name}</span><span class="rl role-${d.role}">${d.role}</span>`;
      c.style.setProperty('--hc', d.colors.primary);
      c.onclick = () => { if (c.disabled) return; this.click(); this.online.send({ op: 'pick', hero: d.id, spell: this.spell }); this.m.audio.playVoice?.(d.id, 'select'); };
      this.dEl.grid.appendChild(c);
    }
    this.dEl.lock.onclick = () => { this.click(); this.online.send({ op: 'pick', spell: this.spell, lock: true }); };
    clearInterval(this.dTimer);
    this.dTimer = setInterval(() => {
      if (this.state !== 'draft') { clearInterval(this.dTimer); return; }
      this.dEl.timer.textContent = `⏱ ${Math.max(0, Math.ceil((this.draftEndsAt - performance.now()) / 1000))}s`;
    }, 250);
  }

  updateDraft(m) {
    this.draftEndsAt = performance.now() + m.endsIn;
    const me = m.slots[m.you];
    const taken = new Map(m.slots.map((x, i) => [x.hero, i]));
    for (const c of this.dEl.grid.children) {
      const owner = taken.get(c.dataset.id);
      c.classList.toggle('on', owner === m.you);
      c.classList.toggle('taken', owner !== undefined && owner !== m.you);
      c.disabled = me.locked || (owner !== undefined && owner !== m.you);
    }
    const col = (team) => m.slots.map((x, i) => [x, i]).filter(([x]) => x.team === team).map(([x, i]) => {
      const d = x.hero && this.heroes.find((hh) => hh.id === x.hero);
      return `<div class="pslot ${i === m.you ? 'me' : ''} ${x.locked ? 'locked' : ''}">${d ? `<img src="${this.m.portraits.face[d.id]}">` : '<div class="ph">?</div>'}
        <div><b>${esc(x.bot ? 'AI Legend' : x.name)}</b><small>${d ? esc(d.name) : x.bot ? 'picks at the end' : 'choosing…'}${x.locked && !x.bot ? ' ✔' : ''}</small>${x.rank ? rankBadge(x.rank) : ''}</div></div>`;
    }).join('');
    this.dEl.blue.innerHTML = `<h3>Blue</h3>${col(0)}`;
    this.dEl.red.innerHTML = `<h3>Red</h3>${col(1)}`;
    const d = me.hero && this.heroes.find((x) => x.id === me.hero);
    this.dEl.pick.textContent = me.locked ? `Locked: ${d?.name} — waiting for others…` : d ? `Selected: ${d.name}` : 'Pick a legend';
    this.dEl.lock.disabled = me.locked || !me.hero;
  }

  // ---------------------------------------------------------------- match start
  onStart(m) {
    clearInterval(this.dTimer);
    this.state = 'match';
    if (!this.m.portraits) this.m.portraits = renderPortraits(this.heroes);
    const me = m.humans[m.local];
    const go = () => this.startOnline(this.online, m, this.m.portraits.face[me.heroId]);
    if (m.resume) go();
    else this.m.loading(m.blue, m.red, go, m.names);
  }

  // ---------------------------------------------------------------- results
  results(game, end, onLobby) {
    const me = this.api.user?.name;
    const r = (end?.results || []).find((x) => x.name === me);
    const win = game.winner === game.player.team;
    const s = h('div', 'screen result-screen ' + (win ? 'win' : 'lose'));
    const row = (u) => `<tr class="${u === game.player ? 'me' : ''}"><td>${esc(u.name)}${u.playerName ? ` <small>👤 ${esc(u.playerName)}</small>` : ' <small>AI</small>'}</td><td>${u.level}</td><td>${u.kills}/${u.deaths}/${u.assists}</td><td>${Math.round(u.goldEarned)}</td></tr>`;
    const tbl = (t) => `<table><tr><th>${t === 0 ? 'Blue' : 'Red'}</th><th>Lv</th><th>KDA</th><th>Gold</th></tr>${game.heroes.filter((x) => x.team === t).map(row).join('')}</table>`;
    const rk = r && r.mmr !== undefined && r.after ? `<div class="mmr ${r.delta >= 0 ? 'up' : 'down'}">${rankBadge(r.after, true)}${r.delta ? `<b>${r.delta > 0 ? '+' : ''}${r.delta} MMR</b>` : ''}${r.before?.label !== r.after.label ? `<small>${esc(r.before.label)} → ${esc(r.after.label)}</small>` : ''}</div>` : '';
    s.innerHTML = `<div class="res-title">${win ? 'VICTORY' : 'DEFEAT'}</div><div class="res-sub">${end?.reason === 'nexus' || !end ? '' : esc(end.reason) + ' · '}${mmss(game.time)} · ${game.kills[0]} – ${game.kills[1]}</div>
      ${rk}<div class="res-tables">${tbl(0)}${tbl(1)}</div><div class="row"><button class="big lobbyb">Back to Lobby</button></div>`;
    this.root.appendChild(s);
    s.querySelector('.lobbyb').onclick = async () => { this.click(); onLobby(); await this.refreshUser(); this.lobby(); };
  }

  // ---------------------------------------------------------------- leaderboard / history
  async leaderboard() {
    this.state = 'lb';
    this.loadingCard('Leaderboard');
    let list = [];
    try { list = (await this.api.leaderboard()).list; } catch (e) { this.toast(e.message); }
    this.m.clear();
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card online-card"><h2>🏆 Leaderboard</h2>
      ${list.length ? `<table class="lb-table"><tr><th>#</th><th>Player</th><th>Rank</th><th>Games</th><th>Win %</th></tr>${list.map((x) => `<tr class="${x.name === this.api.user?.name ? 'me' : ''}"><td>${x.pos}</td><td><a href="#" data-n="${esc(x.name)}">${esc(x.name)}</a></td><td>${rankBadge(x.rank)}</td><td>${x.games}</td><td>${Math.round(x.wins / x.games * 100)}%</td></tr>`).join('')}</table>` : '<p class="muted">No ranked games played yet. Be the first!</p>'}
      <button class="big ghost back">Back</button></div>`;
    this.root.appendChild(s);
    s.querySelectorAll('a[data-n]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); this.click(); this.history(a.dataset.n); }));
    s.querySelector('.back').onclick = () => { this.click(); this.lobby(); };
  }

  async history(name) {
    this.state = 'hist';
    this.loadingCard('Match History');
    let p = null;
    try { p = await this.api.profile(name); } catch (e) { this.toast(e.message); return this.lobby(); }
    this.m.clear();
    const hn = (id) => this.heroes.find((x) => x.id === id)?.name || id;
    const rows = p.matches.map((mt) => {
      const me = mt.players.find((x) => x.name === p.user.name);
      const won = me && me.team === mt.winner;
      return `<tr class="${won ? 'w' : 'l'}"><td>${won ? 'Victory' : 'Defeat'}</td><td>${mt.mode}</td><td>${me ? esc(hn(me.hero)) : ''}</td><td>${me ? `${me.k}/${me.d}/${me.a}` : ''}</td><td>${mmss(mt.duration)}</td><td>${me?.delta ? (me.delta > 0 ? '+' : '') + me.delta : ''}</td><td>${new Date(mt.at).toLocaleDateString()}</td></tr>`;
    }).join('');
    const s = h('div', 'screen info-screen');
    s.innerHTML = `<div class="info-card online-card"><div class="prof"><div class="avatar">${esc(p.user.name[0])}</div><div><h2>${esc(p.user.name)}</h2>${rankBadge(p.user.rank, true)}</div></div>
      ${rows ? `<table class="lb-table"><tr><th>Result</th><th>Mode</th><th>Legend</th><th>K/D/A</th><th>Time</th><th>MMR</th><th>Date</th></tr>${rows}</table>` : '<p class="muted">No matches yet.</p>'}
      <button class="big ghost back">Back</button></div>`;
    this.root.appendChild(s);
    s.querySelector('.back').onclick = () => { this.click(); this.lobby(); };
  }
}
