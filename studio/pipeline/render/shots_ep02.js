// =====================================================================
//  ЭПИЗОД 2 — «НУЛЕВОЙ МАРШРУТ»: ночной автобус, зеркало, толпа
//  Использует ядро engine.js (Гоша, свет, камера, частицы, субтитры).
// =====================================================================

// ---------- общие помощники эпизода ----------
function lineStart(shotId, k = 0, which = 'start') {
  const ls = TL.lines.filter(l => l.shot === shotId);
  return (ls[k] || ls[ls.length - 1])[which];
}
function rainFx(c, t, n = 160, a = 0.35, ang = 0.18, len = 60) {
  c.save(); c.strokeStyle = `rgba(170,190,255,${a})`; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const sp = 1500 + hash(i * 3.3) * 900;
    const x = (hash(i * 1.7) * (W + 400) - 200 + t * sp * ang) % (W + 400) - 100;
    const y = (hash(i * 9.1) * H + t * sp) % (H + 200) - 100;
    c.lineWidth = 1.5 + hash(i) * 2.5;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - len * ang, y - len); c.stroke();
  }
  c.restore();
}
function splashes(c, t, y0, y1, n = 30) {
  c.save(); c.strokeStyle = 'rgba(180,200,255,0.35)'; c.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const ph = (t * 2.3 + hash(i * 5.5)) % 1; const x = hash(i * 2.2 + Math.floor(t * 2.3 + hash(i * 5.5))) * W;
    const y = lerp(y0, y1, hash(i * 7.7)); const r = ph * 22;
    c.globalAlpha = 1 - ph; c.beginPath(); c.ellipse(x, y, r, r * 0.3, 0, 0, Math.PI * 2); c.stroke();
  }
  c.restore();
}
function nightSky(c, top = '#0b0d22', bot = '#2a1438') {
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bot);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
// силуэты панельных домов с окнами
function blocks(c, t, yBase, off = 0, seed = 0, scale = 1, lit = 0.25, col = '#11122a') {
  for (let i = -1; i < 8; i++) {
    const bw = (220 + hash(i + seed) * 160) * scale, bh = (500 + hash(i * 3 + seed) * 600) * scale;
    const x = i * 230 * scale - (off % (230 * scale)) - 100 + (Math.floor(off / (230 * scale)) * 0);
    const id = i + Math.floor(off / (230 * scale)) + seed * 17;
    c.fillStyle = col; c.fillRect(x, yBase - bh, bw, bh);
    for (let r = 0; r < bh / (46 * scale) - 1; r++) for (let k = 0; k < bw / (40 * scale) - 1; k++) {
      const hv = hash(id * 31.7 + r * 7.1 + k * 3.3);
      if (hv < lit) { c.fillStyle = hv < lit * 0.3 ? 'rgba(255,240,180,0.85)' : 'rgba(255,170,80,0.7)';
        c.fillRect(x + 14 * scale + k * 40 * scale, yBase - bh + 20 * scale + r * 46 * scale, 18 * scale, 24 * scale); }
    }
  }
}
function streetLamp(c, x, y, h, t, fl = 1) {
  c.strokeStyle = OUT; c.lineWidth = 22; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.quadraticCurveTo(x, y - h - 60, x + 110, y - h - 50); c.stroke();
  c.strokeStyle = '#2a2a36'; c.lineWidth = 12; c.stroke();
  rr(c, x + 80, y - h - 66, 90, 34, 10); fs(c, '#333', 6);
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.32 * fl;
  const g = c.createLinearGradient(0, y - h - 40, 0, y); g.addColorStop(0, '#ffb060'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(x + 95, y - h - 34); c.lineTo(x + 155, y - h - 34); c.lineTo(x + 420, y); c.lineTo(x - 170, y); c.closePath(); c.fill();
  c.restore();
  glow(c, x + 125, y - h - 30, 260, 'rgba(255,170,80,0.9)', 0.8 * fl);
}
function fog(c, a = 0.5, col = '120,110,160', y = H * 0.55) {
  const g = c.createLinearGradient(0, y - 700, 0, y + 500);
  g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.5, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
function ledText(c, txt, x, y, size, col = '#ff9a2a', a = 1) {
  c.save(); c.globalAlpha = a; c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = col; c.shadowBlur = size * 0.5; c.fillStyle = col; c.fillText(txt, x, y); c.shadowBlur = 0;
  c.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = -size; k < size; k += 6) c.fillRect(x - size * txt.length * 0.4, y + k, size * txt.length * 0.8, 2);
  c.restore();
}

// ---------- автобус ----------
function busFront(c, x, y, s, t, o = {}) {
  c.save(); c.translate(x, y); c.scale(s, s);
  // кузов
  rr(c, -440, -930, 880, 900, 70); fs(c, '#6e1418', 10);
  let g = c.createLinearGradient(-440, 0, 440, 0); g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(0.3, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = g; rr(c, -440, -930, 880, 900, 70); c.fill();
  // табло маршрута
  rr(c, -230, -905, 460, 80, 12); fs(c, '#0a0505', 7);
  ledText(c, '0', -150, -865, 64, '#ff9a2a', o.signA ?? 1);
  ledText(c, '·  ПАРК', 40, -865, 40, '#ff9a2a', o.signA ?? 1);
  // лобовое стекло
  rr(c, -390, -810, 780, 430, 40);
  g = c.createLinearGradient(0, -810, 0, -380); g.addColorStop(0, '#0a0e1e'); g.addColorStop(1, '#1f2a4a'); fs(c, g, 8);
  c.save(); rr(c, -390, -810, 780, 430, 40); c.clip();
  // силуэт водителя
  c.fillStyle = '#05060c'; ell(c, -170, -520, 70, 80); c.fill(); rr(c, -270, -460, 200, 160, 50); c.fill();
  c.beginPath(); c.ellipse(-170, -585, 95, 28, 0, 0, Math.PI * 2); c.fill();
  // отражения
  c.globalAlpha = 0.12; c.fillStyle = '#cfe0ff'; c.beginPath(); c.moveTo(-300, -810); c.lineTo(-150, -810); c.lineTo(-380, -380); c.lineTo(-460, -380); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(150, -810); c.lineTo(200, -810); c.lineTo(0, -380); c.lineTo(-50, -380); c.closePath(); c.fill(); c.globalAlpha = 1;
  // капли
  for (let i = 0; i < 40; i++) { const dx = -380 + hash(i * 2.9) * 760, dy = -800 + ((hash(i * 4.1) * 420 + t * 40 * hash(i)) % 420);
    ell(c, dx, dy, 4, 6); fs(c, 'rgba(200,220,255,0.35)', 0); }
  c.restore();
  // дворники
  for (const sx of [-1, 1]) {
    const a = -0.2 + Math.sin(t * 3.2 + (sx > 0 ? 0.4 : 0)) * 0.75;
    c.save(); c.translate(sx * 200, -385); c.rotate(a - Math.PI / 2 * 0 ); c.strokeStyle = OUT; c.lineWidth = 12;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a) * 330, -Math.cos(a) * 330); c.stroke(); c.restore();
  }
  // решётка, фары
  rr(c, -190, -300, 380, 120, 14); fs(c, '#2a0808', 6);
  c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 6; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(-170, -280 + k * 22); c.lineTo(170, -280 + k * 22); c.stroke(); }
  for (const sx of [-1, 1]) {
    ell(c, sx * 310, -230, 70, 58); fs(c, '#fff8e0', 8);
    ell(c, sx * 310, -230, 40, 32); fs(c, '#ffffff', 0);
  }
  rr(c, -450, -110, 900, 90, 24); fs(c, '#1a1a1a', 8);
  rr(c, -100, -96, 200, 56, 6); fs(c, '#e9e6dc', 5);
  c.fillStyle = '#111'; c.font = `900 34px ${FONT}`; c.textAlign = 'center'; c.fillText('0 000 0', 0, -56);
  c.restore();
  // свечение фар (экранные координаты)
  const hl = o.lights ?? 1;
  for (const sx of [-1, 1]) {
    const hx = x + sx * 310 * s, hy = y - 230 * s;
    glow(c, hx, hy, 380 * s + 120, 'rgba(255,245,210,0.95)', hl);
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5 * hl;
    const g2 = c.createLinearGradient(hx - 700, 0, hx + 700, 0); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, 'rgba(255,240,220,0.9)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g2; c.fillRect(hx - 700, hy - 4, 1400, 8); c.restore();
  }
}

