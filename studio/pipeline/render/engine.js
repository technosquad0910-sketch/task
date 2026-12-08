// =====================================================================
//  STUDIO ENGINE — процедурная 2D-мультипликация на Canvas (1080x1920)
//  Стиль: тёмный кинематографичный cartoon, жирный контур, драматичный
//  свет, палитра: глубокий красный / тёмно-синий / оранжевый / фиолетовый.
// =====================================================================
const W = 1080, H = 1920, FPS = 30;
const OUT = '#120808';
const PAL = {
  skin: '#f0b98f', skinSh: '#c98463', skinDk: '#a8654a',
  uni: '#2d3a6e', uniSh: '#1d2550', trous: '#1b1d33', boot: '#151515',
  cap: '#232c58', capSh: '#161c3c', gold: '#f2c230', stache: '#3a2418',
  red: '#b3141b', redDk: '#4a0708', redDeep: '#2a0405', orange: '#e8832e',
  blue: '#1b2645', blueDk: '#0b1024', purple: '#2c1a3d', yellow: '#ffd21f',
};

// ---------- утилиты ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeOut = t => { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
const easeIn = t => { t = clamp(t); return t * t * t; };
const ramp = (t, a, b) => ease((t - a) / (b - a));
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f)); }
function flicker(t, seed = 0, rate = 18, depth = 0.6) {
  const k = Math.floor(t * rate);
  const r = hash(k * 1.7 + seed * 13.1);
  return r < 0.12 ? 1 - depth * hash(k + seed) : 1 - 0.06 * noise1(t * 9 + seed);
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function ell(c, x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, Math.PI * 2); }
function fs(c, fill, lw = 7, stroke = OUT) { if (fill) { c.fillStyle = fill; c.fill(); } if (lw) { c.lineWidth = lw; c.strokeStyle = stroke; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); } }
function glow(c, x, y, r, color, a = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.globalAlpha = a; c.globalCompositeOperation = 'lighter'; c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
}
function mkCanvas(w, h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; }

// ---------- глобальное состояние ----------
let main, ctx, TL = null, FONT = 'sans-serif';
let grain = [], charCv, charCtx, tmpCv, tmpCtx;

function wordTime(sub, which = 'start', from = 0) {
  // время слова (глобальное) по подстроке, начиная с from секунд
  for (const ln of TL.lines) for (const w of ln.words) {
    if (w.start >= from && w.w.toLowerCase().replace(/[^а-яёa-z0-9]/g, '').startsWith(sub)) return w[which];
  }
  return from;
}
function lineAt(i) { return TL.lines[i]; }
// «говорит ли» диктор в момент t (для липсинка персонажей): 0..1
function speaking(t, fromT = 0, toT = 1e9) {
  if (t < fromT || t > toT) return 0;
  for (const ln of TL.lines) for (const w of ln.words) if (t >= w.start && t <= w.end) return 0.35 + 0.65 * Math.abs(Math.sin(t * 17 + w.start * 5));
  return 0;
}

// =====================================================================
//  ПЕРСОНАЖ: ГОША — ночной охранник
//  Большая круглая голова, фуражка охраны, густые усы, щетина,
//  синяя форма с жёлтой нашивкой «ОХРАНА», рация с зелёным огоньком.
// =====================================================================
function blinkAt(t, seed = 0) { const p = (t + seed * 1.3) % 3.7; return p > 3.55; }

function drawArm(c, sx, sy, a1, a2, side, o) {
  const L1 = 92, L2 = 86;
  const ex = sx + Math.sin(a1) * L1, ey = sy + Math.cos(a1) * L1;
  const hx = ex + Math.sin(a1 + a2) * L2, hy = ey + Math.cos(a1 + a2) * L2;
  c.lineCap = 'round';
  // контур
  c.strokeStyle = OUT; c.lineWidth = 44;
  c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.lineTo(hx, hy); c.stroke();
  c.strokeStyle = PAL.uni; c.lineWidth = 31;
  c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.lineTo(hx, hy); c.stroke();
  // манжета
  const cx = lerp(ex, hx, 0.85), cy = lerp(ey, hy, 0.85);
  ell(c, cx, cy, 17, 17); fs(c, PAL.uniSh, 5);
  // кисть
  ell(c, hx, hy, 21, 21); fs(c, PAL.skin, 6);
  ell(c, hx + side * 12, hy - 6, 9, 8); fs(c, PAL.skin, 5);
  return { hx, hy };
}

function drawMug(c, x, y, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s);
  rr(c, -24, -40, 48, 52, 8); fs(c, '#e7e0d2', 6);
  rr(c, -24, -40, 48, 12, 6); fs(c, '#c7302a', 0);
  c.beginPath(); c.arc(28, -14, 13, -Math.PI / 2, Math.PI / 2); c.lineWidth = 14; c.strokeStyle = OUT; c.stroke();
  c.lineWidth = 7; c.strokeStyle = '#e7e0d2'; c.stroke();
  c.restore();
}

function drawSteam(c, x, y, t, a = 0.5, s = 1) {
  c.save(); c.globalAlpha = a; c.strokeStyle = 'rgba(230,230,255,0.9)'; c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    c.lineWidth = (9 - i * 2) * s; c.beginPath();
    for (let k = 0; k <= 20; k++) {
      const p = k / 20, yy = y - p * 130 * s;
      const xx = x + (i - 1) * 14 * s + Math.sin(p * 6 + t * 2.2 + i * 2) * 12 * s * p;
      k ? c.lineTo(xx, yy) : c.moveTo(xx, yy);
    }
    c.globalAlpha = a * (0.7 - i * 0.15); c.stroke();
  }
  c.restore();
}

// o: t, walk(phase|null), headTurn(-1..1), look{x,y}, eyes, mouth, brow,
//    armL/armR {a1,a2}, mug(bool, right hand), back(bool), headSquash, bob, sweat, glowEyes
function drawGoshaRaw(c, o) {
  const t = o.t || 0;
  const back = !!o.back;
  const ph = o.walk;
  const bob = (ph != null ? Math.abs(Math.sin(ph)) * 9 : Math.sin(t * 1.6) * 3) + (o.bob || 0);
  c.save();
  // ---- ноги ----
  const legSwing = ph != null ? Math.sin(ph) * 0.42 : 0;
  for (const s of [-1, 1]) {
    const ang = s * legSwing;
    c.save(); c.translate(s * 34, -228 + bob * 0.3); c.rotate(-ang);
    rr(c, -22, 0, 44, 206, 18); fs(c, PAL.trous, 7);
    ell(c, 10 * (back ? -1 : 1) * 0.6, 214, 36, 18); fs(c, PAL.boot, 6);
    c.restore();
  }
  c.translate(0, -bob);
  // ---- руки (задний план) ----
  const swing = ph != null ? Math.sin(ph) * 0.5 : 0;
  const aL = o.armL || { a1: 0.18 + swing, a2: -0.25 };
  const aR = o.armR || { a1: -0.18 - swing, a2: 0.25 };
  // ---- торс ----
  c.beginPath();
  c.moveTo(-78, -410); c.quadraticCurveTo(-92, -300, -70, -222);
  c.lineTo(70, -222); c.quadraticCurveTo(92, -300, 78, -410);
  c.quadraticCurveTo(0, -440, -78, -410); c.closePath(); fs(c, PAL.uni, 7);
  // ремень
  rr(c, -74, -246, 148, 24, 6); fs(c, '#121426', 5);
  rr(c, -12, -244, 24, 20, 3); fs(c, PAL.gold, 4);
  if (!back) {
    // молния и карманы
    c.strokeStyle = PAL.uniSh; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -405); c.lineTo(0, -248); c.stroke();
    rr(c, 14, -385, 46, 34, 4); fs(c, PAL.gold, 4);
    c.fillStyle = '#1a1a1a'; c.font = `900 11px ${FONT}`; c.textAlign = 'center'; c.fillText('ОХРАНА', 37, -363);
    rr(c, -62, -330, 40, 30, 4); fs(c, PAL.uniSh, 4);
    // рация
    rr(c, 52, -286, 34, 58, 6); fs(c, '#202020', 5);
    c.strokeStyle = OUT; c.lineWidth = 5; c.beginPath(); c.moveTo(78, -286); c.lineTo(78, -318); c.stroke();
    const led = (Math.floor(t * 2) % 2) ? '#4dff7a' : '#1b6e33';
    ell(c, 62, -275, 5, 5); fs(c, led, 0); if (led === '#4dff7a') glow(c, 62, -275, 26, 'rgba(80,255,120,0.8)', 0.8);
  } else {
    c.strokeStyle = PAL.uniSh; c.lineWidth = 5; c.beginPath(); c.moveTo(-50, -400); c.quadraticCurveTo(0, -380, 50, -400); c.stroke();
  }
  // воротник
  c.beginPath(); c.moveTo(-52, -425); c.lineTo(-10, -395); c.lineTo(0, -412); c.lineTo(10, -395); c.lineTo(52, -425);
  c.quadraticCurveTo(0, -445, -52, -425); fs(c, PAL.uniSh, 6);
  // ---- руки ----
  const hl = drawArm(c, -74, -398, aL.a1, aL.a2, -1, o);
  const hr = drawArm(c, 74, -398, aR.a1, aR.a2, 1, o);
  if (o.mug) drawMug(c, hr.hx + 6, hr.hy + 14, 0.9);
  if (o.phone != null) {
    c.save(); c.translate(hr.hx - 6, hr.hy - 30); c.rotate(-0.25);
    rr(c, -22, -40, 44, 78, 8); fs(c, '#151515', 5);
    rr(c, -16, -32, 32, 60, 4); fs(c, o.phone > 0 ? '#bfe6ff' : '#050608', 0);
    c.restore();
  }
  if (o.flashlight) {
    c.save(); c.translate(hr.hx, hr.hy); c.rotate(-0.15);
    rr(c, -6, -14, 70, 26, 6); fs(c, '#333', 5); rr(c, 58, -18, 18, 34, 4); fs(c, '#777', 5); c.restore();
  }
  // ---- голова ----
  drawHead(c, 0, -530, o, back);
  c.restore();
  return { hl, hr };
}

