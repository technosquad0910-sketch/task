// Visual effects: GPU particle pool (single draw call), pooled ground decals
// (rings, telegraphs, zones), meteors, beams. Driven by core 'vfx' events.
import * as THREE from 'three';
import { softSprite, ringSprite, discSprite, glow } from './materials.js';
import { heightAt } from './terrain.js';

const MAX_P = 2400;

export class Particles {
  constructor(scene) {
    this.n = 0;
    this.pos = new Float32Array(MAX_P * 3);
    this.vel = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 3);
    this.size = new Float32Array(MAX_P);
    this.alpha = new Float32Array(MAX_P);
    this.life = new Float32Array(MAX_P);
    this.maxLife = new Float32Array(MAX_P);
    this.grav = new Float32Array(MAX_P);
    this.size0 = new Float32Array(MAX_P);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: softSprite() }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.mat = m;
    scene.add(this.points);
    this.tmpC = new THREE.Color();
  }
  emit(x, y, z, color, o = {}) {
    if (this.n >= MAX_P) return;
    const i = this.n++;
    const sp = o.speed ?? 3;
    const a = Math.random() * Math.PI * 2, b = (o.up ?? 0.5) + Math.random() * (o.upVar ?? 0.6);
    this.pos[i * 3] = x + (Math.random() - 0.5) * (o.spread ?? 0);
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * (o.spread ?? 0);
    this.vel[i * 3] = o.vx ?? Math.cos(a) * sp * (0.4 + Math.random() * 0.6);
    this.vel[i * 3 + 1] = o.vy ?? b * sp;
    this.vel[i * 3 + 2] = o.vz ?? Math.sin(a) * sp * (0.4 + Math.random() * 0.6);
    this.tmpC.set(color);
    if (o.vary) this.tmpC.offsetHSL((Math.random() - 0.5) * o.vary, 0, (Math.random() - 0.5) * 0.1);
    this.col[i * 3] = this.tmpC.r; this.col[i * 3 + 1] = this.tmpC.g; this.col[i * 3 + 2] = this.tmpC.b;
    this.size0[i] = (o.size ?? 1) * (0.7 + Math.random() * 0.6);
    this.size[i] = this.size0[i];
    this.life[i] = this.maxLife[i] = (o.life ?? 0.7) * (0.7 + Math.random() * 0.6);
    this.grav[i] = o.grav ?? -4;
    this.alpha[i] = 1;
  }
  burst(x, y, z, color, count, o = {}) { for (let k = 0; k < count; k++) this.emit(x, y, z, color, o); }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.size[i] = this.size[j]; this.size0[i] = this.size0[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.grav[i] = this.grav[j]; this.alpha[i] = this.alpha[j];
        }
        continue;
      }
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, t * 2);
      this.size[i] = this.size0[i] * (0.4 + 0.6 * t);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const k of ['position', 'color', 'size', 'alpha']) this.geo.attributes[k].needsUpdate = true;
  }
}