function busSide(c, x, y, s, t, o = {}) {
  // x,y — левый нижний угол кузова; едет вправо (кабина справа)
  c.save(); c.translate(x, y); c.scale(s, s);
  rr(c, 0, -560, 1500, 500, 50); fs(c, '#6e1418', 10);
  c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(20, -540, 1460, 30);
  // окна
  const lit = o.inner ?? '#d9e6a0';
  for (let i = 0; i < 6; i++) {
    const wx = 60 + i * 210; if (i === 1) continue;
    rr(c, wx, -500, 170, 180, 14);
    const g = c.createLinearGradient(0, -500, 0, -320); g.addColorStop(0, lit); g.addColorStop(1, '#6a7040'); fs(c, g, 7);
    if (o.passWin && o.passWin(c, wx, -500)) {}
  }
  // дверь (складная)
  const dOpen = clamp(o.doors ?? 0);
  rr(c, 270, -520, 170, 450, 8); fs(c, dOpen > 0 ? '#f0f4c0' : '#3a0a0c', 7);
  if (dOpen > 0) glow(c, 355, -300, 300, 'rgba(230,255,170,0.8)', 0.6 * dOpen);
  const lw = 85 * (1 - dOpen * 0.8);
  for (const sx of [0, 1]) { rr(c, sx ? 440 - lw : 270, -520, lw, 450, 6); fs(c, '#5a1012', 6);
    rr(c, (sx ? 440 - lw : 270) + 12, -500, Math.max(lw - 24, 4), 200, 6); fs(c, '#a8b880', 4); }
  // кабина и табло
  rr(c, 1330, -520, 160, 220, 18); fs(c, '#0c1020', 7);
  rr(c, 1120, -555, 200, 50, 8); fs(c, '#0a0505', 5); ledText(c, '0', 1220, -530, 40, '#ff9a2a');
  // фара
  ell(c, 1488, -150, 16, 26); fs(c, '#fff6d8', 5);
  // колёса
  for (const wx of [250, 1220]) {
    ell(c, wx, -60, 92, 92); fs(c, '#111', 8); ell(c, wx, -60, 44, 44); fs(c, '#555', 6);
    const r = (o.wheel ?? 0);
    c.strokeStyle = '#222'; c.lineWidth = 8; for (let k = 0; k < 5; k++) { const a = r + k * 1.2566; c.beginPath(); c.moveTo(wx, -60); c.lineTo(wx + Math.cos(a) * 40, -60 + Math.sin(a) * 40); c.stroke(); }
  }
  c.restore();
  glow(c, x + 1488 * s, y - 150 * s, 300, 'rgba(255,245,210,0.95)', 0.9);
}