function drawHead(c, x, y, o, back) {
  const t = o.t || 0, tr = clamp(o.headTurn || 0, -1, 1);
  const R = 102;
  c.save(); c.translate(x, y);
  if (o.headTilt) c.rotate(o.headTilt);
  if (o.headSquash != null) c.scale(o.headSquash, 1);
  // уши
  if (!back) {
    if (tr < 0.6) { ell(c, R - 6 + tr * 20, 12, 20, 26); fs(c, o.skinCol || PAL.skin, 6); }
    if (tr > -0.6) { ell(c, -R + 6 + tr * 20, 12, 20, 26); fs(c, o.skinCol || PAL.skin, 6); }
  } else { ell(c, R - 8, 12, 18, 24); fs(c, PAL.skin, 6); ell(c, -R + 8, 12, 18, 24); fs(c, PAL.skin, 6); }
  // голова
  ell(c, 0, 0, R, R * 0.98); fs(c, o.skinCol || PAL.skin, 8);
  if (back) {
    // затылок, стрижка
    c.save(); ell(c, 0, 0, R, R * 0.98); c.clip();
    c.fillStyle = '#2a1a12'; c.beginPath(); c.ellipse(0, 10, R * 1.02, R * 0.85, 0, Math.PI * 1.0, Math.PI * 2.0); c.fill();
    c.fillRect(-R, -10, R * 2, 60);
    c.fillStyle = PAL.skin; c.beginPath(); c.ellipse(0, 95, R * 0.7, 45, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    ell(c, 0, 0, R, R * 0.98); fs(c, null, 8);
  } else {
    // щетина
    c.save(); ell(c, 0, 0, R, R * 0.98); c.clip();
    if (o.young) c.globalAlpha = 0;
    c.fillStyle = 'rgba(70,40,30,0.33)'; c.beginPath(); c.ellipse(tr * 30, 62, R * 0.8, 52, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(50,25,15,0.55)';
    for (let i = 0; i < 46; i++) { const a = hash(i * 3.1) * Math.PI, r = 30 + hash(i * 7.7) * 55;
      c.fillRect(tr * 30 + Math.cos(a) * r * 1.1, 40 + Math.sin(a) * r * 0.55, 3, 3); }
    c.restore();
  }
  // фуражка
  c.save();
  c.beginPath(); c.moveTo(-R * 1.02, -18); c.bezierCurveTo(-R * 1.1, -R * 1.25, R * 1.1, -R * 1.25, R * 1.02, -18);
  c.quadraticCurveTo(0, -38, -R * 1.02, -18); fs(c, PAL.cap, 8);
  rr(c, -R * 1.0, -44, R * 2.0, 28, 8); fs(c, PAL.capSh, 6);
  if (!back) {
    // козырёк
    c.beginPath(); c.ellipse(tr * 40, -18, R * 0.95, 26, 0, 0, Math.PI); fs(c, '#0e1128', 7);
    // кокарда
    c.save(); c.translate(tr * 45, -66);
    c.beginPath(); c.moveTo(0, -20); c.lineTo(16, -8); c.lineTo(10, 16); c.lineTo(-10, 16); c.lineTo(-16, -8); c.closePath(); fs(c, PAL.gold, 5);
    c.restore();
  }
  c.restore();
  if (!back) drawFace(c, o, tr, R);
  if (o.sweat) {
    const sy = ((t * 0.8) % 1) * 60;
    c.beginPath(); c.moveTo(R * 0.8, -10 + sy); c.quadraticCurveTo(R * 0.8 + 14, 14 + sy, R * 0.8, 20 + sy); c.quadraticCurveTo(R * 0.8 - 14, 14 + sy, R * 0.8, -10 + sy);
    fs(c, '#9fd6ff', 4);
  }
  c.restore();
}

function drawFace(c, o, tr, R) {
  const t = o.t || 0;
  let eyes = o.eyes || 'normal';
  if (eyes === 'normal' && !o.noBlink && blinkAt(t, o.seed || 0)) eyes = 'closed';
  const fx = tr * 38;
  const lk = o.look || { x: 0, y: 0 };
  // брови
  const brow = o.brow || 'neutral';
  const bAng = { neutral: 0.05, worried: -0.35, angry: 0.35, up: -0.12 }[brow] ?? 0;
  const bY = { neutral: -34, worried: -42, angry: -30, up: -50 }[brow] ?? -34;
  for (const s of [-1, 1]) {
    c.save(); c.translate(fx + s * 38, bY + (eyes === 'wide' ? -8 : 0)); c.rotate(s * bAng);
    rr(c, -24, -7, 48, 14, 7); fs(c, o.stacheCol || PAL.stache, 0); c.restore();
  }
  // глаза
  for (const s of [-1, 1]) {
    const ex = fx + s * 36, ey = -6;
    if (eyes === 'closed') {
      c.beginPath(); c.moveTo(ex - 18, ey); c.quadraticCurveTo(ex, ey + 10, ex + 18, ey); fs(c, null, 6);
    } else if (eyes === 'happy') {
      c.beginPath(); c.moveTo(ex - 18, ey + 6); c.quadraticCurveTo(ex, ey - 14, ex + 18, ey + 6); fs(c, null, 6);
    } else if (eyes === 'squint') {
      c.beginPath(); c.moveTo(ex - 18 * s, ey - 12); c.lineTo(ex + 14 * s, ey); c.lineTo(ex - 18 * s, ey + 12); fs(c, null, 7);
    } else if (eyes === 'glow') {
      ell(c, ex, ey, 22, 24); fs(c, '#fff6b0', 6);
      glow(c, ex, ey, 70, 'rgba(255,240,120,0.9)', 0.9);
    } else {
      const wide = eyes === 'wide';
      const rx = wide ? 27 : 21, ry = wide ? 33 : 25, pr = wide ? 6 : 9;
      ell(c, ex, ey, rx, ry); fs(c, '#fbf7ee', 6);
      ell(c, ex + lk.x * (rx - pr - 4) + tr * 5, ey + lk.y * (ry - pr - 6), pr, pr); fs(c, '#111', 0);
      ell(c, ex + lk.x * (rx - pr - 4) + tr * 5 - 3, ey + lk.y * (ry - pr - 6) - 3, 2.5, 2.5); fs(c, '#fff', 0);
    }
  }
  // нос
  ell(c, fx * 1.25, 26, 24, 19); fs(c, PAL.skinSh, 6);
  ell(c, fx * 1.25 - 7, 20, 7, 5); fs(c, 'rgba(255,220,190,0.6)', 0);
  // рот
  const mouth = o.mouth || 'flat';
  const mx = fx * 1.15, my = 70;
  c.save();
  if (o.talk > 0.05) {
    ell(c, mx, my + 6, 22, 4 + o.talk * 16); fs(c, '#3a0c0c', 6);
  } else if (mouth === 'open' || mouth === 'o') {
    const w = mouth === 'o' ? 16 : 26; ell(c, mx, my + 6, w, 18); fs(c, '#3a0c0c', 6);
  } else if (mouth === 'grit') {
    rr(c, mx - 32, my - 6, 64, 28, 8); fs(c, '#fbf7ee', 6);
    c.strokeStyle = OUT; c.lineWidth = 3; c.beginPath(); c.moveTo(mx - 32, my + 8); c.lineTo(mx + 32, my + 8);
    for (let k = -2; k <= 2; k++) { c.moveTo(mx + k * 12, my - 6); c.lineTo(mx + k * 12, my + 22); } c.stroke();
  } else if (mouth === 'smile') {
    c.beginPath(); c.moveTo(mx - 28, my); c.quadraticCurveTo(mx, my + 24, mx + 28, my); fs(c, null, 6);
  } else if (mouth === 'creep') {
    c.beginPath(); c.moveTo(mx - 34, my + 4); c.quadraticCurveTo(mx, my + 14, mx + 34, my + 4); fs(c, null, 5);
  } else {
    c.beginPath(); c.moveTo(mx - 18, my + 6); c.quadraticCurveTo(mx, my + 2, mx + 18, my + 6); fs(c, null, 6);
  }
  c.restore();
  // усы
  c.save(); c.translate(fx * 1.2, 50);
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(0, -4);
    c.bezierCurveTo(s * 20, -14, s * 52, -8, s * 56, 12);
    c.bezierCurveTo(s * 40, 6, s * 20, 10, 0, 6); c.closePath(); fs(c, o.stacheCol || PAL.stache, 5);
  }
  c.restore();
  if (o.wrinkles) {
    c.save(); c.globalAlpha = o.wrinkles; c.strokeStyle = 'rgba(110,60,45,0.9)'; c.lineWidth = 4; c.lineCap = 'round';
    for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(fx - 40, -50 - k * 12 - 4); c.quadraticCurveTo(fx, -58 - k * 12, fx + 40, -50 - k * 12 - 4); c.stroke(); }
    for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(fx + sx * 22, 22); c.quadraticCurveTo(fx + sx * 36, 30, fx + sx * 52, 22); c.stroke();
      c.beginPath(); c.moveTo(fx + sx * 60, -10); c.lineTo(fx + sx * 72, -18); c.moveTo(fx + sx * 60, -2); c.lineTo(fx + sx * 74, -2); c.stroke(); }
    c.restore();
  }
  if (o.bruise) {
    ell(c, fx * 1.15 + 26, 72, 14, 10); fs(c, 'rgba(120,30,90,0.6)', 0);
    c.save(); c.translate(fx - 55, 30); c.rotate(0.5); rr(c, -24, -8, 48, 16, 3); fs(c, '#efe2c4', 3); rr(c, -8, -24, 16, 48, 3); fs(c, '#efe2c4', 3); c.restore();
  }
}