// Ground decals and transient meshes
export class Effects {
  constructor(scene, particles) {
    this.scene = scene;
    this.p = particles;
    this.items = [];
    this.ringGeo = new THREE.PlaneGeometry(2, 2);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discMat = (color, op) => new THREE.MeshBasicMaterial({ map: discSprite(), color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending });
    this.ringMat = (color, op) => new THREE.MeshBasicMaterial({ map: ringSprite(), color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  decal(x, z, radius, mat, dur, o = {}) {
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, heightAt(x, z) + 0.08 + (o.lift || 0), z);
    m.scale.set(radius, 1, radius);
    m.renderOrder = 2;
    this.scene.add(m);
    const it = { mesh: m, t: 0, dur, ...o, radius };
    this.items.push(it);
    return it;
  }
  add(obj, dur, update) { this.scene.add(obj); const it = { mesh: obj, t: 0, dur, update }; this.items.push(it); return it; }

  update(dt, getUnitPos) {
    for (const it of this.items) {
      it.t += dt;
      const k = it.t / it.dur;
      if (it.kind === 'expand') {
        const s = it.radius * (0.2 + 0.8 * Math.min(1, k * 1.6));
        it.mesh.scale.set(s, 1, s);
        it.mesh.material.opacity = (1 - k) * (it.op ?? 1);
      } else if (it.kind === 'telegraph') {
        it.mesh.material.opacity = 0.35 + 0.35 * Math.sin(it.t * 18);
        if (it.inner) { const s = it.radius * Math.min(1, k); it.inner.scale.set(s, 1, s); }
      } else if (it.kind === 'zone') {
        it.mesh.rotation.y += dt * 0.8;
        it.mesh.material.opacity = Math.min(1, (it.dur - it.t) * 2, it.t * 4) * 0.8;
      } else if (it.kind === 'follow') {
        const p = getUnitPos(it.unit);
        if (p) it.mesh.position.set(p.x, p.y + (it.yOff || 0), p.z);
        if (it.mesh.material) it.mesh.material.opacity = Math.min(1, (it.dur - it.t) * 3) * (it.op ?? 0.6);
        it.mesh.rotation.y += dt * 2;
      }
      if (it.update) it.update(it, dt, k);
    }
    const keep = [];
    for (const it of this.items) {
      if (it.t >= it.dur) {
        this.scene.remove(it.mesh);
        if (it.inner) this.scene.remove(it.inner);
        if (it.disposeMat) it.mesh.material.dispose();
      } else keep.push(it);
    }
    this.items = keep;
  }

  // Map core vfx events to visuals
  handle(e, view) {
    const P = this.p;
    const col = e.color || '#ffffff';
    const y0 = (x, z) => heightAt(x, z);
    switch (e.type) {
      case 'hit':
        P.burst(e.x, y0(e.x, e.z) + 1.1, e.z, col, e.small ? 3 : 7, { speed: 4, size: e.small ? 0.5 : 0.8, life: 0.3 });
        break;
      case 'ring':
        this.decal(e.x, e.z, e.radius, this.ringMat(col, 1), e.dur || 0.5, { kind: 'expand', disposeMat: true });
        break;
      case 'slash': {
        const geo = new THREE.RingGeometry(e.radius * 0.55, e.radius, 32, 1, 0, e.arc || Math.PI * 2);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.set(e.x, y0(e.x, e.z) + 1.0, e.z);
        m.rotation.y = (e.face || 0) - (e.arc || 0) / 2 - Math.PI / 2;
        this.add(m, 0.3, (it, dt, k) => { m.material.opacity = 0.85 * (1 - k); m.rotation.y += dt * 9; m.scale.setScalar(1 + k * 0.2); });
        this.items[this.items.length - 1].disposeMat = true;
        P.burst(e.x, y0(e.x, e.z) + 1, e.z, col, 14, { speed: 6, size: 0.6, life: 0.35, up: 0.1, upVar: 0.3 });
        break;
      }
      case 'explosion': case 'frost': case 'quake': {
        this.decal(e.x, e.z, e.radius * 1.1, this.discMat(col, 0.9), 0.55, { kind: 'expand', disposeMat: true });
        this.decal(e.x, e.z, e.radius * 1.2, this.ringMat(col, 1), 0.45, { kind: 'expand', disposeMat: true });
        const n = Math.min(60, 12 + e.radius * 8);
        P.burst(e.x, y0(e.x, e.z) + 0.5, e.z, col, n, { speed: e.type === 'quake' ? 5 : 7, size: 1.2, life: 0.7, vary: 0.05, spread: e.radius });
        if (e.type === 'frost') P.burst(e.x, y0(e.x, e.z) + 0.3, e.z, '#ffffff', 20, { speed: 2, size: 0.6, life: 1, spread: e.radius * 1.5, grav: -1 });
        if (e.type === 'quake') P.burst(e.x, y0(e.x, e.z) + 0.2, e.z, '#a08060', 30, { speed: 6, size: 1, life: 0.8, spread: e.radius * 1.2, grav: -14, up: 1.2 });
        break;
      }
      case 'telegraph': {
        const it = this.decal(e.x, e.z, e.radius, this.ringMat(col, 0.7), e.dur || 0.5, { kind: 'telegraph', disposeMat: true });
        const inner = new THREE.Mesh(this.ringGeo, this.discMat(col, 0.35));
        inner.position.copy(it.mesh.position); inner.position.y += 0.01;
        this.scene.add(inner); it.inner = inner;
        break;
      }
      case 'zone': case 'sanctuary': case 'bloom': case 'heal': case 'smoke': case 'vortex': {
        const dur = e.dur || (e.type === 'sanctuary' ? 1.2 : e.type === 'bloom' ? 0.9 : 0.8);
        this.decal(e.x, e.z, e.radius, this.discMat(col, 0.8), dur, { kind: e.type === 'zone' || e.type === 'vortex' ? 'zone' : 'expand', disposeMat: true, op: 0.9 });
        if (e.type === 'zone') {
          const it = { t: 0, dur, mesh: new THREE.Group(), update: () => { if (Math.random() < 0.7) { const a = Math.random() * 6.28, r = Math.random() * e.radius; P.emit(e.x + Math.cos(a) * r, y0(e.x, e.z) + 0.2, e.z + Math.sin(a) * r, Math.random() < 0.5 ? '#b06bff' : '#3a0a6a', { speed: 0.5, vy: 2, size: 1.2, life: 0.9, grav: 0 }); } } };
          this.items.push(it);
        } else if (e.type === 'vortex') {
          const it = { t: 0, dur, mesh: new THREE.Group(), update: (it2) => { for (let k = 0; k < 2; k++) { const a = Math.random() * 6.28, r = e.radius; P.emit(e.x + Math.cos(a) * r, y0(e.x, e.z) + 0.5, e.z + Math.sin(a) * r, col, { vx: -Math.cos(a) * r * 2, vz: -Math.sin(a) * r * 2, vy: 0.5, size: 0.8, life: 0.45, grav: 0 }); } void it2; } };
          this.items.push(it);
        } else {
          P.burst(e.x, y0(e.x, e.z) + 0.3, e.z, col, e.type === 'smoke' ? 30 : 26, { speed: e.type === 'smoke' ? 2 : 1.5, vy: e.type === 'smoke' ? 1 : 3.5, size: e.type === 'smoke' ? 2.2 : 0.9, life: 1.1, spread: e.radius * 1.4, grav: 0 });
        }
        break;
      }
      case 'meteor': {
        const sz = e.small ? 0.5 : 1.0;
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(sz, 0), new THREE.MeshBasicMaterial({ color: col }));
        const h0 = 22, delay = e.delay || 0, fall = e.fall || 0.4;
        m.visible = false;
        const gy = y0(e.x, e.z);
        this.add(m, delay + fall + 0.05, (it) => {
          const t = it.t - delay;
          if (t < 0) return;
          m.visible = true;
          const k = Math.min(1, t / fall);
          m.position.set(e.x - 6 * (1 - k), gy + h0 * (1 - k), e.z - 4 * (1 - k));
          P.emit(m.position.x, m.position.y, m.position.z, col, { speed: 0.5, size: 1.4 * sz, life: 0.35, grav: 0 });
          if (k >= 1 && !it.done) { it.done = true; this.handle({ type: 'explosion', x: e.x, z: e.z, radius: e.small ? 2.2 : e.radius * 0.8, color: col }, view); view.audio?.play(e.small ? 'explosion' : 'big_explosion', e.x, e.z); }
        });
        break;
      }
      case 'blink':
        P.burst(e.x, y0(e.x, e.z) + 1, e.z, col, 22, { speed: 3, size: 0.9, life: 0.5, spread: 1, grav: 1 });
        break;
      case 'laser': case 'lightning': {
        const tx = e.tx, tz = e.tz;
        const from = e.type === 'laser' ? new THREE.Vector3(e.x, 6, e.z) : new THREE.Vector3(tx + 0.5, 14, tz - 0.5);
        const to = new THREE.Vector3(tx, y0(tx, tz) + 1, tz);
        const pts = [];
        const N = 8;
        for (let i = 0; i <= N; i++) { const p = from.clone().lerp(to, i / N); if (i && i < N) { p.x += (Math.random() - 0.5) * 0.8; p.z += (Math.random() - 0.5) * 0.8; } pts.push(p); }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending }));
        this.add(l, 0.18, (it, dt, k) => { l.material.opacity = 1 - k; });
        P.burst(tx, y0(tx, tz) + 1, tz, col, 10, { speed: 4, size: 0.7, life: 0.3 });
        break;
      }
      case 'shield': case 'aura': case 'roots': case 'mark': {
        let mesh;
        if (e.type === 'shield') mesh = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
        else if (e.type === 'aura') { mesh = new THREE.Mesh(this.ringGeo, this.ringMat(col, 0.8)); mesh.scale.set(1.6, 1, 1.6); }
        else if (e.type === 'roots') { mesh = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 6, 12), new THREE.MeshStandardMaterial({ color: col })); mesh.rotation.x = Math.PI / 2; }
        else { mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshBasicMaterial({ color: col, transparent: true })); }
        this.scene.add(mesh);
        this.items.push({ mesh, t: 0, dur: e.dur || 1, kind: 'follow', unit: e.unit, yOff: e.type === 'shield' ? 1.1 : e.type === 'mark' ? 3.4 : 0.15, op: e.type === 'shield' ? 0.25 : 0.8, disposeMat: true,
          update: e.type === 'aura' ? (it) => { const p = getPos(view, e.unit); if (p && Math.random() < 0.4) P.emit(p.x + (Math.random() - 0.5) * 1.2, p.y + 0.3, p.z + (Math.random() - 0.5) * 1.2, col, { speed: 0.3, vy: 2.5, size: 0.6, life: 0.6, grav: 0 }); void it; } : null });
        break;
      }
      case 'trail': {
        const it = { t: 0, dur: e.dur || 0.4, mesh: new THREE.Group(), update: () => { const p = getPos(view, e.unit); if (p) for (let k = 0; k < 3; k++) P.emit(p.x, p.y + 0.8 + Math.random(), p.z, col, { speed: 0.6, size: 1.1, life: 0.4, grav: 0, spread: 0.6 }); } };
        this.items.push(it);
        break;
      }
      case 'muzzle': {
        const p = getPos(view, e.unit);
        if (p) P.burst(p.x + Math.sin(p.face) * 1.5, p.y + 1.2, p.z + Math.cos(p.face) * 1.5, col, 12, { speed: 5, size: 0.7, life: 0.25 });
        break;
      }
      default:
        if (e.x !== undefined) P.burst(e.x, 1, e.z, col, 10, { speed: 3, size: 0.8, life: 0.4 });
    }
  }
}

function getPos(view, u) {
  if (!u) return null;
  const v = view.units.get(u.id);
  if (!v) return null;
  return { x: v.root.position.x, y: v.root.position.y, z: v.root.position.z, face: u.face };
}

void glow;
