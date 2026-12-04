// Audio manager: WebAudio playback of the original OGG assets with simple
// distance attenuation. Subscribes to core game events.
import { ASSET_BASE } from '../render/materials.js';
import VOICE from '../../../data/voice.json';

const SFX = ['sword_swing', 'hit_flesh', 'hit_metal', 'arrow_shot', 'gun_shot', 'magic_cast', 'magic_bolt', 'explosion', 'big_explosion', 'heal', 'shield', 'frost', 'lightning', 'dash', 'blink', 'stun', 'level_up', 'gold', 'buy', 'tower_shot', 'tower_destroyed', 'minion_death', 'hero_death', 'monster_roar', 'recall', 'respawn', 'ui_click', 'ui_open', 'kill_announce', 'victory', 'defeat', 'ultimate', 'footstep'];

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.volume = { master: 0.8, sfx: 0.8, music: 0.45, voice: 0.9 };
    this.listener = { x: 0, z: 0 };
    this.music = null;
    this.lastPlay = {};
    this.ready = false;
    // voice channel: one clip at a time, priority queue (announcer > hero)
    this.voiceBuffers = new Map(); // file -> Promise<AudioBuffer|null>
    this.voiceNow = null;          // { src, g, prio, ends }
    this.voiceQueue = [];          // { file, prio, until, preempt }
    this.voiceNext = 0;            // earliest ctx time the next clip may start
    this.voiceCd = {};             // per hero-line cooldowns
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume.master;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.volume.sfx; this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.volume.music; this.musicGain.connect(this.master);
    this.voiceGain = this.ctx.createGain(); this.voiceGain.gain.value = this.volume.voice ?? 0.9; this.voiceGain.connect(this.master);
    this.loadAll();
  }
  async load(name) {
    if (this.buffers[name]) return this.buffers[name];
    try {
      const r = await fetch(ASSET_BASE + 'audio/' + name + '.mp3');
      if (!r.ok) return null;
      const ab = await r.arrayBuffer();
      const buf = await new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej));
      this.buffers[name] = buf;
      return buf;
    } catch { return null; }
  }
  async loadAll() {
    await Promise.all(SFX.map((s) => this.load('sfx_' + s)));
    this.ready = true;
  }
  setVolume(kind, v) {
    this.volume[kind] = v;
    if (!this.ctx) return;
    if (kind === 'master') this.master.gain.value = v;
    if (kind === 'sfx') this.sfxGain.gain.value = v;
    if (kind === 'music') this.musicGain.gain.value = v;
    if (kind === 'voice') this.voiceGain.gain.value = v;
  }
  play(name, x, z, vol = 1, opts = {}) {
    if (!this.ctx) return;
    const buf = this.buffers['sfx_' + name];
    if (!buf) return;
    const now = this.ctx.currentTime;
    const minGap = opts.gap ?? 0.04;
    if (this.lastPlay[name] && now - this.lastPlay[name] < minGap) return;
    this.lastPlay[name] = now;
    let g = vol;
    if (x !== undefined) {
      const d = Math.hypot(x - this.listener.x, z - this.listener.z);
      if (d > 40) return;
      g *= Math.max(0, 1 - d / 40) ** 1.5;
    }
    if (g < 0.02) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 0.94 + Math.random() * 0.12;
    const gain = this.ctx.createGain();
    gain.gain.value = g;
    src.connect(gain).connect(this.sfxGain);
    src.start();
  }
  async playMusic(name) {
    if (!this.ctx) return;
    if (this.musicName === name) return;
    this.musicName = name;
    const buf = await this.load(name);
    if (!buf || this.musicName !== name) return;
    if (this.music) { const old = this.music; old.g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 1); setTimeout(() => old.s.stop(), 1100); }
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 1.5);
    s.connect(g).connect(this.musicGain);
    s.start();
    this.music = { s, g };
  }
  stopMusic() { if (this.music) { this.music.s.stop(); this.music = null; this.musicName = null; } }

  // ---- voice lines (data/voice.json, assets/audio/voice/*.mp3), loaded lazily ----
  voiceLine(heroId, kind) {
    const g = heroId === 'announcer' ? VOICE.announcer : VOICE.heroes && VOICE.heroes[heroId];
    return (g && g.lines && g.lines[kind]) || null;
  }
  loadVoice(file) {
    if (!this.ctx || !file) return Promise.resolve(null);
    let p = this.voiceBuffers.get(file);
    if (!p) {
      p = fetch(ASSET_BASE + file)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab ? new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)) : null))
        .catch(() => null);
      this.voiceBuffers.set(file, p);
    }
    return p;
  }
  preloadVoices(heroId) {
    const g = heroId === 'announcer' ? VOICE.announcer : VOICE.heroes && VOICE.heroes[heroId];
    if (g && g.lines) for (const k in g.lines) this.loadVoice(g.lines[k].file);
  }
  /** Hero voice line ('select','move','ultimate','kill','death','respawn','recall'). Never throws. */
  playVoice(heroId, kind, opts = {}) {
    try {
      const line = this.voiceLine(heroId, kind);
      if (!line || !this.ctx) return false;
      const now = this.ctx.currentTime;
      const key = heroId + ':' + kind;
      if (opts.cooldown && this.voiceCd[key] && now < this.voiceCd[key]) return false;
      if (opts.cooldown) this.voiceCd[key] = now + opts.cooldown;
      if (kind === 'select') { this.voiceQueue.length = 0; this.stopVoice(); this.voiceNext = 0; } // hero-select clicks replace each other
      return this.queueVoice({ file: line.file, prio: opts.prio ?? 1, until: now + (opts.maxWait ?? 2.5), preempt: !!opts.preempt });
    } catch { return false; }
  }
  /** Announcer line (see data/voice.json announcer.lines). Preempts hero lines. Never throws. */
  announce(kind, opts = {}) {
    try {
      const line = this.voiceLine('announcer', kind);
      if (!line || !this.ctx) return false;
      return this.queueVoice({ file: line.file, prio: opts.prio ?? 2, until: this.ctx.currentTime + (opts.maxWait ?? 4), preempt: opts.preempt ?? true });
    } catch { return false; }
  }
  queueVoice(item) {
    this.loadVoice(item.file);
    const q = this.voiceQueue;
    if (q.some((v) => v.file === item.file)) return false;
    q.push(item);
    q.sort((a, b) => b.prio - a.prio || a.until - b.until);
    if (q.length > 4) q.length = 4; // bursts (e.g. multikills) never back up
    this.pumpVoice();
    return true;
  }
  async pumpVoice() {
    if (!this.ctx || this.voicePumping) return;
    this.voicePumping = true;
    try {
      for (;;) {
        const q = this.voiceQueue;
        const now = this.ctx.currentTime;
        while (q.length && q[0].until < now) q.shift();
        if (!q.length) break;
        const item = q[0];
        const cur = this.voiceNow;
        if (cur && now < cur.ends) {
          if (item.preempt && item.prio > cur.prio) this.stopVoice(0.06);
          else { this.voiceLater(Math.max(30, (cur.ends - now) * 1000 + 30)); break; }
        } else if (now < this.voiceNext) { this.voiceLater((this.voiceNext - now) * 1000 + 20); break; }
        const buf = await this.loadVoice(item.file);
        const i = q.indexOf(item);
        if (i < 0) continue; // dropped while loading
        if (!buf) { q.splice(i, 1); continue; } // missing / undecodable file: skip silently
        if (this.voiceNow && this.ctx.currentTime < this.voiceNow.ends && !(item.preempt && item.prio > this.voiceNow.prio)) continue;
        q.splice(i, 1);
        if (item.until < this.ctx.currentTime) continue;
        this.stopVoice(0.06);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        src.connect(g).connect(this.voiceGain);
        src.start();
        const t = this.ctx.currentTime;
        this.voiceNow = { src, g, prio: item.prio, ends: t + buf.duration };
        this.voiceNext = t + buf.duration + 0.25; // small gap between consecutive lines
      }
    } catch { /* voice is cosmetic: never break the game */ } finally { this.voicePumping = false; }
  }
  voiceLater(ms) {
    clearTimeout(this.voiceTimer);
    this.voiceTimer = setTimeout(() => { this.voiceTimer = null; this.pumpVoice(); }, ms);
  }
  stopVoice(fade = 0.05) {
    const v = this.voiceNow;
    if (!v || !this.ctx) return;
    this.voiceNow = null;
    try {
      const t = this.ctx.currentTime;
      v.g.gain.setValueAtTime(v.g.gain.value, t);
      v.g.gain.linearRampToValueAtTime(0, t + fade);
      v.src.stop(t + fade + 0.01);
    } catch { /* already stopped */ }
  }

  bindVoices(game) {
    const P = () => game.player;
    const mine = (u) => u && u === P();
    const pid = () => P() && P().heroId;
    const recent = new Map(); // killer id -> kill times (multikill window)
    let firstBlood = false, minions = false;
    this.voiceQueue.length = 0; this.stopVoice(); this.voiceCd = {};
    this.preloadVoices('announcer');
    if (pid()) this.preloadVoices(pid());
    setTimeout(() => { if (!game.over) this.announce('welcome', { maxWait: 6 }); }, 600);
    game.on('spawn', (e) => {
      if (!minions && e.unit.kind === 'minion') { minions = true; this.announce('minions'); }
    });
    game.on('cast', (e) => { if (e.index === 2 && mine(e.unit)) this.playVoice(pid(), 'ultimate', { cooldown: 4, maxWait: 0.8 }); });
    game.on('attack', (e) => {
      if (mine(e.unit) && e.target && e.target.kind === 'hero' && e.target.team !== e.unit.team) this.playVoice(pid(), 'move', { cooldown: 25, maxWait: 0.5 });
    });
    game.on('respawn', (e) => { if (mine(e.unit)) this.playVoice(pid(), 'respawn', { cooldown: 5, maxWait: 2 }); });
    game.on('recallStart', (e) => { if (mine(e.unit)) this.playVoice(pid(), 'recall', { cooldown: 8, maxWait: 1 }); });
    game.on('death', (e) => {
      const u = e.unit, p = P();
      if (!p) return;
      if (mine(u)) this.playVoice(pid(), 'death', { maxWait: 1 });
      else if (u.kind === 'tower') this.announce(u.team === p.team ? 'turret_ally' : 'turret_enemy');
      else if (u.kind === 'monster' && (u.monsterType === 'golem' || u.monsterType === 'wyrm')) {
        const k = e.killerHero || e.killer;
        const team = k ? k.team : -1;
        this.announce(u.monsterType + (team === p.team ? '_ally' : '_enemy'));
      }
    });
    game.on('heroKill', (e) => {
      const p = P();
      if (!p) return;
      const k = e.killer && e.killer.kind === 'hero' ? e.killer : null;
      const t = game.time;
      let n = 0;
      if (k) {
        const arr = (recent.get(k.id) || []).filter((x) => t - x < 10);
        arr.push(t); recent.set(k.id, arr); n = arr.length;
      }
      if (!firstBlood) { firstBlood = true; if (k) { this.announce('first_blood', { prio: 3 }); if (mine(k)) this.playVoice(pid(), 'kill', { maxWait: 6 }); return; } }
      if (n >= 3) this.announce('triple_kill', { prio: 3 });
      else if (n === 2) this.announce('double_kill', { prio: 3 });
      else if (k && k.streak >= 5) this.announce('unstoppable');
      else if (k && k.streak === 3) this.announce('killing_spree');
      else if (mine(e.victim)) this.announce('you_slain', { preempt: false });
      else this.announce(e.victim.team === p.team ? 'ally_slain' : 'enemy_slain');
      if (mine(k)) this.playVoice(pid(), 'kill', { maxWait: 6 });
    });
    game.on('gameOver', (e) => {
      this.voiceQueue.length = 0;
      this.announce(P() && e.winner === P().team ? 'victory' : 'defeat', { prio: 5, maxWait: 8 });
    });
  }

  bindGame(game) {
    const P = () => game.player;
    this.bindVoices(game);
    game.on('attack', (e) => {
      const u = e.unit;
      if (u.kind === 'hero') {
        const model = u.def.model;
        const s = model === 'archer' ? 'arrow_shot' : model === 'gunner' ? 'gun_shot' : u.melee ? 'sword_swing' : 'magic_bolt';
        this.play(s, u.x, u.z, u === P() ? 0.8 : 0.5);
      } else if (u.kind === 'tower' || u.kind === 'nexus') this.play('tower_shot', u.x, u.z, 0.7, { gap: 0.1 });
      else if (u.kind === 'minion' && Math.random() < 0.25) this.play(u.melee ? 'sword_swing' : 'magic_bolt', u.x, u.z, 0.2, { gap: 0.12 });
    });
    game.on('damage', (e) => {
      if (!e.attack || !e.target) return;
      const t = e.target;
      if (e.src === P() || t === P()) this.play(t.kind === 'tower' ? 'hit_metal' : 'hit_flesh', t.x, t.z, 0.55, { gap: 0.06 });
    });
    game.on('cast', (e) => {
      const u = e.unit;
      const a = u.abilityDef(e.index);
      let s = 'magic_cast';
      const id = a.id;
      if (/kaelen_1|thorne_1|ryn_2|bram_u/.test(id)) s = 'dash';
      else if (/vex_1|vex_2/.test(id)) s = 'blink';
      else if (/lyra_2/.test(id)) s = 'frost';
      else if (/bram_1/.test(id)) s = 'lightning';
      else if (/mira_1|mira_u/.test(id)) s = 'heal';
      else if (/kaelen_2|thorne_2/.test(id)) s = 'shield';
      else if (/seren|ryn_1/.test(id)) s = u.def.model === 'gunner' ? 'gun_shot' : 'arrow_shot';
      else if (/grak_1/.test(id)) s = 'sword_swing';
      this.play(s, u.x, u.z, u === P() ? 0.9 : 0.6);
      if (e.index === 2) this.play('ultimate', u.x, u.z, u === P() ? 0.8 : 0.5);
    });
    game.on('death', (e) => {
      const u = e.unit;
      if (u.kind === 'minion') this.play('minion_death', u.x, u.z, 0.4, { gap: 0.1 });
      else if (u.kind === 'hero') this.play('hero_death', u.x, u.z, 0.9);
      else if (u.kind === 'tower' || u.kind === 'nexus') this.play('tower_destroyed', u.x, u.z, 1);
      else if (u.kind === 'monster') this.play('monster_roar', u.x, u.z, 0.8);
    });
    game.on('heroKill', () => this.play('kill_announce', undefined, undefined, 0.8));
    game.on('levelUp', (e) => { if (e.unit === P()) this.play('level_up'); });
    game.on('gold', (e) => { if (e.unit === P()) this.play('gold', undefined, undefined, 0.35, { gap: 0.08 }); });
    game.on('buy', (e) => { if (e.unit === P()) this.play('buy'); });
    game.on('recallStart', (e) => { if (e.unit === P()) this.play('recall'); });
    game.on('respawn', (e) => { if (e.unit === P()) this.play('respawn'); });
    game.on('spell', (e) => this.play(e.spell === 'flash' ? 'blink' : 'heal', e.unit.x, e.unit.z, 0.8));
    game.on('vfx', (e) => {
      if (e.type === 'explosion' && e.radius > 3.5) this.play('explosion', e.x, e.z, 0.7, { gap: 0.08 });
      else if (e.type === 'quake') this.play('big_explosion', e.x, e.z, 0.7, { gap: 0.1 });
      else if (e.type === 'lightning') this.play('lightning', e.x, e.z, 0.6, { gap: 0.1 });
    });
    game.on('spawn', (e) => { if (e.unit.kind === 'monster' && (e.unit.monsterType === 'wyrm' || e.unit.monsterType === 'golem')) this.play('monster_roar', undefined, undefined, 0.6); });
  }
}