// Персонаж через offscreen-буфер с объёмным светом: key-тень + цветной контровой свет
// light: { dir: -1|1 (откуда свет), shadow: 0..1, rim: 'rgba(...)', tint: 'rgba(...)' }
function drawGosha(c, x, y, s, o, light = {}) {
  const cw = charCv.width, ch = charCv.height;
  charCtx.setTransform(1, 0, 0, 1, 0, 0); charCtx.clearRect(0, 0, cw, ch);
  charCtx.translate(cw / 2, ch - 40);
  if (o.lean) charCtx.rotate(o.lean);
  drawGoshaRaw(charCtx, o);
  charCtx.setTransform(1, 0, 0, 1, 0, 0);
  charCtx.globalCompositeOperation = 'source-atop';
  const dir = light.dir ?? -1;
  // тень на теневой стороне
  const g = charCtx.createLinearGradient(dir < 0 ? 0 : cw, 0, dir < 0 ? cw : 0, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(12,0,24,${light.shadow ?? 0.5})`);
  charCtx.fillStyle = g; charCtx.fillRect(0, 0, cw, ch);
  // общий цветовой тон сцены
  if (light.tint) { charCtx.fillStyle = light.tint; charCtx.fillRect(0, 0, cw, ch); }
  // нижнее затемнение
  const g2 = charCtx.createLinearGradient(0, ch * 0.45, 0, ch);
  g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, `rgba(5,0,10,${light.floor ?? 0.35})`);
  charCtx.fillStyle = g2; charCtx.fillRect(0, 0, cw, ch);
  // контровой свет
  if (light.rim) {
    charCtx.globalCompositeOperation = 'source-atop';
    const g3 = charCtx.createLinearGradient(dir < 0 ? 0 : cw, 0, dir < 0 ? cw * 0.35 : cw * 0.65, 0);
    g3.addColorStop(0, light.rim); g3.addColorStop(1, 'rgba(0,0,0,0)');
    charCtx.fillStyle = g3; charCtx.fillRect(0, 0, cw, ch);
  }
  charCtx.globalCompositeOperation = 'source-over';
  c.save(); c.translate(x, y); c.scale(s, s);
  // мягкая тень на полу
  if (!o.noShadow) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.ellipse(0, -16, 140, 26, 0, 0, Math.PI * 2); c.fill(); }
  if (o.alpha != null) c.globalAlpha *= o.alpha;
  c.drawImage(charCv, -cw / 2, -(ch - 40));
  c.restore();
}

// =====================================================================
//  ОКРУЖЕНИЕ
// =====================================================================
function hazard(c, x, y, w, h, a = 1, off = 0) {
  c.save(); rr(c, x, y, w, h, 0); c.clip();
  c.globalAlpha = a; c.fillStyle = '#d9a514'; c.fillRect(x, y, w, h);
  c.fillStyle = '#141414';
  for (let i = -2; i < w / 40 + 4; i++) {
    c.beginPath(); const bx = x + i * 80 + off;
    c.moveTo(bx, y + h); c.lineTo(bx + 40, y + h); c.lineTo(bx + 40 + h, y); c.lineTo(bx + h, y); c.closePath(); c.fill();
  }
  c.restore();
  c.strokeStyle = OUT; c.lineWidth = 6; c.strokeRect(x, y, w, h);
}

function sevenSeg(c, txt, x, y, h, on = '#ff2a2a', alpha = 1) {
  // упрощённый 7-сегментный индикатор
  const segs = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
  const w = h * 0.52, th = h * 0.12;
  let cx = x - (txt.length * (w + th * 2)) / 2;
  c.save(); c.globalAlpha = alpha;
  for (const ch of txt) {
    const s = segs[ch] || '';
    const P = { a: [cx + th, y, w, th], b: [cx + w + th, y + th, th, h / 2 - th], c: [cx + w + th, y + h / 2, th, h / 2 - th],
      d: [cx + th, y + h - th, w, th], e: [cx, y + h / 2, th, h / 2 - th], f: [cx, y + th, th, h / 2 - th], g: [cx + th, y + h / 2 - th / 2, w, th] };
    for (const k of 'abcdefg') {
      const p = P[k]; c.fillStyle = s.includes(k) ? on : 'rgba(80,10,10,0.35)';
      c.fillRect(p[0], p[1], p[2], p[3]);
    }
    cx += w + th * 3;
  }
  c.restore();
  glow(c, x, y + h / 2, h * 1.6, on.replace(')', ',0.5)').replace('rgb', 'rgba'), 0.55 * alpha);
}

// Коридор с лифтом (вид спереди). doors: 0 закрыты .. 1 открыты. ind: текст табло
function drawLiftHall(c, t, o = {}) {
  const fl = o.flick ?? flicker(t, 3);
  const redP = o.red ?? 0;
  // стены
  let g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a0809'); g.addColorStop(0.5, lerpCol('#5a1414', '#7a0c0c', redP)); g.addColorStop(1, '#1a0405');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // панели стен
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 6;
  for (let i = 0; i < 4; i++) { c.strokeRect(-40 + i * 380, 380, 330, 700); }
  // пол
  g = c.createLinearGradient(0, 1430, 0, H); g.addColorStop(0, '#3a0a0a'); g.addColorStop(1, '#0d0203');
  c.fillStyle = g; c.fillRect(0, 1430, W, H - 1430);
  c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 4;
  for (let i = -6; i < 8; i++) { c.beginPath(); c.moveTo(540 + i * 60, 1430); c.lineTo(540 + i * 260, H); c.stroke(); }
  // хазард-полоса сверху
  hazard(c, -20, 250, W + 40, 70, 0.9, t * 0);
  // проём лифта
  rr(c, 250, 520, 580, 920, 10); fs(c, '#1a0b0b', 10);
  const dOpen = clamp(o.doors ?? 0);
  // кабина за дверями
  if (dOpen > 0) {
    c.save(); rr(c, 290, 560, 500, 880, 4); c.clip();
    g = c.createLinearGradient(0, 560, 0, 1440); g.addColorStop(0, o.cabinCol || '#d8c79a'); g.addColorStop(1, '#5a4a30');
    c.fillStyle = g; c.fillRect(290, 560, 500, 880);
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 5;
    for (let i = 0; i < 5; i++) c.strokeRect(310 + i * 96, 600, 80, 760);
    if (o.inCabin) o.inCabin(c);
    c.restore();
  }
  // створки
  const dw = 250 * (1 - dOpen);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? 290 : 790 - dw;
    if (dw < 1) continue;
    g = c.createLinearGradient(x0, 0, x0 + dw, 0);
    g.addColorStop(0, '#6b2b24'); g.addColorStop(0.5, '#8e3a2e'); g.addColorStop(1, '#4e1c18');
    c.fillStyle = g; c.fillRect(x0, 560, dw, 880);
    c.strokeStyle = OUT; c.lineWidth = 6; c.strokeRect(x0, 560, dw, 880);
    c.strokeStyle = 'rgba(255,190,160,0.12)'; c.lineWidth = 3;
    for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x0 + 10, 620 + k * 140); c.lineTo(x0 + dw - 10, 620 + k * 140); c.stroke(); }
  }
  hazard(c, 250, 1440, 580, 36, 0.9);
  // табло
  rr(c, 400, 400, 280, 100, 14); fs(c, '#0b0505', 8);
  sevenSeg(c, o.ind ?? ' 1', 540, 418, 64, o.indCol || '#ff2a2a', fl);
  // кнопка вызова
  rr(c, 870, 900, 70, 130, 10); fs(c, '#2a2a2a', 6);
  ell(c, 905, 940, 18, 18); fs(c, o.callLit ? '#ff5a3a' : '#5a1a10', 5);
  if (o.callLit) glow(c, 905, 940, 60, 'rgba(255,90,40,0.9)');
  ell(c, 905, 995, 18, 18); fs(c, '#5a1a10', 5);
  // трубы справа
  for (let i = 0; i < 2; i++) { rr(c, 960 + i * 50, -20, 38, H, 18); fs(c, i ? '#3a1012' : '#4a1416', 6); }
  // лампа под потолком + конус света
  rr(c, 300, 120, 480, 30, 15); fs(c, '#ddd', 6);
  c.save(); c.globalAlpha = 0.18 * fl; c.globalCompositeOperation = 'lighter';
  g = c.createLinearGradient(0, 150, 0, 1500); g.addColorStop(0, '#ffb0a0'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(300, 150); c.lineTo(780, 150); c.lineTo(1060, 1550); c.lineTo(20, 1550); c.closePath(); c.fill();
  c.restore();
  glow(c, 540, 135, 420, 'rgba(255,120,90,0.65)', 0.6 * fl);
  // табличка
  rr(c, 60, 560, 150, 210, 8); fs(c, '#1c0a0a', 6);
  c.fillStyle = PAL.yellow; c.font = `900 40px ${FONT}`; c.textAlign = 'center';
  c.fillText('ЛИФТ', 135, 625); c.font = `900 26px ${FONT}`; c.fillText('ЭТАЖИ', 135, 680); c.fillText('1 — 16', 135, 720);
}

function lerpCol(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.substr(i, 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.substr(i, 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], clamp(t)))).join(',')})`;
}

// Будка охраны (интерьер). Монитор-стенка слева.
function drawBooth(c, t, o = {}) {
  const fl = flicker(t, 7, 14, 0.35);
  // стена
  let g = c.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#141b3a'); g.addColorStop(0.6, '#24183a'); g.addColorStop(1, '#3a1a22');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // плитка
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 3;
  for (let y = 0; y < 1300; y += 110) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // окно (ночь, дождь)
  rr(c, 560, 260, 420, 520, 10); fs(c, '#070b1c', 10);
  c.save(); rr(c, 570, 270, 400, 500, 6); c.clip();
  for (let i = 0; i < 40; i++) { const x = 570 + hash(i) * 400, sp = 600 + hash(i * 3) * 500; const y = 270 + ((t * sp + hash(i * 9) * 900) % 560);
    c.strokeStyle = 'rgba(140,170,255,0.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 30); c.stroke(); }
  for (let i = 0; i < 9; i++) { c.fillStyle = hash(i + Math.floor(t * 0.3)) > 0.3 ? 'rgba(255,190,90,0.6)' : 'rgba(40,40,60,0.6)';
    c.fillRect(600 + (i % 3) * 120, 560 + Math.floor(i / 3) * 60, 30, 34); }
  c.restore();
  c.strokeStyle = OUT; c.lineWidth = 10; c.beginPath(); c.moveTo(770, 260); c.lineTo(770, 780); c.moveTo(560, 520); c.lineTo(980, 520); c.stroke();
  // часы
  const clk = o.clock ?? (2 + 59 / 60);
  ell(c, 300, 330, 92, 92); fs(c, '#e9e1cf', 8);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillStyle = OUT; c.fillRect(300 + Math.sin(a) * 75 - 3, 330 - Math.cos(a) * 75 - 3, 6, 6); }
  const hA = (clk % 12) / 12 * Math.PI * 2, mA = (clk % 1) * Math.PI * 2, sA = (t % 60) / 60 * Math.PI * 2 * 6;
  c.lineCap = 'round';
  c.strokeStyle = OUT; c.lineWidth = 10; c.beginPath(); c.moveTo(300, 330); c.lineTo(300 + Math.sin(hA) * 45, 330 - Math.cos(hA) * 45); c.stroke();
  c.lineWidth = 7; c.beginPath(); c.moveTo(300, 330); c.lineTo(300 + Math.sin(mA) * 68, 330 - Math.cos(mA) * 68); c.stroke();
  c.strokeStyle = PAL.red; c.lineWidth = 3; c.beginPath(); c.moveTo(300, 330); c.lineTo(300 + Math.sin(sA) * 72, 330 - Math.cos(sA) * 72); c.stroke();
  // календарь/плакат
  rr(c, 120, 520, 220, 280, 6); fs(c, '#c9b48a', 6);
  c.fillStyle = PAL.red; c.fillRect(120, 520, 220, 60); c.fillStyle = '#fff'; c.font = `900 30px ${FONT}`; c.textAlign = 'center'; c.fillText('ДЕКАБРЬ', 230, 562);
  c.fillStyle = '#3a2a1a'; for (let i = 0; i < 20; i++) c.fillRect(140 + (i % 5) * 40, 600 + Math.floor(i / 5) * 46, 26, 26);
  // персонаж
  if (o.char) o.char(c);
  // стол
  g = c.createLinearGradient(0, 1330, 0, H); g.addColorStop(0, '#5a3424'); g.addColorStop(0.08, '#3a2018'); g.addColorStop(1, '#120806');
  c.fillStyle = g; c.fillRect(-20, 1330, W + 40, H - 1330);
  c.strokeStyle = OUT; c.lineWidth = 8; c.beginPath(); c.moveTo(-20, 1330); c.lineTo(W + 20, 1330); c.stroke();
  c.fillStyle = 'rgba(255,170,90,0.18)'; c.fillRect(-20, 1336, W + 40, 18);
  // бумаги, кружка на столе (если не в руке)
  c.save(); c.translate(620, 1345); c.rotate(-0.06); rr(c, 0, 0, 220, 60, 4); fs(c, '#d8d0bd', 5); c.restore();
  if (o.mugOnDesk) { drawMug(c, 860, 1355, 1.2); drawSteam(c, 862, 1300, t, 0.45, 1.1); }
  // лампа (тёплый ключевой свет справа)
  c.save(); c.translate(980, 1330);
  rr(c, -40, -12, 80, 14, 6); fs(c, '#2a2a2a', 5);
  c.strokeStyle = OUT; c.lineWidth = 16; c.beginPath(); c.moveTo(0, -10); c.lineTo(-30, -200); c.lineTo(-120, -260); c.stroke();
  c.strokeStyle = '#3a3a3a'; c.lineWidth = 8; c.stroke();
  c.beginPath(); c.moveTo(-90, -300); c.lineTo(-190, -230); c.lineTo(-130, -180); c.closePath(); fs(c, '#a33a22', 6);
  c.restore();
  glow(c, 830, 1120, 560, 'rgba(255,150,60,0.55)', 0.7 * fl);
  // мониторы слева (экраны повернуты к Гоше)
  for (let i = 0; i < 2; i++) {
    const y0 = 1010 + i * 0;
    const x0 = i ? 160 : -60;
    c.save(); c.translate(x0, y0 - i * 320 + 60);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(230, 40); c.lineTo(230, 300); c.lineTo(0, 330); c.closePath(); fs(c, '#1c1c22', 8);
    c.beginPath(); c.moveTo(20, 28); c.lineTo(210, 58); c.lineTo(210, 280); c.lineTo(20, 302); c.closePath();
    const sc = c.createLinearGradient(0, 0, 230, 0); sc.addColorStop(0, '#2a6a8a'); sc.addColorStop(1, '#8ad0ff');
    c.globalAlpha = 0.85 * fl; fs(c, sc, 5); c.globalAlpha = 1;
    c.restore();
  }
  glow(c, 200, 1000, 520, 'rgba(90,170,255,0.55)', 0.55 * fl * (o.monBoost ?? 1));
}

// Экран камеры наблюдения: кадр лифтового холла в зелёно-синем
function drawCCTV(c, t, o = {}) {
  c.fillStyle = '#0a0a0c'; c.fillRect(0, 0, W, H);
  // корпус
  rr(c, 30, 300, 1020, 1280, 60); fs(c, '#26262c', 10);
  rr(c, 70, 340, 940, 1200, 90); fs(c, '#0b0f0c', 8);
  c.save(); rr(c, 80, 350, 920, 1180, 86); c.clip();
  c.save(); c.translate(80, 350); c.scale(920 / W, 1180 / H);
  c.translate(W / 2, H / 2); const z = o.zoom ?? 1; c.scale(z, z); c.translate(-(o.zx ?? W / 2), -(o.zy ?? H / 2));
  drawLiftHall(c, t, { doors: o.doors ?? 0, ind: o.ind ?? '-7', flick: 1, inCabin: o.inCabin, cabinCol: '#e6dcc0' });
  if (o.extra) o.extra(c);
  c.restore();
  // окраска CCTV
  c.globalCompositeOperation = 'color'; c.fillStyle = o.tint || '#3d8f7a'; c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'source-over';
  if (o.redBleed) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = o.redBleed; glow(c, 540, 300 + 350 * 0 + 380, 600, 'rgba(255,30,30,0.9)'); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
  // строки развёртки
  c.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 350; y < 1530; y += 6) c.fillRect(80, y, 920, 3);
  const bandY = 350 + ((t * 260) % 1300); c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(80, bandY, 920, 70);
  // шум
  c.globalAlpha = 0.18; c.drawImage(grain[Math.floor(t * FPS) % grain.length], 80, 350, 920, 1180); c.globalAlpha = 1;
  // OSD
  c.fillStyle = '#e8ffe8'; c.font = `800 44px ${FONT}`; c.textAlign = 'left';
  c.fillText('КАМ-03 · ЛИФТ', 130, 430);
  const secs = Math.floor(o.clockSec ?? t);
  c.textAlign = 'right'; c.fillText(`03:00:${String(secs % 60).padStart(2, '0')}`, 950, 430);
  if (Math.floor(t * 2) % 2) { ell(c, 140, 1460, 14, 14); fs(c, '#ff2020', 0); c.textAlign = 'left'; c.fillText('REC', 168, 1476); }
  c.restore();
  // блик стекла
  c.save(); rr(c, 80, 350, 920, 1180, 86); c.clip();
  const g = c.createRadialGradient(540, 940, 200, 540, 940, 900); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.7)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.globalAlpha = 0.08; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(380, 600, 380, 160, -0.5, 0, Math.PI * 2); c.fill();
  c.restore();
  // кнопки корпуса
  for (let i = 0; i < 4; i++) { ell(c, 700 + i * 80, 1560, 16, 16); fs(c, '#444', 5); }
  ell(c, 160, 1560, 10, 10); fs(c, '#4dff7a', 0); glow(c, 160, 1560, 30, 'rgba(80,255,120,0.8)');
}