// Салон в перспективе. o: passengers (0..1 заполненность), crowd (насколько близко), driver, eyes
function busInterior(c, t, o = {}) {
  const vx = 540, vy = o.vy ?? 760;
  const fl = o.flick ?? flicker(t, 21, 12, 0.5);
  c.fillStyle = '#0c0a12'; c.fillRect(0, 0, W, H);
  // стены/окна по бокам (полосы)
  for (let side of [-1, 1]) {
    c.fillStyle = '#1c1420'; c.beginPath(); c.moveTo(vx + side * 140, vy - 180); c.lineTo(side < 0 ? 0 : W, -100); c.lineTo(side < 0 ? 0 : W, H); c.lineTo(vx + side * 140, vy + 160); c.closePath(); c.fill();
    // окна
    for (let k = 0; k < 5; k++) {
      const z0 = 1 + k * 0.9, z1 = z0 + 0.6;
      const p0 = 1 / z0, p1 = 1 / z1;
      const xa = vx + side * 760 * p0, xb = vx + side * 760 * p1;
      c.fillStyle = `rgba(30,40,80,${0.9})`;
      c.beginPath(); c.moveTo(xa, vy - 700 * p0); c.lineTo(xb, vy - 700 * p1); c.lineTo(xb, vy - 150 * p1); c.lineTo(xa, vy - 150 * p0); c.closePath(); c.fill();
      // пролетающие огни в окнах
      const lx = (t * 0.9 + k * 0.37) % 1;
      c.fillStyle = 'rgba(255,170,80,0.5)'; c.fillRect(lerp(xa, xb, lx) - 6, vy - 450 * lerp(p0, p1, lx), 12, 40 * lerp(p0, p1, lx));
    }
  }
  // пол
  c.fillStyle = '#14101a'; c.beginPath(); c.moveTo(vx - 140, vy + 160); c.lineTo(vx + 140, vy + 160); c.lineTo(W + 300, H); c.lineTo(-300, H); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 3; for (let k = -6; k <= 6; k++) { c.beginPath(); c.moveTo(vx + k * 20, vy + 160); c.lineTo(vx + k * 160, H); c.stroke(); }
  // потолок
  c.fillStyle = '#1a1620'; c.beginPath(); c.moveTo(vx - 140, vy - 180); c.lineTo(vx + 140, vy - 180); c.lineTo(W + 300, -100); c.lineTo(-300, -100); c.closePath(); c.fill();
  // перед салона: кабина водителя, лобовое, зеркало
  if (o.front !== false) {
    rr(c, vx - 140, vy - 180, 280, 340, 6); fs(c, '#0a0c18', 5);
    c.save(); rr(c, vx - 140, vy - 180, 280, 200, 6); c.clip(); c.fillStyle = '#1b2448'; c.fillRect(vx - 140, vy - 180, 280, 200);
    rainFx(c, t, 30, 0.4, 0.05, 20); c.restore();
    if (o.driver !== false) { c.fillStyle = '#030306'; ell(c, vx + 50, vy - 40, 34, 40); c.fill(); rr(c, vx, vy - 6, 100, 90, 24); c.fill();
      c.beginPath(); c.ellipse(vx + 50, vy - 74, 46, 14, 0, 0, Math.PI * 2); c.fill(); }
    rr(c, vx - 60, vy - 230, 120, 40, 8); fs(c, '#222', 4);
  }
  // ряды сидений + пассажиры, от дальних к ближним
  const rows = 6;
  for (let k = rows - 1; k >= 0; k--) {
    const z = 1 + k * 0.9 + (o.camZ ?? 0); if (z < 0.4) continue;
    const p = 1 / z;
    for (const side of [-1, 1]) {
      const sx = vx + side * 420 * p, sy = vy + 160 * p + 160;
      // пассажир
      const seed = k * 2 + (side > 0 ? 1 : 0);
      if ((o.passengers ?? 0) > hash(seed * 3.7)) drawPassenger(c, sx + side * 40 * p, sy - 70 * p, p * 1.25, seed, t, o);
      // спинка
      rr(c, sx - 170 * p, sy - 160 * p, 340 * p, 230 * p, 30 * p); fs(c, '#5a1a22', Math.max(2, 7 * p));
      rr(c, sx - 150 * p, sy - 145 * p, 300 * p, 40 * p, 14 * p); fs(c, '#7a2a30', 0);
    }
    // стоящие в проходе
    if ((o.crowd ?? 0) > 0 && k < rows - 1 && hash(k * 9.1) < o.crowd) drawPassenger(c, vx + (hash(k) - 0.5) * 160 * p, vy + 160 * p + 120, p * 1.35, 40 + k, t, o);
    // поручни
    c.strokeStyle = '#c9a224'; c.lineWidth = Math.max(3, 16 * p);
    for (const side of [-1, 1]) { const px = vx + side * 230 * p; c.beginPath(); c.moveTo(px, vy - 180 * p - 300 * p); c.lineTo(px, vy + 160 * p + 200); c.stroke(); }
    // светильник
    c.fillStyle = `rgba(210,255,220,${0.6 * fl})`; c.fillRect(vx - 160 * p, vy - 560 * p, 320 * p, 16 * p);
  }
  glow(c, vx, vy - 300, 900, 'rgba(160,230,190,0.5)', 0.35 * fl);
  c.fillStyle = `rgba(0,0,0,${(1 - fl) * 0.5})`; c.fillRect(0, 0, W, H);
}

