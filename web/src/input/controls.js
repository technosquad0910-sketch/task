// Player input: virtual joystick + drag-to-aim skill buttons (touch), and
// WASD / mouse / hotkeys (desktop). Translates input into core game commands.
import { dist } from '../core/util.js';
import { autoTarget } from '../core/abilities.js';

export class PlayerController {
  constructor(game, view, hud) {
    this.game = game;
    this.view = view;
    this.hud = hud;
    this.keys = new Set();
    this.joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.aiming = null; // {idx, pointerId, sx, sy, cx, cy, mode:'touch'|'key'}
    this.attackHeld = false;
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, inside: false };
    this.enabled = true;
    this.bind();
  }

  get hero() { return this.game.player; }

  bind() {
    this._kd = (e) => this.onKey(e, true);
    this._ku = (e) => this.onKey(e, false);
    addEventListener('keydown', this._kd);
    addEventListener('keyup', this._ku);
    const cv = this.view.renderer.domElement;
    this._mm = (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true; };
    addEventListener('pointermove', this._mm);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') {
        const p = this.view.screenToGround(e.clientX, e.clientY);
        if (e.button === 2) { this.moveClick(p); }
        else if (e.button === 0) { this.clickTarget(p); }
      }
    });
    // joystick zone
    const jz = this.hud.el.joyZone;
    jz.addEventListener('pointerdown', (e) => {
      if (this.joy.active) return;
      e.preventDefault();
      jz.setPointerCapture(e.pointerId);
      this.joy = { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      this.hud.showJoystick(e.clientX, e.clientY, 0, 0);
    });
    jz.addEventListener('pointermove', (e) => {
      if (!this.joy.active || e.pointerId !== this.joy.id) return;
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
      const L = Math.hypot(dx, dy), R = 60;
      if (L > R) { dx *= R / L; dy *= R / L; }
      this.joy.x = dx / R; this.joy.y = dy / R;
      this.hud.showJoystick(this.joy.ox, this.joy.oy, dx, dy);
    });
    const end = (e) => { if (e.pointerId === this.joy.id) { this.joy.active = false; this.joy.x = this.joy.y = 0; this.hud.hideJoystick(); } };
    jz.addEventListener('pointerup', end);
    jz.addEventListener('pointercancel', end);

    // skill buttons
    this.hud.el.skillBtns.forEach((btn, idx) => this.bindSkillButton(btn, idx));
    const atk = this.hud.el.attackBtn;
    atk.addEventListener('pointerdown', (e) => { e.preventDefault(); this.attackHeld = true; this.doAttack(); atk.classList.add('pressed'); });
    const atkUp = () => { this.attackHeld = false; atk.classList.remove('pressed'); };
    atk.addEventListener('pointerup', atkUp); atk.addEventListener('pointercancel', atkUp); atk.addEventListener('pointerleave', atkUp);
    this.hud.el.spellBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.castSpell(); });
    this.hud.el.recallBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.issue({ t: 'recall' }); });
  }

  bindSkillButton(btn, idx) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const h = this.hero;
      if (!h.alive || h.skillLv[idx] <= 0) return;
      btn.setPointerCapture(e.pointerId);
      const r = btn.getBoundingClientRect();
      this.aiming = { idx, pointerId: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, dx: 0, dy: 0, mode: 'touch', moved: false };
      this.hud.showCancel(true);
    });
    btn.addEventListener('pointermove', (e) => {
      const a = this.aiming;
      if (!a || a.pointerId !== e.pointerId) return;
      a.dx = e.clientX - a.cx; a.dy = e.clientY - a.cy;
      if (Math.hypot(a.dx, a.dy) > 14) a.moved = true;
      a.overCancel = this.hud.isOverCancel(e.clientX, e.clientY);
    });
    const up = (e) => {
      const a = this.aiming;
      if (!a || a.pointerId !== e.pointerId) return;
      this.aiming = null;
      this.view.showAim(null);
      this.hud.showCancel(false);
      if (a.overCancel || e.type === 'pointercancel') return;
      this.castFromAim(a);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  }

  // Convert aim state to a world aim object
  aimWorld(a) {
    const h = this.hero;
    const def = h.abilityDef(a.idx);
    if (a.mode === 'key') {
      const p = this.view.screenToGround(this.mouse.x, this.mouse.y);
      return { x: p.x, z: p.z, explicit: true };
    }
    if (!a.moved) return { explicit: false };
    const L = Math.hypot(a.dx, a.dy);
    const ratio = Math.min(1, L / 110);
    const range = def.target === 'self' ? 0 : def.range;
    // screen up = -z (camera looks north)
    const nx = a.dx / L, nz = a.dy / L;
    const d = def.target === 'direction' ? range : Math.max(0.5, ratio * range);
    return { x: h.x + nx * d, z: h.z + nz * d, explicit: true };
  }

  castFromAim(a) {
    const h = this.hero;
    const def = h.abilityDef(a.idx);
    const w = this.aimWorld(a);
    let aim = {};
    if (def.target === 'unit') {
      // pick enemy nearest to aim point (or auto)
      let best = null, bd = 1e9;
      const px = w.explicit ? w.x : h.x, pz = w.explicit ? w.z : h.z;
      for (const u of this.game.units) {
        if (!this.game.canTarget(h, u) || u.kind === 'tower' || u.kind === 'nexus') continue;
        if (dist(h.x, h.z, u.x, u.z) > def.range + 2) continue;
        const d = dist(px, pz, u.x, u.z) - (u.kind === 'hero' ? 3 : 0);
        if (d < bd) { bd = d; best = u; }
      }
      if (best) aim.unit = best;
    } else if (w.explicit) aim = { x: w.x, z: w.z };
    const cmd = { t: 'cast', i: a.idx };
    if (aim.unit) cmd.u = aim.unit.id; else if (aim.x !== undefined) { cmd.x = aim.x; cmd.z = aim.z; }
    if (this.game.issue(cmd) === false) this.hud.flashSkill(a.idx);
  }

  castSpell() {
    const h = this.hero;
    let dx, dz;
    if (this.joy.active && (this.joy.x || this.joy.y)) { dx = this.joy.x; dz = this.joy.y; }
    else if (this.moveVec) { dx = this.moveVec.x; dz = this.moveVec.z; }
    else if (this.mouse.inside && !this.isTouch) { const p = this.view.screenToGround(this.mouse.x, this.mouse.y); dx = p.x - h.x; dz = p.z - h.z; }
    this.game.issue(dx !== undefined ? { t: 'spell', dx, dz } : { t: 'spell' });
  }

  pickAttackTarget() {
    const h = this.hero, g = this.game;
    const R = h.stats.range + 4;
    let best = null, bs = 1e9;
    for (const u of g.units) {
      if (!g.canTarget(h, u)) continue;
      const d = dist(h.x, h.z, u.x, u.z) - u.radius;
      if (d > R) continue;
      let s = d;
      if (u.kind === 'hero') s -= 6 + (1 - u.hpPct) * 4;
      else if (u.kind === 'tower' || u.kind === 'nexus') s += 2;
      if (s < bs) { bs = s; best = u; }
    }
    return best;
  }

  doAttack() {
    const h = this.hero;
    if (!h.alive) return;
    const cur = h.target;
    const t = cur && this.game.canTarget(h, cur) && dist(h.x, h.z, cur.x, cur.z) < h.stats.range + 5 ? cur : this.pickAttackTarget();
    if (!t) return;
    const now = performance.now();
    if (t === h.target && !h.goal && !h.moveDir) return;
    if (this._lastAtk && this._lastAtk.id === t.id && now - this._lastAtk.at < 300) return; // online: wait for the server
    this._lastAtk = { id: t.id, at: now };
    this.game.issue({ t: 'atk', id: t.id });
  }

  moveClick(p) {
    const h = this.hero;
    void h;
    this.game.issue({ t: 'go', x: p.x, z: p.z });
    this.view.effects.handle({ type: 'ring', x: p.x, z: p.z, radius: 0.8, color: '#7affb0', dur: 0.35 }, this.view);
  }
  clickTarget(p) {
    const h = this.hero, g = this.game;
    let best = null, bd = 2.5;
    for (const u of g.units) {
      if (!g.canTarget(h, u)) continue;
      const d = dist(p.x, p.z, u.x, u.z) - u.radius;
      if (d < bd) { bd = d; best = u; }
    }
    if (best) { void h; this.game.issue({ t: 'atk', id: best.id }); }
  }

  onKey(e, down) {
    if (!this.enabled) return;
    const k = e.key.toLowerCase();
    if (['input', 'textarea'].includes(document.activeElement?.tagName?.toLowerCase())) return;
    if (down) this.keys.add(k); else this.keys.delete(k);
    const skillKeys = { q: 0, e: 1, r: 2, 1: 0, 2: 1, 3: 2 };
    if (k in skillKeys) {
      const idx = skillKeys[k];
      if (down && (e.ctrlKey || e.altKey)) { e.preventDefault(); this.game.issue({ t: 'lvl', i: idx }); return; }
      if (down && !e.repeat) {
        if (this.hero.skillLv[idx] > 0) this.aiming = { idx, mode: 'key', moved: true };
      } else if (!down && this.aiming && this.aiming.mode === 'key' && this.aiming.idx === idx) {
        const a = this.aiming; this.aiming = null; this.view.showAim(null);
        this.castFromAim(a);
      }
      return;
    }
    if (!down) { if (k === ' ' || k === 'j') this.attackHeld = false; return; }
    if (e.repeat) return;
    if (k === ' ' || k === 'j') { e.preventDefault(); this.attackHeld = true; this.doAttack(); }
    else if (k === 'f') this.castSpell();
    else if (k === 'b') this.game.issue({ t: 'recall' });
    else if (k === 'p') this.hud.toggleShop();
    else if (k === 'tab') { e.preventDefault(); this.hud.toggleScore(); }
    else if (k === 'escape') this.hud.togglePause();
    else if (k === 'y') this.game.issue({ t: 'auto', on: !this.hero.autoPilot });
  }

  update(dt) {
    const h = this.hero;
    if (!this.enabled || !h) return;
    // movement vector
    let mx = 0, mz = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) mz -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) mz += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
    if (this.joy.active) { mx += this.joy.x; mz += this.joy.y; }
    const L = Math.hypot(mx, mz);
    if (L > 0.15 && !h.autoPilot) {
      this.moveVec = { x: mx / L, z: mz / L };
      this.sendMove(this.moveVec);
    } else {
      this.moveVec = null;
      if (!h.autoPilot) this.sendMove(null);
    }
    if (this.attackHeld && !this.moveVec && (!h.target || !this.game.canTarget(h, h.target))) this.doAttack();
    // aim indicator
    if (this.aiming) {
      const def = h.abilityDef(this.aiming.idx);
      const w = this.aimWorld(this.aiming);
      let pt = w.explicit ? w : null;
      if (!pt) { const t = autoTarget(this.game, h, def.range + 2); pt = t ? { x: t.x, z: t.z } : { x: h.x + Math.sin(h.face) * def.range, z: h.z + Math.cos(h.face) * def.range }; }
      this.view.showAim(h, def, pt);
    }
    this.view.audio && (this.view.audio.listener = { x: h.x, z: h.z });
  }

  // Movement direction is sent only when it changes (quantised to 64 directions),
  // so online play sends a handful of commands per second, not one per frame.
  sendMove(v) {
    const now = performance.now();
    if (!v) {
      if (this._mv === null) return;
      this._mv = null; this._mvAt = now;
      this.game.issue({ t: 'mv', x: 0, z: 0 });
      return;
    }
    const q = Math.round(Math.atan2(v.x, v.z) / (Math.PI * 2) * 64) & 63;
    const stale = this.game.net && this.hero.moveDir === null && now - (this._mvAt || 0) > 400; // resend if lost behind a server-side reset
    if (q === this._mv && !stale && (this.hero.moveDir || this.game.net)) return;
    if (this._mv !== null && this._mv !== undefined && q !== this._mv && now - (this._mvAt || 0) < 50) return;
    this._mv = q; this._mvAt = now;
    const a = q / 64 * Math.PI * 2;
    this.game.issue({ t: 'mv', x: Math.round(Math.sin(a) * 1000) / 1000, z: Math.round(Math.cos(a) * 1000) / 1000 });
  }

  dispose() {
    removeEventListener('keydown', this._kd);
    removeEventListener('keyup', this._ku);
    removeEventListener('pointermove', this._mm);
  }
}
