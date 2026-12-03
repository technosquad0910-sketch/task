// GameView: renders a core Game. Owns the THREE scene, camera, unit visuals,
// procedural animation, projectiles, health bars, floating combat text.
import * as THREE from 'three';
import { buildTerrain, heightAt } from './terrain.js';
import { buildHeroModel, buildMinionModel, buildTowerModel, buildNexusModel, buildMonsterModel } from './models.js';
import { Particles, Effects } from './vfx.js';
import { glow, ringSprite, discSprite } from './materials.js';

const QUALITY = {
  low: { pr: 0.75, shadows: false, shadowSize: 512, aa: false },
  medium: { pr: 1, shadows: true, shadowSize: 1024, aa: false },
  high: { pr: Math.min(2, window.devicePixelRatio || 1), shadows: true, shadowSize: 2048, aa: true },
};

export class GameView {
  constructor(canvas, game, opts = {}) {
    this.game = game;
    this.quality = opts.quality || 'medium';
    const Q = QUALITY[this.quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Q.pr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = Q.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7fb4d8');
    this.scene.fog = new THREE.Fog('#9cc6dc', 70, 150);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
    this.camOffset = new THREE.Vector3(0, 24, 15.5);
    this.camZoom = 1;
    this.shake = 0;

    const hemi = new THREE.HemisphereLight('#dfefff', '#4a6a3a', 1.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    sun.position.set(-30, 60, 20);
    sun.castShadow = Q.shadows;
    sun.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
    const sc = sun.shadow.camera;
    sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 10; sc.far = 140;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    this.sun = sun;

    this.terrain = buildTerrain(this.scene, game, this.quality);
    this.particles = new Particles(this.scene);
    this.effects = new Effects(this.scene, this.particles);
    this.units = new Map();
    this.projs = new Map();
    this.labelLayer = opts.labelLayer;
    this.texts = [];
    this.focus = new THREE.Vector3();
    this.camFree = null; // free camera (minimap drag)

    // health bars: instanced quads
    this.maxBars = 260;
    const barGeo = new THREE.PlaneGeometry(1, 1);
    this.barBg = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: '#141414', depthTest: false }), this.maxBars);
    this.barFg = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: '#fff', depthTest: false }), this.maxBars);
    this.barMp = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: '#fff', depthTest: false }), this.maxBars);
    [this.barBg, this.barFg, this.barMp].forEach((b, i) => { b.frustumCulled = false; b.renderOrder = 10 + i; this.scene.add(b); });
    this.barFg.setColorAt(0, new THREE.Color()); this.barMp.setColorAt(0, new THREE.Color());

    // aim indicators
    this.aim = new THREE.Group();
    const rangeRing = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringSprite(), color: '#9fd8ff', transparent: true, opacity: 0.6, depthWrite: false }));
    const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.35, depthWrite: false }));
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: discSprite(), color: '#9fd8ff', transparent: true, opacity: 0.6, depthWrite: false }));
    this.aim.add(rangeRing, arrow, spot);
    this.aimParts = { rangeRing, arrow, spot };
    this.aim.visible = false;
    this.scene.add(this.aim);
    // player selection ring
    this.selRing = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringSprite(), color: '#5affb0', transparent: true, opacity: 0.8, depthWrite: false }));
    this.scene.add(this.selRing);
    this.targetRing = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringSprite(), color: '#ff4a4a', transparent: true, opacity: 0.9, depthWrite: false }));
    this.scene.add(this.targetRing);

    game.on('vfx', (e) => this.effects.handle(e, this));
    game.on('damage', (e) => this.onDamage(e));
    game.on('heal', (e) => { if (e.target.kind === 'hero' && e.amount > 30) this.floatText(e.target, '+' + Math.round(e.amount), '#6aff8a', 0.9); });
    game.on('gold', (e) => { if (e.unit === game.player && e.amount >= 20) this.floatText(e.unit, '+' + Math.round(e.amount) + 'g', '#ffd84a', 0.8, 2.6); });
    game.on('levelUp', (e) => { const v = this.units.get(e.unit.id); if (v) { this.particles.burst(e.unit.x, 0.3, e.unit.z, '#ffe27a', 30, { speed: 1.5, vy: 6, size: 0.8, life: 1, spread: 1.6, grav: 0 }); this.effects.handle({ type: 'ring', x: e.unit.x, z: e.unit.z, radius: 2.5, color: '#ffe27a', dur: 0.8 }, this); } });
    game.on('shake', (e) => { if (this.nearPlayer(e)) this.shake = Math.max(this.shake, e.power); });
    game.on('death', (e) => this.onDeath(e));
    game.on('recallStart', (e) => { this.effects.handle({ type: 'aura', unit: e.unit, color: '#7ad0ff', dur: game.balance.recallTime }, this); });
    game.on('respawn', (e) => this.effects.handle({ type: 'blink', x: e.unit.x, z: e.unit.z, color: '#ffffff' }, this));
    this.resize();
  }

  nearPlayer() { return true; }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // portrait screens need a wider view
    this.camera.fov = w < h ? 60 : 42;
    this.camera.updateProjectionMatrix();
    this.particles.mat.uniforms.scale.value = h * 0.9;
  }

  // ------------------------------------------------------------ unit visuals
  ensureUnit(u) {
    let v = this.units.get(u.id);
    if (v) return v;
    let m;
    if (u.kind === 'hero') m = buildHeroModel(u.def);
    else if (u.kind === 'minion') m = buildMinionModel(u.minionType, u.team, u.superMinion);
    else if (u.kind === 'tower') m = buildTowerModel(u.team, u.tier);
    else if (u.kind === 'nexus') m = buildNexusModel(u.team);
    else m = buildMonsterModel(u.monsterType);
    const root = new THREE.Group();
    root.add(m.root);
    const vis = u.kind === 'hero' ? 1.35 : u.kind === 'minion' ? 1.2 : 1;
    m.root.scale.multiplyScalar(vis);
    this.scene.add(root);
    // team ring under heroes
    if (u.kind === 'hero') {
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringSprite(), color: u.team === 0 ? '#4aa8ff' : '#ff4a4a', transparent: true, opacity: 0.7, depthWrite: false }));
      ring.position.y = 0.06;
      root.add(ring);
      if (this.labelLayer) {
        const el = document.createElement('div');
        el.className = 'unit-label ' + (u.team === 0 ? 'blue' : 'red') + (u.isPlayer ? ' me' : '');
        el.innerHTML = `<span class="lv">1</span>${u.name}`;
        this.labelLayer.appendChild(el);
        v = { label: el };
      }
    }
    v = { ...(v || {}), root, model: m, phase: Math.random() * 6, deathT: 0, shownLv: 0 };
    root.position.set(u.x, heightAt(u.x, u.z), u.z);
    this.units.set(u.id, v);
    return v;
  }

  removeUnit(id) {
    const v = this.units.get(id);
    if (!v) return;
    this.scene.remove(v.root);
    if (v.label) v.label.remove();
    this.units.delete(id);
  }

  onDeath(e) {
    const u = e.unit;
    const col = u.kind === 'hero' ? u.def.colors.accent : u.kind === 'tower' || u.kind === 'nexus' ? (u.team === 0 ? '#5ab4ff' : '#ff5a5a') : '#ffffff';
    if (u.kind === 'tower' || u.kind === 'nexus') {
      this.effects.handle({ type: 'explosion', x: u.x, z: u.z, radius: u.kind === 'nexus' ? 10 : 6, color: '#ffb04a' }, this);
      this.particles.burst(u.x, 4, u.z, '#8a7a6a', 60, { speed: 7, size: 2, life: 1.4, spread: 3, grav: -8 });
      this.particles.burst(u.x, 6, u.z, col, 40, { speed: 9, size: 1.2, life: 1, spread: 2 });
      this.shake = Math.max(this.shake, 0.9);
    } else {
      this.particles.burst(u.x, 1, u.z, col, u.kind === 'hero' ? 30 : 8, { speed: 3, size: 0.9, life: 0.7 });
    }
  }

  onDamage(e) {
    const t = e.target;
    if (!t || e.amount < 1) return;
    const p = this.game.player;
    const involvesPlayer = e.src === p || t === p;
    if (!involvesPlayer && t.kind !== 'hero') return;
    if (!involvesPlayer && Math.random() < 0.5) return;
    let color = e.dtype === 'magic' ? '#c79bff' : e.dtype === 'true' ? '#ffffff' : '#ffb84a';
    if (t === p) color = '#ff5a5a';
    this.floatText(t, (e.crit ? '✦' : '') + Math.round(e.amount), color, e.crit ? 1.35 : t === p ? 0.9 : 1);
  }

  floatText(u, text, color, scale = 1, yOff = 2.2) {
    if (!this.labelLayer || this.texts.length > 50) return;
    const el = document.createElement('div');
    el.className = 'float-text';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = 15 * scale + 'px';
    this.labelLayer.appendChild(el);
    this.texts.push({ el, x: u.x + (Math.random() - 0.5) * 0.8, y: heightAt(u.x, u.z) + yOff + (u.kind === 'tower' ? 6 : 0), z: u.z, t: 0, dur: 0.9 });
  }

  // ------------------------------------------------------------ per-frame
  render(dt, alpha) {
    const g = this.game;
    const seen = new Set();
    let bar = 0;
    const mtx = new THREE.Matrix4();
    const q = this.camera.quaternion;
    const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
    const colHp = new THREE.Color();
    const W = this.renderer.domElement.clientWidth, H = this.renderer.domElement.clientHeight;
    const proj = new THREE.Vector3();
    const camPos = this.camera.position;
    const viewR2 = 70 * 70;

    g.updateVision(g.player.team);
    for (const u of g.units) {
      seen.add(u.id);
      const v = this.ensureUnit(u);
      const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha;
      const near = u === g.player || (x - this.focus.x) ** 2 + (z - this.focus.z) ** 2 < viewR2;
      v.root.visible = near && u.seen !== false && !(u.kind === 'hero' && u.respawnTimer > 0 && !u.alive && v.deathT > 2.5);
      if (!near) { if (v.label) v.label.style.display = 'none'; continue; }
      const gy = heightAt(x, z);
      v.root.position.set(x, gy + (u.y || 0), z);
      // smooth facing
      const cur = v.root.rotation.y;
      let d = u.face - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (!u.static) v.root.rotation.y = cur + d * Math.min(1, dt * 14);
      this.animate(u, v, dt);

      // stealth visuals
      const stealth = u.untargetable;
      if (stealth !== v.stealth) {
        v.stealth = stealth;
        v.root.traverse((o) => { if (o.isMesh && o.material) { if (stealth) { o.userData.mat = o.material; o.material = glow('#8a6aff', u.team === g.player.team ? 0.35 : 0.08); } else if (o.userData.mat) o.material = o.userData.mat; } });
      }
      const enlarge = u.buffs.find((b) => b.enlarge);
      const tgtScale = enlarge ? enlarge.enlarge : 1;
      v.root.scale.setScalar(v.root.scale.x + (tgtScale - v.root.scale.x) * Math.min(1, dt * 6));

      // health bar
      const showBar = u.alive && u.seen !== false && (u.kind !== 'monster' || u.hp < u.stats.hp) && !(stealth && u.team !== g.player.team) && bar < this.maxBars;
      if (showBar) {
        const big = u.kind === 'hero';
        const hgt = u.kind === 'tower' ? 9.5 : u.kind === 'nexus' ? 11 : u.kind === 'hero' ? 3.9 : u.kind === 'monster' ? (u.monsterType === 'wyrm' ? 6 : u.monsterType === 'golem' ? 6 : 3) : 2.2;
        const w = big ? 2.4 : u.kind === 'tower' || u.kind === 'nexus' ? 4 : u.kind === 'monster' ? 2.4 : 1.4;
        const hgtPx = big ? 0.26 : 0.16;
        tmpV.set(x, gy + hgt, z);
        tmpS.set(w + 0.12, hgtPx + 0.1, 1);
        mtx.compose(tmpV, q, tmpS);
        this.barBg.setMatrixAt(bar, mtx);
        const pct = Math.max(0, u.hp / u.stats.hp);
        // left-anchored fill
        const off = new THREE.Vector3((-w * (1 - pct)) / 2, 0, 0.01).applyQuaternion(q);
        tmpV.set(x + off.x, gy + hgt + off.y, z + off.z);
        tmpS.set(Math.max(0.001, w * pct), hgtPx, 1);
        mtx.compose(tmpV, q, tmpS);
        this.barFg.setMatrixAt(bar, mtx);
        if (u === g.player) colHp.set('#4aff7a');
        else if (u.team === g.player.team) colHp.set('#3d9cff');
        else if (u.team === 2) colHp.set('#e8c04a');
        else colHp.set('#ff4040');
        this.barFg.setColorAt(bar, colHp);
        // mana / shield strip for heroes
        if (big) {
          const sh = u.shieldTotal;
          const mp = sh > 0 ? Math.min(1, sh / u.stats.hp * 3) : u.stats.mana > 0 ? u.mana / u.stats.mana : 0;
          const off2 = new THREE.Vector3((-w * (1 - mp)) / 2, -0.22, 0.01).applyQuaternion(q);
          tmpV.set(x + off2.x, gy + hgt + off2.y, z + off2.z);
          tmpS.set(Math.max(0.001, w * mp), 0.09, 1);
          mtx.compose(tmpV, q, tmpS);
          this.barMp.setMatrixAt(bar, mtx);
          this.barMp.setColorAt(bar, colHp.set(sh > 0 ? '#ffffff' : '#4ab8ff'));
        } else {
          tmpS.set(0, 0, 0); mtx.compose(tmpV, q, tmpS); this.barMp.setMatrixAt(bar, mtx);
        }
        bar++;
      }
      // hero labels
      if (v.label) {
        const show = u.alive && u.seen !== false && !(stealth && u.team !== g.player.team);
        if (show) {
          proj.set(x, gy + 4.5, z).project(this.camera);
          v.label.style.display = proj.z < 1 ? '' : 'none';
          v.label.style.transform = `translate(${((proj.x + 1) / 2) * W}px, ${((1 - proj.y) / 2) * H}px) translate(-50%, -100%)`;
          if (v.shownLv !== u.level) { v.shownLv = u.level; v.label.firstChild.textContent = u.level; }
        } else v.label.style.display = 'none';
      }
    }
    this.barBg.count = this.barFg.count = this.barMp.count = bar;
    this.barBg.instanceMatrix.needsUpdate = this.barFg.instanceMatrix.needsUpdate = this.barMp.instanceMatrix.needsUpdate = true;
    if (this.barFg.instanceColor) this.barFg.instanceColor.needsUpdate = true;
    if (this.barMp.instanceColor) this.barMp.instanceColor.needsUpdate = true;
    for (const id of [...this.units.keys()]) if (!seen.has(id)) this.removeUnit(id);

    this.renderProjectiles(alpha, dt);

    // floating texts
    for (const t of this.texts) {
      t.t += dt;
      proj.set(t.x, t.y + t.t * 1.6, t.z).project(this.camera);
      t.el.style.transform = `translate(${((proj.x + 1) / 2) * W}px, ${((1 - proj.y) / 2) * H}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.3 - t.t) * 1.5})`;
      t.el.style.opacity = String(Math.min(1, (t.dur - t.t) * 4));
    }
    this.texts = this.texts.filter((t) => { if (t.t >= t.dur) { t.el.remove(); return false; } return true; });

    // player ring + target ring
    const p = g.player;
    const pv = this.units.get(p.id);
    if (pv) {
      this.selRing.visible = p.alive;
      this.selRing.position.set(pv.root.position.x, pv.root.position.y + 0.08, pv.root.position.z);
      this.selRing.rotation.y += dt;
      const t = p.target;
      const tv = t && t.alive ? this.units.get(t.id) : null;
      this.targetRing.visible = !!tv;
      if (tv) { this.targetRing.position.set(tv.root.position.x, tv.root.position.y + 0.1, tv.root.position.z); const s = (t.radius + 0.6); this.targetRing.scale.set(s, 1, s); }
    }

    // camera follow
    const fx = this.camFree ? this.camFree.x : pv ? pv.root.position.x : 0;
    const fz = this.camFree ? this.camFree.z : pv ? pv.root.position.z : 0;
    this.focus.x += (fx - this.focus.x) * Math.min(1, dt * 8);
    this.focus.z += (fz - this.focus.z) * Math.min(1, dt * 8);
    this.focus.y = heightAt(this.focus.x, this.focus.z);
    const off = this.camOffset.clone().multiplyScalar(this.camZoom);
    this.camera.position.set(this.focus.x + off.x, this.focus.y + off.y, this.focus.z + off.z);
    if (this.shake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.pow(0.02, dt);
    }
    this.camera.lookAt(this.focus.x, this.focus.y, this.focus.z - 1.5);
    this.sun.position.set(this.focus.x - 30, 60, this.focus.z + 20);
    this.sun.target.position.copy(this.focus);

    this.effects.update(dt, (u) => { const v = this.units.get(u.id); return v ? v.root.position : null; });
    this.particles.update(dt);
    this.terrain.update(g.time);
    void camPos;
    this.renderer.render(this.scene, this.camera);
  }

  renderProjectiles(alpha) {
    const g = this.game;
    const seen = new Set();
    for (const p of g.projectiles) {
      if (!p.alive) continue;
      seen.add(p.id);
      let v = this.projs.get(p.id);
      if (!v) {
        v = this.makeProjectile(p);
        this.projs.set(p.id, v);
        this.scene.add(v);
      }
      const x = p.px + (p.x - p.px) * alpha, z = p.pz + (p.z - p.pz) * alpha;
      const y = heightAt(x, z) + (p.homing ? Math.max(1.2, (p.y || 1.3) * Math.min(1, Math.hypot(p.homing.x - p.x, p.homing.z - p.z) / 6)) : p.y || 1.2);
      v.position.set(x, y, z);
      if (p.dx !== undefined) v.rotation.y = Math.atan2(p.dx, p.dz);
      v.userData.spin && (v.rotation.x += 0.3);
      if (Math.random() < 0.7) this.particles.emit(x, y, z, p.color || '#fff', { speed: 0.4, size: (p.size || 0.6) * 0.9, life: 0.25, grav: 0 });
    }
    for (const [id, v] of this.projs) if (!seen.has(id)) { this.scene.remove(v); this.projs.delete(id); }
  }

  makeProjectile(p) {
    const c = p.color || '#ffffff';
    const grp = new THREE.Group();
    const s = p.size || 0.5;
    switch (p.visual) {
      case 'arrow': case 'bigArrow': {
        const L = p.visual === 'bigArrow' ? 3 : 1.2;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s * 2, 0.04 * s * 2, L, 5).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f4e8c8' }));
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.12 * s * 2, 0.35 * s * 2, 5).rotateX(Math.PI / 2), glow(c));
        head.position.z = L / 2;
        grp.add(shaft, head);
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.35 * s * 2, 8, 6), glow(c, 0.35)));
        break;
      }
      case 'hammer': {
        grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: '#8a8f9a', metalness: 0.8, roughness: 0.3 })));
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), glow(c, 0.4)));
        grp.userData.spin = true;
        break;
      }
      case 'cannon':
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshStandardMaterial({ color: '#333' })));
        break;
      case 'tower':
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), glow(c)));
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), glow(c, 0.35)));
        break;
      default:
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.22 * Math.max(1, s * 1.6), 8, 6), glow('#ffffff')));
        grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.45 * Math.max(1, s * 1.6), 8, 6), glow(c, 0.55)));
    }
    return grp;
  }

  // ------------------------------------------------------------ procedural animation
  animate(u, v, dt) {
    const m = v.model, P = m.P;
    if (!u.alive) {
      v.deathT += dt;
      if (u.kind === 'tower' || u.kind === 'nexus') {
        m.root.position.y = Math.max(-6, -v.deathT * 4);
        m.root.rotation.z = Math.min(0.3, v.deathT * 0.3);
      } else {
        m.root.rotation.x = Math.min(Math.PI / 2, v.deathT * 5) * -1;
        m.root.position.y = -Math.max(0, v.deathT - 0.8) * 1.2;
      }
      return;
    }
    if (v.deathT > 0) { v.deathT = 0; m.root.rotation.set(0, 0, 0); m.root.position.y = 0; }
    const t = this.game.time;
    if (m.type === 'tower') {
      P.crystal.rotation.y += dt * 1.2;
      P.crystal.position.y = 7 + Math.sin(t * 2 + u.id) * 0.25;
      P.ring.rotation.z += dt * 2;
      P.light.material = P.light.material; // static
      return;
    }
    if (m.type === 'nexus') {
      P.core.rotation.y += dt * 0.6;
      P.shards.rotation.y -= dt * 0.8;
      P.core.position.y = 5.5 + Math.sin(t * 1.5) * 0.3;
      return;
    }
    const moving = u.moving && !u.stunned;
    const ms = u.stats.ms * u.slowMult();
    if (moving) v.phase += dt * ms * 1.5; else v.phase += dt * 1.2;
    const sw = moving ? Math.sin(v.phase) : 0;
    const atkT = u.animAttack > 0 ? u.animAttack : 9;
    const atkK = atkT < 0.45 ? Math.sin((atkT / 0.45) * Math.PI) : 0;
    const castT = u.animCast > 0 ? u.animCast : 9;
    const castK = castT < 0.5 ? Math.sin((castT / 0.5) * Math.PI) : 0;

    if (m.type === 'humanoid') {
      const bob = moving ? Math.abs(Math.cos(v.phase)) * 0.08 : Math.sin(t * 2 + u.id) * 0.02;
      if (P.float) P.body.position.y = 1.0 + 0.12 + Math.sin(t * 2.2 + u.id) * 0.08;
      else P.body.position.y = (P.body.userData.y0 ??= P.body.position.y) + bob;
      if (P.legL) { P.legL.rotation.x = sw * 0.7; P.legR.rotation.x = -sw * 0.7; }
      P.torso.rotation.x = moving ? 0.12 : 0;
      P.torso.rotation.y = -atkK * 0.5;
      if (P.armL) {
        P.armL.rotation.x = -sw * 0.6 - castK * 2.4;
        P.armR.rotation.x = sw * 0.6 - atkK * 2.2 - castK * 2.6;
        P.armR.rotation.z = -atkK * 0.4;
      }
      if (P.cape) P.cape.rotation.x = 0.15 + (moving ? 0.4 + Math.sin(t * 10) * 0.08 : Math.sin(t * 2) * 0.04);
      if (P.orb) P.orb.scale.setScalar(1 + Math.sin(t * 5) * 0.15 + castK * 0.8);
      if (u.stunned) P.head.rotation.z = Math.sin(t * 8) * 0.25; else P.head.rotation.z = 0;
      if (u.kind === 'hero' && u.recall > 0) { P.armL.rotation.x = -1.2; P.armR.rotation.x = -1.2; }
    } else if (m.type === 'quad') {
      P.body.position.y = (P.body.userData.y0 ??= P.body.position.y) + (moving ? Math.abs(Math.sin(v.phase)) * 0.08 : 0);
      P.legs.forEach((l, i) => { l.rotation.x = Math.sin(v.phase + (i % 2) * Math.PI) * (moving ? 0.6 : 0); });
      if (P.head) P.head.rotation.x = -atkK * 0.6;
    } else if (m.type === 'floater') {
      P.body.position.y = 1.8 + Math.sin(t * 2 + u.id) * 0.25;
      P.body.rotation.y += dt * (1 + atkK * 6);
      P.body.scale.setScalar(1 + atkK * 0.2);
    } else if (m.type === 'wyrm') {
      P.segs.forEach((s, i) => { s.position.x = Math.sin(t * 2 - i * 0.7) * 0.4 * i * 0.3; s.position.y = Math.sin(t * 1.5 - i * 0.5) * 0.2; });
      P.wingL.rotation.z = Math.sin(t * 3) * 0.3 + 0.1;
      P.wingR.rotation.z = -Math.sin(t * 3) * 0.3 - 0.1;
      P.head.rotation.x = -atkK * 0.5 + Math.sin(t) * 0.05;
    } else if (m.type === 'cart') {
      P.body.rotation.x = atkK * -0.15;
    }
  }

  // ------------------------------------------------------------ aim indicator
  showAim(h, a, aimPoint) {
    if (!a) { this.aim.visible = false; return; }
    this.aim.visible = true;
    const { rangeRing, arrow, spot } = this.aimParts;
    const range = a.target === 'self' ? (a.radius || a.range || 3) : a.range;
    this.aim.position.set(h.x, heightAt(h.x, h.z) + 0.12, h.z);
    rangeRing.scale.set(Math.min(range, 30), 1, Math.min(range, 30));
    const dx = aimPoint.x - h.x, dz = aimPoint.z - h.z;
    const d = Math.min(Math.hypot(dx, dz), range);
    const ang = Math.atan2(dx, dz);
    arrow.visible = a.target === 'direction';
    spot.visible = a.target === 'point' || a.target === 'unit' || a.target === 'self';
    if (arrow.visible) { arrow.rotation.y = ang; arrow.scale.set(a.width ? a.width * 2 + 0.6 : 1.4, 1, Math.min(range, 30)); arrow.position.set(0, 0, 0); }
    if (spot.visible) {
      const r = a.radius || (a.target === 'unit' ? 1.2 : a.range || 2);
      if (a.target === 'self') spot.position.set(0, 0, 0); else spot.position.set(Math.sin(ang) * d, 0, Math.cos(ang) * d);
      spot.scale.set(r, 1, r);
    }
  }

  // world point under screen coords (ground plane approx)
  screenToGround(sx, sy) {
    const c = this.renderer.domElement;
    const r = c.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const out = new THREE.Vector3();
    ray.ray.intersectPlane(plane, out);
    return out;
  }

  dispose() {
    for (const v of this.units.values()) if (v.label) v.label.remove();
    for (const t of this.texts) t.el.remove();
    this.renderer.dispose();
  }
}