// пассажир-силуэт: бледное лицо, пустые или светящиеся глаза, разные шапки
function drawPassenger(c, x, y, s, seed, t, o = {}) {
  const hat = Math.floor(hash(seed * 5.3) * 4);
  const coat = ['#1a1a24', '#24161a', '#14201e', '#221a12'][Math.floor(hash(seed * 2.1) * 4)];
  const sway = Math.sin(t * 1.3 + seed) * 4;
  c.save(); c.translate(x + sway * s, y); c.scale(s, s);
  // тело
  c.beginPath(); c.moveTo(-95, 0); c.quadraticCurveTo(-100, -150, -60, -190); c.lineTo(60, -190); c.quadraticCurveTo(100, -150, 95, 0); c.closePath(); fs(c, coat, 6);
  // голова
  const tilt = (hash(seed * 8.8) - 0.5) * 0.3;
  c.translate(0, -255); c.rotate(tilt);
  ell(c, 0, 0, 58, 70); fs(c, '#c9c2b8', 6);
  c.fillStyle = 'rgba(30,20,40,0.35)'; ell(c, 18, 10, 44, 62); c.fill();
  if (hat === 0) { c.beginPath(); c.ellipse(0, -40, 64, 42, 0, Math.PI, 0); fs(c, '#2a2a2a', 6); }
  else if (hat === 1) { c.beginPath(); c.moveTo(-66, 10); c.quadraticCurveTo(0, -120, 66, 10); c.quadraticCurveTo(40, -20, 0, -40); c.quadraticCurveTo(-40, -20, -66, 10); fs(c, '#3a1a2a', 6); }
  else if (hat === 2) { rr(c, -50, -95, 100, 50, 6); fs(c, '#18181c', 5); rr(c, -78, -52, 156, 14, 6); fs(c, '#18181c', 5); }
  // глаза
  const eyes = o.eyes || 'dark';
  for (const sx of [-1, 1]) {
    if (eyes === 'glow') { ell(c, sx * 20, 4, 9, 7); fs(c, '#fff3a0', 0); glow(c, sx * 20, 4, 30, 'rgba(255,240,140,0.9)', 0.8); }
    else { ell(c, sx * 20, 4, 11, 14); fs(c, '#0a0608', 0); }
  }
  c.beginPath(); c.moveTo(-14, 38); c.lineTo(14, 38); fs(c, null, 4);
  c.restore();
}

function drawDriver(c, x, y, s, t, mouth = 0) {
  c.save(); c.translate(x, y); c.scale(s, s);
  // плечи, высокий воротник
  c.beginPath(); c.moveTo(-260, 0); c.quadraticCurveTo(-250, -260, -90, -300); c.lineTo(120, -300); c.quadraticCurveTo(260, -250, 280, 0); c.closePath(); fs(c, '#0d0f1a', 8);
  c.beginPath(); c.moveTo(-110, -300); c.lineTo(-60, -420); c.lineTo(70, -420); c.lineTo(130, -300); c.closePath(); fs(c, '#141828', 7);
  // голова в тени (профиль вправо)
  ell(c, 20, -520, 120, 135); fs(c, '#141218', 8);
  // нижняя часть лица, подсвеченная приборной панелью
  c.save(); ell(c, 20, -520, 120, 135); c.clip();
  const g = c.createLinearGradient(0, -460, 0, -380); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(90,220,150,0.55)');
  c.fillStyle = g; c.fillRect(-120, -520, 300, 160);
  c.restore();
  // рот
  const mo = 4 + mouth * 22;
  c.beginPath(); c.ellipse(85, -430, 26, mo / 2, 0, 0, Math.PI * 2); fs(c, '#050505', 4);
  // нос профиль
  c.beginPath(); c.moveTo(120, -540); c.quadraticCurveTo(170, -490, 128, -470); fs(c, '#1d1a20', 6);
  // фуражка с козырьком, глаз в тени
  c.beginPath(); c.moveTo(-110, -590); c.bezierCurveTo(-120, -720, 160, -720, 150, -600); c.closePath(); fs(c, '#0b0d18', 8);
  c.beginPath(); c.ellipse(120, -592, 110, 20, 0.08, 0, Math.PI * 2); fs(c, '#050608', 7);
  rr(c, 40, -665, 50, 34, 6); fs(c, '#a08020', 4);
  c.restore();
}

function drawBabushka(c, x, y, s, t, mouth = 0, eyes = 'normal') {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.beginPath(); c.moveTo(-120, 0); c.quadraticCurveTo(-130, -260, -70, -320); c.lineTo(70, -320); c.quadraticCurveTo(130, -260, 120, 0); c.closePath(); fs(c, '#7a3a5a', 7);
  for (let i = 0; i < 12; i++) { ell(c, -80 + (i % 4) * 55, -260 + Math.floor(i / 4) * 80, 10, 10); fs(c, '#e8c060', 0); }
  ell(c, 0, -400, 85, 92); fs(c, '#e9b89a', 7);
  // платок
  c.beginPath(); c.moveTo(-100, -380); c.bezierCurveTo(-120, -540, 120, -540, 100, -380); c.quadraticCurveTo(80, -460, 0, -470); c.quadraticCurveTo(-80, -460, -100, -380); fs(c, '#3a5a8a', 7);
  c.beginPath(); c.moveTo(-40, -322); c.lineTo(0, -290); c.lineTo(40, -322); fs(c, '#3a5a8a', 5);
  // очки, глаза
  for (const sx of [-1, 1]) { ell(c, sx * 34, -405, 26, 22); fs(c, 'rgba(220,240,255,0.5)', 5);
    if (blinkAt(t, 2) && eyes === 'normal') { c.beginPath(); c.moveTo(sx * 34 - 10, -405); c.lineTo(sx * 34 + 10, -405); fs(c, null, 4); }
    else { ell(c, sx * 34, -404, eyes === 'wide' ? 6 : 8, eyes === 'wide' ? 6 : 8); fs(c, '#111', 0); } }
  c.beginPath(); c.moveTo(-8, -405); c.lineTo(8, -405); fs(c, null, 4);
  ell(c, 0, -378, 14, 12); fs(c, '#d89a80', 4);
  const mo = 3 + mouth * 16; ell(c, 0, -345, 18, mo / 2 + 2); fs(c, '#5a1a1a', 4);
  // морщины
  c.strokeStyle = 'rgba(120,60,40,0.6)'; c.lineWidth = 3; for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * 40, -368); c.quadraticCurveTo(sx * 48, -352, sx * 40, -336); c.stroke(); }
  c.restore();
}

