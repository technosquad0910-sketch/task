// Audio manager: WebAudio playback of the original OGG assets with simple
// distance attenuation. Subscribes to core game events.
import { ASSET_BASE } from '../render/materials.js';

const SFX = ['sword_swing', 'hit_flesh', 'hit_metal', 'arrow_shot', 'gun_shot', 'magic_cast', 'magic_bolt', 'explosion', 'big_explosion', 'heal', 'shield', 'frost', 'lightning', 'dash', 'blink', 'stun', 'level_up', 'gold', 'buy', 'tower_shot', 'tower_destroyed', 'minion_death', 'hero_death', 'monster_roar', 'recall', 'respawn', 'ui_click', 'ui_open', 'kill_announce', 'victory', 'defeat', 'ultimate', 'footstep'];

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.volume = { master: 0.8, sfx: 0.8, music: 0.45 };
    this.listener = { x: 0, z: 0 };
    this.music = null;
    this.lastPlay = {};
    this.ready = false;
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

  bindGame(game) {
    const P = () => game.player;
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