// Интерьер кабины лифта
function drawCabin(c, t, o = {}) {
  const red = o.red ?? 0, fl = o.flick ?? 1;
  let g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, lerpCol('#8a7650', '#7a1010', red)); g.addColorStop(1, lerpCol('#2a2014', '#200404', red));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // панели
  c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 6;
  for (let i = 0; i < 4; i++) c.strokeRect(40 + i * 260, 420, 220, 1300);
  // поручень
  rr(c, -20, 1180, W + 40, 26, 13); fs(c, '#b9b0a0', 6);
  // плафон
  rr(c, 240, 60, 600, 70, 30); fs(c, lerpCol('#fff3c4', '#ff4040', red), 7);
  glow(c, 540, 100, 700, red > 0.5 ? 'rgba(255,40,40,0.8)' : 'rgba(255,230,170,0.7)', 0.7 * fl);
  // табло этажей
  rr(c, 380, 190, 320, 150, 16); fs(c, '#0b0505', 8);
  sevenSeg(c, o.ind ?? ' 1', 540, 220, 92, '#ff2a2a', 1);
  // панель кнопок
  rr(c, 860, 620, 170, 520, 14); fs(c, '#2c2c30', 7);
  const btns = ['16', '12', '8', '4', '1', '−7'];
  for (let i = 0; i < 6; i++) {
    const lit = (o.litBtn === i);
    ell(c, 945, 690 + i * 78, 28, 28); fs(c, lit ? '#ff4a3a' : '#5a5a62', 5);
    if (lit) glow(c, 945, 690 + i * 78, 90, 'rgba(255,60,40,0.9)');
    c.fillStyle = lit ? '#fff' : '#ddd'; c.font = `900 22px ${FONT}`; c.textAlign = 'center'; c.fillText(btns[i], 945, 698 + i * 78);
  }
}