function mirrorView(c, t, inner, o = {}) {
  // зеркало заднего вида крупным планом: корпус + отражение (зеркально)
  c.fillStyle = '#050407'; c.fillRect(0, 0, W, H);
  // размытый салон за зеркалом
  c.save(); c.globalAlpha = 0.35; busInterior(c, t, { passengers: 0, driver: false }); c.restore();
  c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 0, W, H);
  // крепление
  rr(c, 500, -40, 80, 360, 20); fs(c, '#1a1a1a', 8);
  rr(c, 40, 300, 1000, 1100, 120); fs(c, '#17171b', 14);
  c.save(); rr(c, 80, 340, 920, 1020, 100); c.clip();
  c.translate(1080, 0); c.scale(-1, 1);
  inner(c);
  c.restore();
  c.save(); rr(c, 80, 340, 920, 1020, 100); c.clip();
  c.globalAlpha = 0.1; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(320, 520, 360, 120, -0.5, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
  const g = c.createRadialGradient(540, 850, 250, 540, 850, 700); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.75)');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.restore();
  rr(c, 80, 340, 920, 1020, 100); fs(c, null, 10);
}

// =====================================================================
//  ШОТЫ ЭПИЗОДА 2
// =====================================================================
Object.assign(SHOTS, {
  // ХУК: фары в тумане, автобус вырывается на камеру
  hookbus(c, lt, d, T) {
    const tCame = wordTime('пришёл', 'start', T.shotStart) - T.shotStart;
    const far = lt < tCame - 0.9;
    const appr = ease((lt - (tCame - 0.9)) / 0.9);
    nightSky(c, '#090a1c', '#241232');
    blocks(c, lt, 1250, 0, 3, 1, 0.06, '#0e0f22');
    // дорога
    const g = c.createLinearGradient(0, 1150, 0, H); g.addColorStop(0, '#15101e'); g.addColorStop(1, '#05040a');
    c.fillStyle = g; c.fillRect(0, 1150, W, H);
    c.fillStyle = 'rgba(255,220,140,0.6)'; for (let k = 0; k < 8; k++) { const p = (k + (lt * 1.5) % 1) / 8; c.fillRect(540 - 6 - p * 20, 1150 + p * p * 800, 12 + p * 40, 20 + p * 90); }
    const s = far ? 0.3 + lt * 0.03 : lerp(0.3 + (tCame - 0.9) * 0.03, 1.15, appr);
    const by = far ? 1180 : lerp(1180, 1820, appr);
    const [sx, sy] = shake(lt, lt > tCame ? 14 * Math.exp(-(lt - tCame) * 3) : 0, 30);
    c.save(); c.translate(sx, sy);
    // отражения фар на мокром асфальте
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const k of [-1, 1]) { const hx = 540 + k * 310 * s; const rg = c.createLinearGradient(0, by - 230 * s, 0, H);
      rg.addColorStop(0, 'rgba(255,230,180,0.5)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = rg; c.fillRect(hx - 30 * s - 10, by - 120 * s, 60 * s + 20, H); }
    c.restore();
    c.globalAlpha = far ? 0.55 : lerp(0.55, 1, appr);
    busFront(c, 540, by, s, lt, { lights: far ? 0.7 + 0.3 * flicker(lt, 4, 6, 0.5) : 1 });
    c.globalAlpha = 1; c.restore();
    fog(c, far ? 0.6 : lerp(0.6, 0.08, appr), '90,80,130', 1150);
    if (lt > tCame && lt < tCame + 0.25) { c.fillStyle = `rgba(255,250,230,${0.7 * (1 - (lt - tCame) / 0.25)})`; c.fillRect(0, 0, W, H); }
    rainFx(c, lt, 180, 0.3);
    vignette(c, 0.8);
  },

  // ОСТАНОВКА: Гоша под навесом, телефон гаснет
  stop(c, lt, d, T) {
    const tDead = wordTime('сел', 'start', T.shotStart) - T.shotStart;
    const dead = lt > tDead + 0.1;
    const z = lerp(1.05, 1.18, ease(lt / d));
    c.save(); camera(c, 560, 1000, z);
    nightSky(c, '#0a0b1e', '#26143a');
    blocks(c, lt, 1180, 40, 7, 0.9, 0.18, '#101126');
    c.fillStyle = '#0e0b16'; c.fillRect(0, 1380, W, H);
    streetLamp(c, 140, 1400, 820, lt, flicker(lt, 5, 9, 0.5));
    // навес остановки
    rr(c, 380, 760, 640, 50, 10); fs(c, '#2a2a36', 7);
    for (const px of [400, 990]) { rr(c, px - 10, 800, 20, 600, 6); fs(c, '#333', 5); }
    c.save(); c.globalAlpha = 0.18; c.fillStyle = '#9fb4ff'; c.fillRect(980, 810, 30, 580); c.restore();
    rr(c, 640, 640, 300, 110, 10); fs(c, '#1c3a7a', 6);
    c.fillStyle = '#fff'; c.font = `900 40px ${FONT}`; c.textAlign = 'center'; c.fillText('ОСТАНОВКА', 790, 710);
    rr(c, 600, 1180, 360, 40, 8); fs(c, '#3a2a20', 5);
    const look = dead ? 0 : -0.2;
    drawGosha(c, 640, 1500, 1.25, {
      t: lt, headTurn: dead ? lerp(0, 0.5, ease((lt - tDead - 0.6) / 0.6)) : -0.15, look: { x: dead ? 0.8 : 0, y: dead ? 0 : 0.8 }, eyes: dead && lt < tDead + 0.8 ? 'wide' : 'normal',
      mouth: dead ? 'flat' : 'flat', brow: dead ? 'worried' : 'neutral', phone: dead ? 0 : 1,
      armR: { a1: -0.55, a2: 2.25 }, armL: { a1: 0.25, a2: -0.25 }, sweat: false,
    }, { dir: -1, shadow: 0.5, rim: 'rgba(255,170,90,0.45)', tint: 'rgba(30,20,80,0.15)' });
    if (!dead) glow(c, 600, 1060, 220, 'rgba(160,210,255,0.8)', 0.6);
    c.restore();
    splashes(c, lt, 1450, 1900, 26);
    rainFx(c, lt, 200, 0.32);
    vignette(c, 0.75);
  },

  // ПРИБЫТИЕ: автобус «0» тормозит, двери открываются
  arrive(c, lt, d, T) {
    const tZero = wordTime('ноль', 'start', T.shotStart) - T.shotStart;
    const p = easeOut(lt / (d * 0.62));
    const bx = lerp(-1700, -360, p);
    const doors = ease((lt - d * 0.66) / 0.5);
    c.save(); camera(c, 540, 1000, lerp(1.0, 1.08, lt / d));
    nightSky(c, '#0a0b1e', '#26143a');
    blocks(c, lt, 1100, 400, 11, 0.8, 0.15, '#101126');
    c.fillStyle = '#0e0b16'; c.fillRect(0, 1320, W, H);
    busSide(c, bx, 1450, 0.9, lt, { doors, wheel: p * 30 });
    fog(c, lerp(0.7, 0.35, p), '90,80,130', 1200);
    // Гоша справа, спиной к нам (смотрит на автобус)
    drawGosha(c, 900, 1900, 1.35, { t: lt, back: true, armL: { a1: 0.2, a2: -0.2 }, armR: { a1: -0.2, a2: 0.2 } },
      { dir: -1, shadow: 0.7, rim: 'rgba(230,255,170,0.5)', tint: 'rgba(20,10,40,0.3)' });
    c.restore();
    if (lt > tZero) { c.save(); c.globalAlpha = 0.25 * Math.exp(-(lt - tZero) * 3); c.fillStyle = '#ff9a2a'; c.fillRect(0, 0, W, H); c.restore(); }
    rainFx(c, lt, 200, 0.3);
    vignette(c, 0.8);
  },

  // САЛОН: пусто, водитель не оборачивается
  inside(c, lt, d, T) {
    const [sx, sy] = shake(lt, 3, 12);
    c.save(); camera(c, 540 + sx, 900 + sy, lerp(1.0, 1.35, ease(lt / d)));
    busInterior(c, lt, { passengers: 0 });
    c.restore();
    dust(c, lt, 'rgba(200,255,220,', 40, 0.6);
    vignette(c, 0.8);
  },

  // ЗЕРКАЛО: Гоша у окна, взгляд вверх -> в зеркале полный салон
  mirror(c, lt, d, T) {
    const t2 = lineStart('mirror', 1) - T.shotStart - 0.1;
    if (lt < t2) {
      const look = ease((lt - t2 + 1.4) / 0.6);
      const [sx, sy] = shake(lt, 3, 12);
      c.save(); camera(c, 540 + sx, 1000 + sy, 1.05);
      // окно с проплывающим городом
      c.fillStyle = '#0c0a12'; c.fillRect(0, 0, W, H);
      c.save(); rr(c, 60, 260, 960, 700, 30); c.clip(); nightSky(c, '#080a1c', '#2a1236');
      blocks(c, lt, 900, lt * 700, 5, 0.8, 0.3, '#0d0e22'); blocks(c, lt, 960, lt * 1400, 9, 1.2, 0.1, '#07070f');
      rainFx(c, lt, 60, 0.25, 0.9, 40); c.restore();
      rr(c, 60, 260, 960, 700, 30); fs(c, null, 14);
      c.fillStyle = '#1c1420'; c.fillRect(0, 960, W, H);
      drawGosha(c, 470, 1850, 1.45, { t: lt, headTurn: lerp(0.35, 0.25, look), look: { x: lerp(0.9, 0.6, look), y: lerp(0, -1, look) }, eyes: 'normal', brow: 'neutral', mouth: 'flat',
        armL: { a1: 0.4, a2: -1.2 }, armR: { a1: -0.4, a2: 1.2 } }, { dir: 1, shadow: 0.55, rim: 'rgba(160,230,190,0.55)', tint: 'rgba(20,30,40,0.15)' });
      rr(c, -40, 1580, 1160, 420, 40); fs(c, '#5a1a22', 10);
      c.restore();
    } else {
      const p = lt - t2;
      const z = lerp(1.0, 1.12, p / (d - t2));
      c.save(); camera(c, 540, 850, z);
      const tMe = wordTime('меня', 'start', T.shotStart) - T.shotStart;
      mirrorView(c, lt, cc => busInterior(cc, lt, { passengers: 1, crowd: 0.8, driver: false, front: false, eyes: lt > tMe ? 'glow' : 'dark', vy: 700 }));
      c.restore();
    }
    dust(c, lt, 'rgba(200,255,220,', 30, 0.5);
    vignette(c, 0.85);
  },

  // ОБОРОТ: резкий поворот — пустой салон
  turn(c, lt, d, T) {
    const whip = lt < 0.25;
    c.save(); camera(c, 540 + (whip ? (1 - lt / 0.25) * 600 : 0), 900, 1.15);
    busInterior(c, lt + 5, { passengers: 0, driver: false, front: false, flick: flicker(lt, 31, 16, 0.8) });
    c.restore();
    if (whip) { c.save(); c.globalAlpha = 0.6; for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,255,${hash(i) * 0.08})`; c.fillRect(0, hash(i * 3) * H, W, 4 + hash(i * 7) * 30); } c.restore(); }
    vignette(c, 0.85);
  },

  // ЗЕРКАЛО-2: лица ближе
  mirror2(c, lt, d, T) {
    const z = lerp(1.05, 1.3, ease(lt / d));
    const [sx, sy] = shake(lt, 2, 10);
    c.save(); camera(c, 540 + sx, 850 + sy, z);
    mirrorView(c, lt, cc => {
      busInterior(cc, lt, { passengers: 1, crowd: 1, driver: false, front: false, eyes: 'glow', vy: 700, camZ: -0.55 * ease(lt / d) });
      drawPassenger(cc, 330, 1500, 2.6, 77, lt, { eyes: 'glow' });
      drawPassenger(cc, 760, 1560, 2.9, 78, lt, { eyes: 'glow' });
    });
    c.restore();
    vignette(c, 0.9);
  },

  // ВОДИТЕЛЬ: профиль в тени, говорит
  driver(c, lt, d, T) {
    const S = T.shotStart;
    const z = lerp(1.0, 1.12, lt / d);
    c.save(); camera(c, 540, 960, z);
    c.fillStyle = '#05060c'; c.fillRect(0, 0, W, H);
    // лобовое стекло за ним
    c.save(); rr(c, 380, 160, 760, 900, 40); c.clip(); c.fillStyle = '#121a36'; c.fillRect(380, 160, 760, 900);
    for (let i = 0; i < 12; i++) glow(c, 450 + hash(i) * 600, 500 + hash(i * 3) * 500, 60 + hash(i * 5) * 80, i % 3 ? 'rgba(255,170,80,0.8)' : 'rgba(255,60,60,0.8)', 0.4);
    rainFx(c, lt, 80, 0.35, 0.05, 30);
    const wa = Math.sin(lt * 3.2) * 0.8; c.strokeStyle = OUT; c.lineWidth = 14; c.beginPath(); c.moveTo(760, 1060); c.lineTo(760 + Math.sin(wa) * 700, 1060 - Math.cos(wa) * 700); c.stroke();
    c.restore();
    drawDriver(c, 380, 1700, 1.5, lt, speaking(T.global, S, S + d));
    // руль и панель
    c.strokeStyle = '#111'; c.lineWidth = 50; c.beginPath(); c.arc(720, 1800, 300, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    c.fillStyle = '#0a0a0a'; c.fillRect(0, 1700, W, 300);
    for (let i = 0; i < 4; i++) { ell(c, 650 + i * 110, 1760, 30, 30); fs(c, '#0e2a1a', 5); glow(c, 650 + i * 110, 1760, 70, 'rgba(80,255,150,0.7)', 0.6); }
    c.restore();
    vignette(c, 0.85);
  },

  // ДОМ: автобус у подъезда, толпа выходит и идёт в подъезд, Гоша в окне
  home(c, lt, d, T) {
    const S = T.shotStart;
    const tOpen = wordTime('открылись', 'start', S) - S;
    const doors = ease((lt - tOpen) / 0.5);
    c.save(); camera(c, 540, 1000, lerp(1.0, 1.1, lt / d));
    nightSky(c, '#080a1a', '#1c1030');
    // девятиэтажка
    c.fillStyle = '#2a2d44'; c.fillRect(380, 120, 760, 1180);
    for (let r = 0; r < 9; r++) for (let k = 0; k < 6; k++) { const lit = hash(r * 7 + k * 3.3) < 0.18;
      rr(c, 420 + k * 120, 160 + r * 120, 70, 80, 4); fs(c, lit ? '#ffb060' : '#10121e', 4); }
    // подъезд
    rr(c, 820, 1080, 180, 230, 6); fs(c, '#0a0a12', 6); rr(c, 790, 1050, 240, 30, 4); fs(c, '#444', 4);
    glow(c, 910, 1040, 160, 'rgba(255,200,120,0.9)', 0.7 * flicker(lt, 6, 8, 0.4));
    c.fillStyle = '#0e0b16'; c.fillRect(0, 1300, W, H);
    // выходящие пассажиры
    if (doors > 0) for (let i = 0; i < 9; i++) {
      const st = tOpen + 0.4 + i * 0.42, p = clamp((lt - st) / 2.0);
      if (p <= 0 || p >= 1) continue;
      const x = lerp(-560 + 355, 910, p), y = lerp(1720, 1310, p), s = lerp(1.0, 0.45, p);
      c.save(); c.globalAlpha = p > 0.85 ? (1 - p) / 0.15 : 1;
      drawPassenger(c, x, y, s, 100 + i, lt, { eyes: 'glow' }); c.restore();
    }
    busSide(c, -1000, 1760, 1.0, lt, { doors, inner: '#c9d890' });
    // голова Гоши в окне автобуса
    const wx = -1000 + 690, wy = 1760 - 500;
    c.save(); rr(c, wx, wy, 170, 180, 10); c.clip();
    drawGosha(c, wx + 85, wy + 420, 0.5, { t: lt, headTurn: 0.4, look: { x: 1, y: 0 }, eyes: 'wide', noBlink: true, noShadow: true }, { shadow: 0.4 });
    c.restore();
    c.restore();
    rainFx(c, lt, 160, 0.28);
    vignette(c, 0.8);
  },

  // УТРО: подъезд, мокрые следы, соседка рассказывает
  morning(c, lt, d, T) {
    const S = T.shotStart;
    const tCrowd = wordTime('целая', 'start', S) - S;
    const shock = lt > tCrowd;
    c.save(); camera(c, 540, 1000, lerp(1.08, 1.0, easeOut(lt / 1.2)) + (shock ? 0.05 * ease((lt - tCrowd) / 0.4) : 0));
    // стены: низ зелёный, верх побелка
    c.fillStyle = '#b8b8a8'; c.fillRect(0, 0, W, H); c.fillStyle = '#3d6a5a'; c.fillRect(0, 900, W, 700);
    c.fillStyle = '#2a4a40'; c.fillRect(0, 895, W, 12);
    // окно рассвета
    rr(c, 380, 220, 320, 420, 8); fs(c, '#8aa0c8', 10);
    glow(c, 540, 430, 500, 'rgba(170,200,255,0.6)', 0.5);
    c.strokeStyle = OUT; c.lineWidth = 10; c.beginPath(); c.moveTo(540, 220); c.lineTo(540, 640); c.stroke();
    // пол
    c.fillStyle = '#6a5a4a'; c.fillRect(0, 1600, W, H);
    // мокрые следы к двери
    for (let i = 0; i < 26; i++) { const x = 100 + hash(i * 1.3) * 860, y = 1640 + hash(i * 4.4) * 260;
      c.save(); c.translate(x, y); c.rotate((hash(i) - 0.5) * 0.6); ell(c, 0, 0, 26, 11); fs(c, 'rgba(40,30,30,0.55)', 0); c.restore(); }
    // дверь Гоши справа
    rr(c, 760, 760, 300, 860, 8); fs(c, '#5a2a18', 8);
    for (let r = 0; r < 6; r++) for (let k = 0; k < 3; k++) { ell(c, 800 + k * 110, 820 + r * 130, 6, 6); fs(c, '#c9a224', 0); }
    rr(c, 860, 700, 90, 50, 6); fs(c, '#ddd', 4); c.fillStyle = '#111'; c.font = `900 36px ${FONT}`; c.textAlign = 'center'; c.fillText('47', 905, 738);
    // соседка в приоткрытой двери слева
    rr(c, -20, 760, 280, 860, 8); fs(c, '#1a120c', 8);
    drawBabushka(c, 130, 1600, 1.15, lt, speaking(T.global, S, S + d), shock ? 'wide' : 'normal');
    rr(c, 240, 760, 60, 860, 6); fs(c, '#5a3a20', 7);
    // Гоша
    drawGosha(c, 560, 1830, 1.3, { t: lt, headTurn: -0.45, look: { x: -1, y: 0 }, eyes: shock ? 'wide' : 'normal', noBlink: shock, mouth: shock ? 'o' : 'flat', brow: shock ? 'up' : 'neutral',
      armL: { a1: 0.2, a2: -0.2 }, armR: { a1: -0.2, a2: 0.2 } }, { dir: -1, shadow: 0.35, rim: 'rgba(200,220,255,0.4)', tint: 'rgba(40,60,90,0.12)' });
    c.restore();
    dust(c, lt, 'rgba(255,255,230,', 50, 0.6);
    vignette(c, 0.6);
  },

  // ПОВОРОТ: дверь открывается сама — в темноте десятки глаз
  twist(c, lt, d, T) {
    const S = T.shotStart;
    const tIn = wordTime('изнутри', 'start', S) - S;
    const open = ease(lt / (tIn + 0.4));
    c.save(); camera(c, 540, 960, lerp(1.0, 1.35, ease(lt / d)));
    c.fillStyle = '#3d6a5a'; c.fillRect(0, 0, W, H); c.fillStyle = '#b8b8a8'; c.fillRect(0, 0, W, 520);
    // проём
    rr(c, 260, 300, 560, 1400, 6); fs(c, '#020203', 10);
    // глаза в темноте
    for (let i = 0; i < 18; i++) {
      const ex = 300 + hash(i * 2.1) * 480, ey = 420 + hash(i * 3.7) * 1100, a = clamp((open - 0.25 - hash(i) * 0.4) * 4) * (blinkAt(lt, i) ? 0 : 1);
      if (ex > 260 + 560 * open) continue;
      c.globalAlpha = a; for (const sx of [-1, 1]) { ell(c, ex + sx * 16, ey, 7, 5); fs(c, '#fff3a0', 0); } glow(c, ex, ey, 40, 'rgba(255,240,140,0.8)', a * 0.7); c.globalAlpha = 1;
    }
    // дверное полотно открывается внутрь (перспектива)
    const dwid = 560 * (1 - open * 0.85);
    c.beginPath(); c.moveTo(260 + 560 - dwid, 300 + open * 60); c.lineTo(820, 300); c.lineTo(820, 1700); c.lineTo(260 + 560 - dwid, 1700 - open * 60); c.closePath(); fs(c, '#5a2a18', 8);
    c.restore();
    if (lt > d - 0.3) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
    vignette(c, 0.9);
  },

  // CTA
  cta2(c, lt, d, T) {
    const fade = ease(lt / 0.6);
    nightSky(c, '#060714', '#2a0e1e');
    c.globalAlpha = fade;
    for (let i = 0; i < 7; i++) drawPassenger(c, 90 + i * 150, 1500 - (i % 2) * 40, 0.9, 200 + i, lt, { eyes: 'glow' });
    drawGosha(c, 540, 1560, 1.1, { t: lt, headTurn: 0, eyes: 'wide', brow: 'worried', mouth: 'flat', sweat: true },
      { dir: 1, shadow: 0.5, rim: 'rgba(255,150,60,0.6)', tint: 'rgba(40,0,40,0.15)' });
    rr(c, 330, 260, 420, 150, 18); fs(c, '#0a0505', 10); ledText(c, '0', 540, 335, 110, '#ff9a2a', flicker(lt, 3, 8, 0.6));
    c.save(); c.textAlign = 'center'; c.lineJoin = 'round'; c.font = `900 80px ${FONT}`; c.lineWidth = 14; c.strokeStyle = '#000';
    c.strokeText('НУЛЕВОЙ', 540, 540); c.fillStyle = PAL.yellow; c.fillText('НУЛЕВОЙ', 540, 540);
    c.strokeText('МАРШРУТ', 540, 635); c.fillText('МАРШРУТ', 540, 635); c.restore();
    c.globalAlpha = 1;
    rainFx(c, lt, 120, 0.25);
    vignette(c, 0.8);
  },
});
