// Battlefield visuals: textured terrain with lanes/river/bases, water,
// instanced forest + rocks, decorations. Reads layout from core/map.js.
import * as THREE from 'three';
import { MAP, LANES, BASES, riverDist, laneDist, campLayout } from '../core/map.js';
import { mulberry32, dist } from '../core/util.js';
import { tex, mat, glow } from './materials.js';

const SIZE = (MAP.bound + 14) * 2;

export function heightAt(x, z) {
  const rd = riverDist(x, z);
  let h = 0;
  if (rd < 7 && Math.abs(x) < 104) h -= 1.1 * (1 - rd / 7) ** 1.5;
  // gentle jungle undulation
  const ld = laneDist(x, z);
  if (ld > 8 && rd > 8) h += Math.min(1, (ld - 8) / 10) * (0.35 * Math.sin(x * 0.11) * Math.cos(z * 0.13) + 0.25 * Math.sin((x + z) * 0.05));
  for (const b of BASES) {
    const d = dist(x, z, b.nexus[0], b.nexus[1]);
    if (d < 26) h = Math.max(h, 0.25 * Math.min(1, (26 - d) / 3));
  }
  return h;
}

function buildSplat() {
  const N = 1024;
  const sc = N / SIZE;
  const toPx = (v) => (v + SIZE / 2) * sc;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const lanes = mk(), river = mk(), stone = mk();
  // lanes
  let g = lanes.getContext('2d');
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [w, a] of [[15, 0.25], [12, 0.5], [9.5, 1]]) {
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w * sc;
    for (const k of Object.keys(LANES)) {
      g.beginPath();
      LANES[k].forEach((p, i) => (i ? g.lineTo(toPx(p[0]), toPx(p[1])) : g.moveTo(toPx(p[0]), toPx(p[1]))));
      g.stroke();
    }
  }
  // jungle paths (thin)
  g.lineWidth = 3.5 * sc; g.strokeStyle = 'rgba(255,255,255,0.35)';
  for (const c of campLayout()) {
    g.beginPath(); g.arc(toPx(c.x), toPx(c.z), (c.type === 'wyrm' || c.type === 'golem' ? 9 : 5) * sc, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fill();
  }
  // river
  g = river.getContext('2d');
  g.lineCap = 'round';
  for (const [w, a] of [[17, 0.3], [13, 0.6], [10, 1]]) {
    g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w * sc;
    g.beginPath(); g.moveTo(toPx(-104), toPx(-104)); g.lineTo(toPx(104), toPx(104)); g.stroke();
  }
  // bases
  g = stone.getContext('2d');
  for (const b of BASES) {
    const gr = g.createRadialGradient(toPx(b.nexus[0]), toPx(b.nexus[1]), 0, toPx(b.nexus[0]), toPx(b.nexus[1]), 27 * sc);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.85, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(toPx(b.nexus[0]), toPx(b.nexus[1]), 27 * sc, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(toPx(b.fountain[0]), toPx(b.fountain[1]), 9 * sc, 0, Math.PI * 2); g.fill();
  }
  const out = mk();
  const og = out.getContext('2d');
  const img = og.createImageData(N, N);
  const a = lanes.getContext('2d').getImageData(0, 0, N, N).data;
  const b = river.getContext('2d').getImageData(0, 0, N, N).data;
  const c = stone.getContext('2d').getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) {
    img.data[i * 4] = a[i * 4 + 3];
    img.data[i * 4 + 1] = b[i * 4 + 3];
    img.data[i * 4 + 2] = c[i * 4 + 3];
    img.data[i * 4 + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  return { texture: t, canvas: out };
}

export function buildTerrain(scene, game, quality) {
  const group = new THREE.Group();
  scene.add(group);
  const seg = quality === 'low' ? 120 : 220;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  // uv: map so that u=(x+S/2)/S, v=(z+S/2)/S (matches splat canvas, flipY=false)
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + SIZE / 2) / SIZE, (pos.getZ(i) + SIZE / 2) / SIZE);

  const splat = buildSplat();
  const m = new THREE.MeshStandardMaterial({ map: splat.texture, roughness: 0.92, metalness: 0 });
  const uniforms = {
    tGrass: { value: tex('grass.png') }, tDirt: { value: tex('dirt.png') }, tStone: { value: tex('stone.png') },
    tSand: { value: tex('sand.png') }, tNoise: { value: tex('noise.png', { srgb: false }) }, rep: { value: SIZE / 9 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
        uniform sampler2D tGrass; uniform sampler2D tDirt; uniform sampler2D tStone; uniform sampler2D tSand; uniform sampler2D tNoise; uniform float rep;`)
      .replace('#include <map_fragment>', `
        vec4 sp = texture2D(map, vMapUv);
        vec2 tuv = vMapUv * rep;
        float nz = texture2D(tNoise, vMapUv * 6.0).r;
        float nz2 = texture2D(tNoise, vMapUv * 23.0).r;
        vec3 grass = texture2D(tGrass, tuv * 1.4).rgb * (0.72 + 0.36 * nz);
        grass = mix(grass, grass * vec3(1.08, 1.0, 0.75), smoothstep(0.55, 0.8, nz2));
        vec3 dirt = texture2D(tDirt, tuv * 1.3).rgb;
        vec3 stone = texture2D(tStone, tuv * 1.6).rgb;
        vec3 sand = texture2D(tSand, tuv).rgb;
        float lane = smoothstep(0.15, 0.85, sp.r + (nz - 0.5) * 0.35);
        vec3 col = mix(grass, dirt, lane);
        col = mix(col, sand * 0.85, smoothstep(0.05, 0.6, sp.g));
        col = mix(col, stone, smoothstep(0.3, 0.7, sp.b));
        diffuseColor.rgb *= col;
      `);
  };
  const ground = new THREE.Mesh(geo, m);
  ground.receiveShadow = true;
  group.add(ground);

  // ---------------- water
  const wgeo = new THREE.PlaneGeometry(14, 300, 1, 1);
  wgeo.rotateX(-Math.PI / 2);
  const wmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, tNoise: { value: tex('noise.png', { srgb: false }) } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float time; uniform sampler2D tNoise; varying vec2 vUv; varying vec3 vW;
      void main(){
        float n1 = texture2D(tNoise, vW.xz * 0.04 + vec2(time*0.02, time*0.03)).r;
        float n2 = texture2D(tNoise, vW.xz * 0.09 - vec2(time*0.035, time*0.01)).r;
        float n = n1 * 0.6 + n2 * 0.4;
        float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        vec3 deep = vec3(0.05, 0.32, 0.55); vec3 shallow = vec3(0.2, 0.75, 0.85);
        vec3 col = mix(shallow, deep, edge * 0.8);
        col += smoothstep(0.62, 0.75, n) * 0.35;
        gl_FragColor = vec4(col, 0.72 * edge + 0.08);
      }`,
  });
  const water = new THREE.Mesh(wgeo, wmat);
  water.position.set(0, -0.32, 0);
  water.rotation.y = -Math.PI / 4;
  group.add(water);

  // ---------------- forest + rocks (instanced)
  const trees = game.obstacles.filter((o) => o.type === 'tree');
  const rocks = game.obstacles.filter((o) => o.type === 'rock');
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 2.2, 6); trunkGeo.translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.5, 1); crownGeo.translate(0, 3.1, 0);
  const crown2 = new THREE.ConeGeometry(1.35, 2.6, 7); crown2.translate(0, 4.2, 0);
  const trunkM = mat('#ffffff', { map: tex('bark.png') });
  const leafM = new THREE.MeshStandardMaterial({ map: tex('leaves.png'), roughness: 0.85, flatShading: true });
  const tI = new THREE.InstancedMesh(trunkGeo, trunkM, trees.length);
  const cI = new THREE.InstancedMesh(crownGeo, leafM, trees.length);
  const c2I = new THREE.InstancedMesh(crown2, leafM, trees.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = ['#3f9e4a', '#2f8a46', '#5bb04a', '#2a7a52', '#7aa83a', '#3a8f6a'];
  trees.forEach((o, i) => {
    const s = (o.r / 1.4) * (0.9 + o.s * 0.5);
    dummy.position.set(o.x, heightAt(o.x, o.z), o.z);
    dummy.rotation.set(0, o.s * 6.28, 0);
    dummy.scale.set(s, s * (0.9 + o.s * 0.4), s);
    dummy.updateMatrix();
    tI.setMatrixAt(i, dummy.matrix); cI.setMatrixAt(i, dummy.matrix); c2I.setMatrixAt(i, dummy.matrix);
    col.set(palette[Math.floor(o.s * palette.length) % palette.length]);
    cI.setColorAt(i, col);
    col.offsetHSL(0.02, 0, 0.05); c2I.setColorAt(i, col);
  });
  for (const im of [tI, cI, c2I]) { im.castShadow = quality !== 'low'; im.receiveShadow = false; group.add(im); }

  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockM = new THREE.MeshStandardMaterial({ map: tex('rock.png'), roughness: 0.95, flatShading: true });
  const rI = new THREE.InstancedMesh(rockGeo, rockM, rocks.length * 2);
  let ri = 0;
  rocks.forEach((o) => {
    for (let k = 0; k < 2; k++) {
      const s = o.r * (k ? 0.55 : 1);
      dummy.position.set(o.x + (k ? o.r * 0.6 : 0), heightAt(o.x, o.z) + s * 0.35, o.z + (k ? -o.r * 0.4 : 0));
      dummy.rotation.set(o.s * 3, o.s * 7, o.s * 2);
      dummy.scale.set(s, s * (0.7 + o.s * 0.5), s);
      dummy.updateMatrix();
      rI.setMatrixAt(ri, dummy.matrix);
      col.setHSL(0.08 + o.s * 0.05, 0.12, 0.55 + o.s * 0.15); rI.setColorAt(ri, col);
      ri++;
    }
  });
  rI.castShadow = quality !== 'low';
  rI.receiveShadow = true;
  group.add(rI);

  // ---------------- grass tufts / flowers
  const rnd = mulberry32(99);
  const nGrass = quality === 'low' ? 1200 : quality === 'medium' ? 3500 : 7000;
  const bladeGeo = new THREE.PlaneGeometry(0.9, 0.7); bladeGeo.translate(0, 0.35, 0);
  const tuft = mergeCross(bladeGeo);
  const grassM = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, alphaTest: 0.5, map: tuftTexture() });
  const gI = new THREE.InstancedMesh(tuft, grassM, nGrass);
  let gi = 0;
  while (gi < nGrass) {
    const x = (rnd() * 2 - 1) * MAP.bound, z = (rnd() * 2 - 1) * MAP.bound;
    if (laneDist(x, z) < 6 || riverDist(x, z) < 5) continue;
    if (BASES.some((b) => dist(x, z, b.nexus[0], b.nexus[1]) < 27)) continue;
    const s = 0.7 + rnd() * 0.9;
    dummy.position.set(x, heightAt(x, z), z);
    dummy.rotation.set(0, rnd() * 6.28, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    gI.setMatrixAt(gi, dummy.matrix);
    const flower = rnd() < 0.08;
    col.setHSL(flower ? rnd() : 0.25 + rnd() * 0.08, flower ? 0.8 : 0.55, flower ? 0.7 : 0.38 + rnd() * 0.15);
    gI.setColorAt(gi, col);
    gi++;
  }
  group.add(gI);

  // ---------------- base decorations: fountain + platform rings + banners
  for (const b of BASES) {
    const team = b.team;
    const tc = team === 0 ? '#3d8bff' : '#ff4a4a';
    const f = new THREE.Group();
    f.position.set(b.fountain[0], 0.25, b.fountain[1]);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.6, 0.6, 32), mat('#d9d2c2', { map: tex('stone.png') }));
    pool.receiveShadow = true;
    f.add(pool);
    const waterTop = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 0.1, 32), glow(team === 0 ? '#4aa8ff' : '#ff6a5a', 0.55));
    waterTop.position.y = 0.33; f.add(waterTop);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 4.5, 8), mat('#e6dfcf', { map: tex('stone.png') }));
      p.position.set(Math.cos(a) * 6.3, 2.25, Math.sin(a) * 6.3); p.castShadow = true; f.add(p);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), mat(tc, { emissive: tc, ei: 1.2 }));
      cap.position.set(Math.cos(a) * 6.3, 4.9, Math.sin(a) * 6.3); f.add(cap);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 14, 16, 1, true), glow(team === 0 ? '#5ab4ff' : '#ff6a5a', 0.06));
    beam.position.y = 7; f.add(beam);
    group.add(f);
    // banners around base edge
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bx = b.nexus[0] + Math.cos(a) * 24, bz = b.nexus[1] + Math.sin(a) * 24;
      if (laneDist(bx, bz) < 5) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5, 6), mat('#5a4a3a'));
      pole.position.set(bx, 2.5, bz); group.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4), mat(tc, { double: true }));
      flag.position.set(bx + 0.7, 3.6, bz); group.add(flag);
    }
  }

  // camp markers (stone circles)
  for (const c of campLayout()) {
    const big = c.type === 'wyrm' || c.type === 'golem';
    const ring = new THREE.Mesh(new THREE.RingGeometry(big ? 6.5 : 3.2, big ? 7.2 : 3.6, 40), new THREE.MeshBasicMaterial({ color: big ? '#e0c080' : '#bfae8a', transparent: true, opacity: 0.35 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(c.x, heightAt(c.x, c.z) + 0.05, c.z);
    group.add(ring);
    if (big) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.6 + (i % 2), 0.8), mat('#9a9486', { map: tex('rock.png') }));
        st.position.set(c.x + Math.cos(a) * 9, 1.3 + heightAt(c.x, c.z), c.z + Math.sin(a) * 9);
        st.rotation.y = a; st.castShadow = true;
        group.add(st);
      }
    }
  }

  return { group, water: wmat, splatCanvas: splat.canvas, update(t) { wmat.uniforms.time.value = t; } };
}

function mergeCross(g) {
  const a = g.clone();
  const b = g.clone(); b.rotateY(Math.PI / 2);
  const c = g.clone(); c.rotateY(Math.PI / 4);
  const pos = [], uv = [], idx = [];
  let off = 0;
  for (const x of [a, b, c]) {
    pos.push(...x.attributes.position.array); uv.push(...x.attributes.uv.array);
    for (const i of x.index.array) idx.push(i + off);
    off += x.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

function tuftTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const x = 6 + Math.random() * 52;
    g.strokeStyle = `hsl(${95 + Math.random() * 30},60%,${45 + Math.random() * 25}%)`;
    g.lineWidth = 2 + Math.random() * 2;
    g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + (Math.random() - 0.5) * 10, 30, x + (Math.random() - 0.5) * 18, 4 + Math.random() * 20); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