// Длинный коридор в перспективе с будкой в конце
function drawLongCorridor(c, t, o = {}) {
  const vx = 540, vy = 860;
  c.fillStyle = '#0d0204'; c.fillRect(0, 0, W, H);
  const N = 14;
  // сегменты: от дальнего к ближнему
  for (let i = N; i >= 0; i--) {
    const z0 = 1 + i * 1.0, z1 = 1 + (i + 1) * 1.0;
    const p = z => 1 / z;
    const s0 = p(z0) * 1.0, s1 = p(z1) * 1.0;
    const bw = 900, bh = 1500;
    const r0 = { l: vx - bw * s0, r: vx + bw * s0, t: vy - bh * 0.55 * s0, b: vy + bh * 0.6 * s0 };
    const r1 = { l: vx - bw * s1, r: vx + bw * s1, t: vy - bh * 0.55 * s1, b: vy + bh * 0.6 * s1 };
    const shade = clamp(1 - i / N * 0.95);
    // пульс красных ламп волной к будке
    const pulse = 0.5 + 0.5 * Math.sin(t * 5 - i * 0.7);
    const wallC = `rgb(${Math.round(70 * shade + 40 * pulse * shade)},${Math.round(8 * shade)},${Math.round(12 * shade)})`;
    // левая стена
    c.fillStyle = wallC; c.beginPath(); c.moveTo(r0.l, r0.t); c.lineTo(r1.l, r1.t); c.lineTo(r1.l, r1.b); c.lineTo(r0.l, r0.b); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(r0.r, r0.t); c.lineTo(r1.r, r1.t); c.lineTo(r1.r, r1.b); c.lineTo(r0.r, r0.b); c.closePath(); c.fill();
    // пол/потолок
    c.fillStyle = `rgb(${Math.round(30 * shade)},${Math.round(6 * shade)},${Math.round(8 * shade)})`;
    c.beginPath(); c.moveTo(r0.l, r0.b); c.lineTo(r1.l, r1.b); c.lineTo(r1.r, r1.b); c.lineTo(r0.r, r0.b); c.closePath(); c.fill();
    c.fillStyle = `rgb(${Math.round(18 * shade)},${Math.round(4 * shade)},${Math.round(6 * shade)})`;
    c.beginPath(); c.moveTo(r0.l, r0.t); c.lineTo(r1.l, r1.t); c.lineTo(r1.r, r1.t); c.lineTo(r0.r, r0.t); c.closePath(); c.fill();
    // рёбра
    c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = Math.max(2, 10 * s1);
    c.strokeRect(r1.l, r1.t, r1.r - r1.l, r1.b - r1.t);
    // лампа на потолке
    const lx = vx, ly = r1.t + 20 * s1;
    c.fillStyle = `rgba(255,${Math.round(40 + 40 * pulse)},40,${0.5 + 0.5 * pulse})`;
    c.fillRect(lx - 70 * s1, ly, 140 * s1, 16 * s1);
    glow(c, lx, ly + 40 * s1, 500 * s1, 'rgba(255,30,30,0.8)', 0.35 * pulse * shade);
  }
  // будка в конце
  const s = 1 / (1 + (N + 1)) ; // дальний план
  const bs = 0.16;
  c.save(); c.translate(vx, vy + 60);
  c.scale(bs, bs);
  rr(c, -520, -900, 1040, 900, 20); fs(c, '#2a1a14', 14);
  rr(c, -380, -780, 760, 440, 14); fs(c, '#ffb060', 14);
  c.save(); rr(c, -380, -780, 760, 440, 14); c.clip();
  // силуэт сидящего двойника
  c.fillStyle = '#1a0d08'; ell(c, 0, -470, 140, 140); c.fill(); rr(c, -170, -360, 340, 200, 60); c.fill();
  c.beginPath(); c.ellipse(0, -560, 150, 60, 0, Math.PI, 0); c.fill();
  c.restore();
  c.restore();
  glow(c, vx, vy - 20, 220, 'rgba(255,170,80,0.8)', 0.8);
  // туман
  const fg = c.createRadialGradient(vx, vy, 50, vx, vy, 800); fg.addColorStop(0, 'rgba(120,20,30,0.0)'); fg.addColorStop(1, 'rgba(10,0,4,0.6)');
  c.fillStyle = fg; c.fillRect(0, 0, W, H);
}

// =====================================================================
//  ЧАСТИЦЫ, ЗЕРНО, ВИНЬЕТКА
// =====================================================================
function dust(c, t, col = 'rgba(255,200,170,', n = 70, amt = 1) {
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const x = (hash(i * 2.3) * W + Math.sin(t * 0.3 + i) * 40 + t * 12 * (hash(i) - 0.5)) % W;
    const y = (hash(i * 5.1) * H - t * (8 + hash(i * 1.1) * 20) + H * 4) % H;
    const r = 1.5 + hash(i * 9.3) * 4;
    const a = (0.15 + 0.35 * hash(i * 4.4)) * (0.6 + 0.4 * Math.sin(t * 2 + i)) * amt;
    c.fillStyle = col + a + ')'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}
function vignette(c, a = 0.75, col = '0,0,0') {
  const g = c.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, H * 0.75);
  g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${a})`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
function applyGrain(c, t) {
  c.save(); c.globalAlpha = 0.07; c.globalCompositeOperation = 'overlay';
  c.drawImage(grain[Math.floor(t * FPS) % grain.length], 0, 0, W, H); c.restore();
}

// =====================================================================
//  КАМЕРА
// =====================================================================
function camera(c, x, y, z = 1, r = 0) {
  c.translate(W / 2, H / 2); c.scale(z, z); c.rotate(r); c.translate(-x, -y);
}
function shake(t, amp, f = 23) { return [ (noise1(t * f) - 0.5) * 2 * amp, (noise1(t * f + 50) - 0.5) * 2 * amp ]; }

// =====================================================================
//  ШОТЫ
// =====================================================================
const SHOTS = {
  // 1. ХУК: Гоша перед лифтом, табло переключается на «-7»
  hook(c, lt, d, T) {
    const tFlip = wordTime('лифт') - T.shotStart + 0.2;
    const flipped = lt > tFlip;
    const glitch = lt > tFlip - 0.25 && lt < tFlip + 0.1;
    const redP = flipped ? ease((lt - tFlip) / 0.6) : 0;
    const [sx, sy] = shake(lt, flipped ? 6 * (1 - ease((lt - tFlip) / 1.2)) + 1 : 1);
    const z = lerp(1.0, 1.16, ease(lt / d));
    c.save(); camera(c, 540 + sx, 980 + sy - lt * 8, z);
    drawLiftHall(c, lt, { ind: glitch ? (Math.floor(lt * 30) % 2 ? '-8' : '88') : (flipped ? '-7' : ' 1'), red: redP, flick: flipped ? flicker(lt, 2, 22, 0.8) : flicker(lt, 3) });
    const surprised = lt > tFlip + 0.05;
    drawGosha(c, 540, 1560, 1.28, {
      t: lt, headTurn: surprised ? 0 : 0.15, look: { x: 0, y: -1 }, headTilt: surprised ? -0.04 : 0,
      eyes: surprised ? 'wide' : (lt < 1.4 ? 'squint' : 'normal'), mouth: surprised ? 'o' : 'grit', brow: surprised ? 'up' : 'worried',
      armL: { a1: 0.25, a2: -0.2 }, armR: { a1: -0.25, a2: 0.2 }, sweat: true, bob: surprised ? -6 * Math.exp(-(lt - tFlip) * 5) : 0,
    }, { dir: 1, shadow: 0.55, rim: `rgba(255,${Math.round(80 - 60 * redP)},60,0.45)`, tint: `rgba(120,0,0,${0.1 + 0.15 * redP})` });
    c.restore();
    if (flipped) { c.fillStyle = `rgba(255,0,0,${0.25 * Math.max(0, 1 - (lt - tFlip) * 2) + 0.06 * Math.sin(lt * 8) ** 2})`; c.fillRect(0, 0, W, H); }
    dust(c, lt);
    vignette(c, 0.8);
  },

  // 2. БУДКА: Гоша пьёт чай, переводит взгляд на мониторы
  booth(c, lt, d, T) {
    const tLook = wordTime('смотреть') - T.shotStart;
    const sip = ramp(lt, 1.0, 1.6) * (1 - ramp(lt, 2.8, 3.4));
    const look = ramp(lt, tLook - 0.3, tLook + 0.2);
    const z = lerp(1.08, 1.0, easeOut(lt / 1.5)) + lt * 0.006;
    c.save(); camera(c, 540 - lt * 4, 960, z);
    drawBooth(c, lt, { clock: 2 + 58 / 60 + lt / 3600,
      char: c2 => drawGosha(c2, 560, 1830, 1.5, {
        t: lt, headTurn: lerp(0.1, -0.75, look), look: { x: lerp(0.1, -1, look), y: 0.1 }, eyes: sip > 0.6 ? 'happy' : 'normal',
        mouth: sip > 0.6 ? 'smile' : 'flat', brow: 'neutral', mug: true,
        armR: { a1: lerp(-0.2, -2.3, sip), a2: lerp(2.2, 2.6, sip) }, armL: { a1: 0.6, a2: -1.6 }, headTilt: -0.04 * sip,
      }, { dir: 1, shadow: 0.45, rim: 'rgba(110,170,255,0.55)', tint: 'rgba(40,20,80,0.08)' }) });
    c.restore();
    dust(c, lt, 'rgba(255,190,120,', 50, 0.8);
    vignette(c, 0.7);
  },

  // 3. МОНИТОР: лифт открывается сам, пустой; табло -7; реакция Гоши
  monitor(c, lt, d, T) {
    const tOpen = wordTime('лифт', 'start', T.shotStart) - T.shotStart;
    const tMinus = wordTime('минус', 'start', T.shotStart) - T.shotStart;
    const reactAt = d - 1.25;
    if (lt < reactAt) {
      const doors = ease((lt - tOpen) / 1.6);
      const zoomP = ease((lt - tMinus + 0.2) / 1.0);
      const z = lerp(1.0, 1.08, lt / d);
      c.save(); camera(c, 540, 960, z);
      drawCCTV(c, lt, { doors, ind: '-7', zoom: lerp(1, 2.6, zoomP), zx: 540, zy: lerp(960, 470, zoomP), clockSec: lt, redBleed: 0.35 * zoomP * (0.7 + 0.3 * Math.sin(lt * 10)) });
      c.restore();
    } else {
      // крупный план — реакция
      const p = lt - reactAt;
      const z = lerp(1.6, 1.9, p / 1.25);
      c.save(); camera(c, 540, 1180, z);
      drawBooth(c, lt + 10, { monBoost: 1.6, char: c2 => drawGosha(c2, 560, 1830, 1.5, {
        t: lt, headTurn: -0.55, look: { x: -1, y: 0 }, eyes: 'wide', mouth: p > 0.4 ? 'o' : 'flat', brow: 'up', noBlink: true,
        armL: { a1: 0.6, a2: -1.6 }, armR: { a1: -0.2, a2: 2.2 }, mug: true, sweat: true,
      }, { dir: -1, shadow: 0.6, rim: 'rgba(110,190,255,0.75)', tint: 'rgba(20,40,120,0.18)' }) });
      c.restore();
    }
    dust(c, lt, 'rgba(160,220,255,', 40, 0.6);
    vignette(c, 0.75);
  },

  // 4. ПРОХОД: Гоша идёт с фонарём (параллакс), заходит, двери захлопываются
  walk(c, lt, d, T) {
    const tSlam = wordTime('захлоп') - T.shotStart;
    const sideEnd = tSlam - 1.1;
    if (lt < sideEnd) {
      const px = lerp(250, 1640, ease(lt / sideEnd) * 0.25 + (lt / sideEnd) * 0.75);
      const camX = px - 560;
      // дальний фон
      c.fillStyle = '#12060c'; c.fillRect(0, 0, W, H);
      const par = (f, fn) => { c.save(); c.translate(-camX * f, 0); fn(); c.restore(); };
      par(0.4, () => { for (let i = -2; i < 8; i++) { rr(c, i * 420, 400, 300, 900, 6); fs(c, '#2a0c14', 6);
        glow(c, i * 420 + 150, 380, 260, 'rgba(255,60,60,0.7)', 0.35 * flicker(lt, i, 12, 0.9)); } });
      par(1.0, () => {
        const g = c.createLinearGradient(0, 1250, 0, H); g.addColorStop(0, '#2a0a10'); g.addColorStop(1, '#070103');
        c.fillStyle = g; c.fillRect(-400, 1250, 3000, H);
        // двери лифта справа по ходу
        rr(c, 1580, 560, 330, 700, 8); fs(c, '#d8c79a', 8);
        glow(c, 1745, 900, 400, 'rgba(255,220,150,0.8)', 0.5);
        hazard(c, 1560, 500, 370, 50, 0.9);
        drawGosha(c, px, 1640, 1.25, { t: lt, walk: lt * 7.5, headTurn: 0.55, look: { x: 1, y: 0 }, eyes: 'normal', brow: 'worried', mouth: 'flat', flashlight: true,
          armR: { a1: 1.35, a2: -0.2 } }, { dir: 1, shadow: 0.6, rim: 'rgba(255,90,70,0.5)', tint: 'rgba(80,0,20,0.12)' });
        // луч фонаря
        c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.22;
        const lg = c.createLinearGradient(px + 300, 0, px + 1100, 0); lg.addColorStop(0, '#fff0c0'); lg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = lg; c.beginPath(); c.moveTo(px + 300, 1215); c.lineTo(px + 1100, 880); c.lineTo(px + 1100, 1560); c.closePath(); c.fill(); c.restore();
      });
      // передний план: трубы, быстрый параллакс
      par(1.7, () => { for (let i = -1; i < 9; i++) { rr(c, i * 600 + 200, -50, 90, H + 100, 30); fs(c, '#0a0204', 8); } });
    } else {
      // вид спереди: Гоша в кабине, двери захлопываются
      const p = lt - sideEnd;
      const slam = tSlam - sideEnd;
      const doors = 1 - easeIn((p - slam + 0.25) / 0.25);
      const hit = p > slam;
      const [sx, sy] = shake(lt, hit ? 18 * Math.exp(-(p - slam) * 4) : 0, 30);
      c.save(); camera(c, 540 + sx, 1000 + sy, lerp(1.15, 1.3, p / (d - sideEnd)));
      drawLiftHall(c, lt, { doors, ind: ' 1', red: 0.2, flick: flicker(lt, 5),
        inCabin: cc => drawGosha(cc, 540, 1430, 0.95, { t: lt, headTurn: 0, eyes: hit ? 'wide' : 'normal', mouth: hit ? 'o' : 'flat', brow: hit ? 'up' : 'worried', noShadow: false,
          look: { x: 0, y: 0 }, armL: { a1: 0.3, a2: -0.3 }, armR: { a1: -0.3, a2: 0.3 } }, { dir: -1, shadow: 0.35, rim: 'rgba(255,230,180,0.3)' }) });
      c.restore();
      if (hit && p - slam < 0.12) { c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, 0, W, H); }
    }
    dust(c, lt);
    vignette(c, 0.8);
  },

  // 5. КАБИНА: табло -1, -3, -5 синхронно с текстом; свет становится красным
  elevator(c, lt, d, T) {
    const S = T.shotStart;
    const t1 = wordTime('один', 'start', S) - S, t3 = wordTime('три', 'start', S) - S, t5 = wordTime('пять', 'start', S) - S;
    const tRed = wordTime('красн', 'start', S) - S;
    const ind = lt >= t5 ? '-5' : lt >= t3 ? '-3' : lt >= t1 ? '-1' : ' 1';
    const red = ease((lt - tRed + 0.1) / 0.3);
    const rumble = 4 + 10 * lt / d;
    const [sx, sy] = shake(lt, rumble, 26);
    const fl = red > 0 ? flicker(lt, 9, 20, 0.9) : flicker(lt, 4, 10, 0.4);
    c.save(); camera(c, 540 + sx, 1000 + sy, lerp(1.0, 1.22, ease(lt / d)), sx * 0.0008);
    drawCabin(c, lt, { ind, red, flick: fl, litBtn: 5 });
    const dart = Math.sin(lt * 3.1) > 0 ? 1 : -1;
    drawGosha(c, 470, 1900, 1.45, {
      t: lt, headTurn: 0.12 * dart, look: { x: dart * 0.8, y: -0.5 }, eyes: red > 0.5 ? 'wide' : 'normal', noBlink: red > 0.5,
      mouth: red > 0.5 ? 'grit' : 'flat', brow: 'worried', sweat: true,
      armL: { a1: 0.5, a2: -0.6 }, armR: { a1: -0.9, a2: -0.6 },
    }, { dir: 1, shadow: 0.55, rim: red > 0.5 ? 'rgba(255,40,40,0.75)' : 'rgba(255,230,160,0.4)', tint: `rgba(140,0,0,${0.25 * red})` });
    c.restore();
    c.fillStyle = `rgba(0,0,0,${(1 - fl) * 0.6})`; c.fillRect(0, 0, W, H);
    dust(c, lt, red > 0.5 ? 'rgba(255,90,90,' : 'rgba(255,220,170,', 60);
    vignette(c, 0.85, red > 0.5 ? '30,0,0' : '0,0,0');
  },

  // 6. КОРИДОР: двери открываются, длинный коридор, будка в конце
  corridor(c, lt, d, T) {
    const S = T.shotStart;
    const tSat = wordTime('сидел', 'start', S) - S;
    const doors = ease(lt / 1.0);
    const push = lt < tSat - 0.3 ? lerp(1.0, 1.35, ease(lt / (tSat - 0.3))) : lerp(1.35, 3.6, easeOut((lt - tSat + 0.3) / 0.5));
    c.save(); camera(c, 540, lerp(960, 900, ease(lt / d)), push);
    drawLongCorridor(c, lt);
    c.restore();
    // спина Гоши на переднем плане (уходит при наезде)
    if (lt < tSat - 0.1) {
      c.save(); camera(c, 540, 960, lerp(1.0, 1.15, lt / d));
      drawGosha(c, 540, 2150, 1.6, { t: lt, back: true, armL: { a1: 0.2, a2: -0.2 }, armR: { a1: -0.2, a2: 0.2 } },
        { dir: 1, shadow: 0.7, rim: 'rgba(255,40,40,0.7)', tint: 'rgba(40,0,0,0.3)' });
      c.restore();
    }
    // створки уезжают в стороны (вид изнутри кабины)
    if (doors < 1) {
      const dw = 560 * (1 - doors);
      c.fillStyle = '#5a2a22'; c.fillRect(0, 0, dw, H); c.fillRect(W - dw, 0, dw, H);
      c.strokeStyle = OUT; c.lineWidth = 10; c.strokeRect(0, -10, dw, H + 20); c.strokeRect(W - dw, -10, dw, H + 20);
    }
    dust(c, lt, 'rgba(255,90,90,', 70);
    vignette(c, 0.85, '20,0,0');
  },

  // 7. ДВОЙНИК: в окне будки сидит «второй я», поворачивается, жмёт кнопку
  double(c, lt, d, T) {
    const S = T.shotStart;
    const tTurn = wordTime('поверну', 'start', S) - S;
    const tPress = wordTime('нажал', 'start', S) - S;
    const turnP = ease((lt - tTurn + 0.6) / 1.1);
    const press = ease((lt - tPress) / 0.5);
    const pressed = lt > tPress + 0.5;
    const z = lerp(1.0, 1.12, lt / d) + (pressed ? 0.06 * Math.exp(-(lt - tPress - 0.5) * 6) : 0);
    const [sx, sy] = shake(lt, pressed ? 8 * Math.exp(-(lt - tPress - 0.5) * 4) : 1.5);
    c.save(); camera(c, 540 + sx, 960 + sy, z);
    // будка изнутри — холодный монитор снизу, красная тревога
    c.fillStyle = '#1a0e18'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(540, 1500, 100, 540, 1200, 1200); g.addColorStop(0, '#3a2a5a'); g.addColorStop(1, '#0a0510');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // двойник
    const back = turnP < 0.5;
    const sq = back ? lerp(1, 0.75, turnP * 2) : lerp(0.75, 1, (turnP - 0.5) * 2);
    drawGosha(c, 540, 1800, 1.5, {
      t: lt, back, headSquash: sq, headTurn: back ? 0 : lerp(0.8, 0, (turnP - 0.5) * 2), eyes: 'glow', mouth: 'creep', brow: 'angry', noBlink: true,
      look: { x: 0, y: 0 }, armL: { a1: 0.3, a2: -0.3 }, armR: back ? { a1: -0.3, a2: 0.3 } : { a1: lerp(0.18, 0.9, press), a2: lerp(0.25, -0.41, press) },
    }, { dir: -1, shadow: 0.75, rim: 'rgba(120,150,255,0.7)', tint: 'rgba(30,0,60,0.25)', floor: 0.6 });
    // стол с кнопкой
    c.fillStyle = '#1a0c08'; c.fillRect(-20, 1500, W + 40, 500);
    c.strokeStyle = OUT; c.lineWidth = 8; c.beginPath(); c.moveTo(-20, 1500); c.lineTo(W + 20, 1500); c.stroke();
    rr(c, 760, 1440, 170, 70, 12); fs(c, '#2a2a2a', 6);
    ell(c, 845, 1450 + press * 10, 44, 20); fs(c, pressed ? '#ff3020' : '#8a1010', 6);
    if (pressed) glow(c, 845, 1450, 300, 'rgba(255,40,30,0.95)', 0.9);
    c.restore();
    // рама окна будки + грязное стекло
    c.save(); c.strokeStyle = '#1a0a06'; c.lineWidth = 90; c.strokeRect(0, 0, W, H); c.restore();
    c.save(); c.globalAlpha = 0.07; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(100, 0); c.lineTo(420, 0); c.lineTo(0, 700); c.lineTo(0, 300); c.closePath(); c.fill(); c.restore();
    if (pressed) { c.fillStyle = `rgba(255,0,0,${0.3 * Math.exp(-(lt - tPress - 0.5) * 3) + 0.1})`; c.fillRect(0, 0, W, H); }
    dust(c, lt, 'rgba(180,160,255,', 40, 0.7);
    vignette(c, 0.85);
  },

  // 8. ПРОБУЖДЕНИЕ: Гоша вскакивает у мониторов, выдыхает
  wake(c, lt, d, T) {
    const S = T.shotStart;
    const tSon = wordTime('сон', 'start', S) - S;
    const jolt = lt < 0.5;
    const relief = ease((lt - tSon + 0.3) / 0.6);
    const [sx, sy] = shake(lt, jolt ? 14 * (1 - lt / 0.5) : 0, 30);
    const z = lerp(1.2, 1.06, easeOut(lt / 1.0)) + lt * 0.004;
    c.save(); camera(c, 540 + sx, 1000 + sy, z);
    drawBooth(c, lt + 20, { clock: 3 + 0.5 / 60, mugOnDesk: true,
      char: c2 => drawGosha(c2, 560, 1760 + (jolt ? -30 * Math.sin(lt / 0.5 * Math.PI) : 0), 1.3, {
        t: lt, headTurn: lt < 1.6 ? lerp(-0.6, 0.6, ease((lt - 0.6) / 0.8)) : lerp(0.6, 0, ease(lt - 1.8)),
        look: { x: lt < 1.6 ? -1 : 0.3, y: 0 }, noBlink: lt < 1,
        eyes: relief > 0.5 ? 'happy' : (lt < 1.2 ? 'wide' : 'normal'), mouth: relief > 0.5 ? 'smile' : (lt < 1.2 ? 'open' : 'flat'),
        brow: relief > 0.5 ? 'neutral' : 'up', sweat: relief < 0.5,
        armL: { a1: 0.6, a2: -1.6 }, armR: { a1: lerp(-0.6, -0.2, relief), a2: lerp(1.2, 2.2, relief) },
        bob: relief * -6 * Math.sin(lt * 2),
      }, { dir: 1, shadow: 0.45, rim: 'rgba(110,170,255,0.55)', tint: 'rgba(40,20,80,0.08)' }) });
    c.restore();
    if (lt < 0.15) { c.fillStyle = `rgba(255,255,255,${0.6 * (1 - lt / 0.15)})`; c.fillRect(0, 0, W, H); }
    dust(c, lt, 'rgba(255,190,120,', 50, 0.8);
    vignette(c, 0.7);
  },

  // 9. ФИНАЛ: на мониторе лифт открывается, выходит «второй я»; крупный план ужаса
  final(c, lt, d, T) {
    const S = T.shotStart;
    const tOut = wordTime('вышел', 'start', S) - S;
    const faceAt = tOut + 0.55;
    if (lt < faceAt) {
      const doors = ease((lt - 0.4) / 1.2);
      const walkP = ease((lt - 1.6) / (tOut - 1.4));
      const z = lerp(1.0, 1.25, ease(lt / faceAt));
      c.save(); camera(c, 540, 960, z);
      drawCCTV(c, lt, { doors, ind: '-7', clockSec: 31 + lt, tint: '#3d7f8f',
        inCabin: cc => { if (walkP <= 0) drawGosha(cc, 540, 1430, lerp(0.85, 0.85, 0), { t: lt, eyes: 'glow', mouth: 'creep', noBlink: true }, { shadow: 0.4 }); },
        extra: cc => { if (walkP > 0) drawGosha(cc, 540, lerp(1430, 1720, walkP), lerp(0.85, 1.25, walkP), { t: lt, walk: lt * 6, eyes: 'glow', mouth: 'creep', noBlink: true, look: { x: 0, y: 0 } }, { shadow: 0.4 }); } });
      c.restore();
    } else {
      const p = lt - faceAt;
      const z = lerp(2.3, 3.2, easeOut(p / (d - faceAt)));
      const [sx, sy] = shake(lt, 6, 30);
      c.save(); camera(c, 560 + sx, 1240 + sy, z);
      drawBooth(c, lt + 30, { monBoost: 2, char: c2 => drawGosha(c2, 560, 1830, 1.5, {
        t: lt, headTurn: -0.35, look: { x: -0.6, y: 0 }, eyes: 'wide', mouth: 'open', brow: 'up', noBlink: true, sweat: true,
        armL: { a1: 0.6, a2: -1.6 }, armR: { a1: -0.2, a2: 2.2 } }, { dir: -1, shadow: 0.65, rim: 'rgba(110,190,255,0.85)', tint: 'rgba(20,40,120,0.22)' }) });
      c.restore();
      // в последние 0.25 с — резкая чёрная склейка
      if (lt > d - 0.25) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
    }
    dust(c, lt, 'rgba(160,220,255,', 40, 0.6);
    vignette(c, 0.8);
  },

  // 10. CTA: два Гоши, табло «-7», название эпизода
  cta(c, lt, d, T) {
    const fade = ease(lt / 0.6);
    c.fillStyle = '#0a0103'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(540, 760, 50, 540, 900, 1100); g.addColorStop(0, '#5a0a0f'); g.addColorStop(1, '#0a0103');
    c.globalAlpha = fade; c.fillStyle = g; c.fillRect(0, 0, W, H);
    // табло
    rr(c, 330, 250, 420, 170, 20); fs(c, '#0b0505', 10);
    sevenSeg(c, '-7', 540, 280, 112, '#ff2a2a', flicker(lt, 11, 12, 0.7));
    // два Гоши спина к спине
    const br = Math.sin(lt * 1.5) * 0.02;
    drawGosha(c, 330, 1480, 1.05, { t: lt, headTurn: 0.45, look: { x: 1, y: 0 }, eyes: 'wide', brow: 'worried', mouth: 'flat', sweat: true, lean: br },
      { dir: -1, shadow: 0.5, rim: 'rgba(255,60,60,0.6)', tint: 'rgba(80,0,0,0.15)' });
    drawGosha(c, 760, 1480, 1.05, { t: lt, headTurn: -0.45, look: { x: -1, y: 0 }, eyes: 'glow', brow: 'angry', mouth: 'creep', noBlink: true, lean: -br },
      { dir: 1, shadow: 0.6, rim: 'rgba(140,150,255,0.6)', tint: 'rgba(30,0,60,0.2)' });
    // знак вопроса
    c.save(); c.font = `900 260px ${FONT}`; c.textAlign = 'center'; c.lineWidth = 16; c.strokeStyle = '#000'; c.lineJoin = 'round';
    const qy = 900 + Math.sin(lt * 3) * 14; c.strokeText('?', 545, qy); c.fillStyle = PAL.yellow; c.fillText('?', 545, qy); c.restore();
    // название
    c.save(); c.textAlign = 'center'; c.lineJoin = 'round';
    c.font = `900 74px ${FONT}`; c.lineWidth = 14; c.strokeStyle = '#000';
    c.strokeText('ЛИФТ НА МИНУС', 540, 560); c.fillStyle = PAL.yellow; c.fillText('ЛИФТ НА МИНУС', 540, 560);
    c.strokeText('СЕДЬМОЙ', 540, 650); c.fillText('СЕДЬМОЙ', 540, 650); c.restore();
    c.globalAlpha = 1;
    dust(c, lt, 'rgba(255,90,90,', 60);
    vignette(c, 0.8);
  },
};

// =====================================================================
//  СУБТИТРЫ (вшитые): крупные белые, чёрная обводка, ключевые слова жёлтым
// =====================================================================
let SUBS = [];
function buildSubs() {
  SUBS = [];
  for (const ln of TL.lines) {
    let cur = [];
    const flush = () => { if (cur.length) SUBS.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end }); cur = []; };
    for (const w of ln.words) {
      const len = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
      if (cur.length && (len > 16 || cur.length >= 3)) flush();
      cur.push(w);
      if (/[.,:;!?—]$/.test(w.w) && cur.length >= 2) flush();
    }
    flush();
  }
  for (let i = 0; i < SUBS.length; i++) {
    const nx = SUBS[i + 1];
    SUBS[i].show = SUBS[i].start - 0.05;
    SUBS[i].hide = nx ? Math.min(nx.start - 0.05, SUBS[i].end + 0.6) : SUBS[i].end + 1.2;
  }
}
function drawSubs(c, t) {
  const s = SUBS.find(x => t >= x.show && t < x.hide);
  if (!s) return;
  const pop = easeOut((t - s.show) / 0.12);
  const size = 96;
  c.save(); c.font = `900 ${size}px ${FONT}`; c.textBaseline = 'middle'; c.lineJoin = 'round';
  // разбиение на строки по ширине
  const words = s.words.map(w => ({ ...w, txt: w.w.toUpperCase().replace(/—$/, ' —') }));
  const sp = c.measureText(' ').width;
  const lines = []; let cur = [], cw = 0;
  for (const w of words) { const ww = c.measureText(w.txt).width; if (cur.length && cw + sp + ww > 940) { lines.push(cur); cur = []; cw = 0; } cur.push({ ...w, ww }); cw += (cur.length > 1 ? sp : 0) + ww; }
  lines.push(cur);
  const baseY = 1490 - (lines.length - 1) * size * 0.55;
  c.translate(W / 2, baseY); c.scale(lerp(0.82, 1, pop), lerp(0.82, 1, pop)); c.translate(-W / 2, -baseY);
  lines.forEach((ln, li) => {
    const tw = ln.reduce((a, w) => a + w.ww, 0) + sp * (ln.length - 1);
    let x = W / 2 - tw / 2; const y = baseY + li * size * 1.1;
    for (const w of ln) {
      c.lineWidth = 20; c.strokeStyle = '#000'; c.strokeText(w.txt, x, y + 4);
      c.lineWidth = 16; c.strokeText(w.txt, x, y);
      const active = t >= w.start - 0.03;
      c.fillStyle = w.hl ? PAL.yellow : '#ffffff';
      c.globalAlpha = active ? 1 : 0.92;
      c.fillText(w.txt, x, y); c.globalAlpha = 1;
      x += w.ww + sp;
    }
  });
  c.restore();
}

// =====================================================================
//  ПУБЛИЧНЫЙ API
// =====================================================================
window.STUDIO = {
  async init(timeline, fontB64) {
    TL = timeline;
    main = document.getElementById('cv'); main.width = W; main.height = H; ctx = main.getContext('2d');
    charCv = mkCanvas(700, 1000); charCtx = charCv.getContext('2d');
    if (fontB64) {
      const bin = Uint8Array.from(atob(fontB64), ch => ch.charCodeAt(0));
      const ff = new FontFace('Studio', bin.buffer, { weight: '100 900' }); await ff.load(); document.fonts.add(ff); FONT = 'Studio';
    }
    for (let k = 0; k < 6; k++) {
      const g = mkCanvas(540, 960), gc = g.getContext('2d'), id = gc.createImageData(540, 960);
      for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
      gc.putImageData(id, 0, 0); grain.push(g);
    }
    buildSubs();
    return { subs: SUBS.map(s => ({ start: s.start, end: s.hide, text: s.words.map(w => w.w).join(' ') })) };
  },
  frame(t, withSubs = true) {
    const c = ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    const shots = TL.shots;
    let k = shots.findIndex(s => t >= s.start && t < s.end); if (k < 0) k = shots.length - 1;
    const sh = shots[k];
    const lt = t - sh.start, d = sh.end - sh.start;
    c.save(); const T_ = { shotStart: sh.start, global: t }; if (SHOTS[sh.id]) SHOTS[sh.id](c, lt, d, T_); else GENERIC(c, lt, d, T_, sh.spec); c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // переходы: короткое затемнение на стыках (кроме резких склеек)
    const edge = Math.min(lt, d - lt);
    const hard = (TL.hard_cuts || ['walk', 'double', 'cta']).includes(sh.id) && lt < d / 2;
    if (!hard && edge < 0.18) { c.fillStyle = `rgba(0,0,0,${(1 - edge / 0.18) * 0.85})`; c.fillRect(0, 0, W, H); }
    if (t < 0.35) { c.fillStyle = `rgba(0,0,0,${1 - t / 0.35})`; c.fillRect(0, 0, W, H); }
    applyGrain(c, t);
    if (withSubs) drawSubs(c, t);
    const end = TL.duration;
    if (t > end - 0.6) { c.fillStyle = `rgba(0,0,0,${(t - (end - 0.6)) / 0.6})`; c.fillRect(0, 0, W, H); }
  },
};
