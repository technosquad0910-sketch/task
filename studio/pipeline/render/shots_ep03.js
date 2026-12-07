// =====================================================================
//  ЭПИЗОД 3 — «ГОСТИ В СОРОК СЕДЬМОЙ»: кухня, полная Гош
// =====================================================================
const GV = {
  bruise: { bruise: true },
  grey: { stacheCol: '#cfcfcf' },
  old: { stacheCol: '#f4f4f4', wrinkles: 1, skinCol: '#e6b8a0' },
  young: { young: true },
  plain: {},
  tired: { wrinkles: 0.45 },
};
// места за столом: x, y (ноги), масштаб, вариант, поворот головы
const SEATS = [
  { x: 150, y: 1640, s: 1.1, v: 'bruise', tr: 0.35 },
  { x: 410, y: 1620, s: 1.1, v: 'grey', tr: 0.15 },
  { x: 680, y: 1620, s: 1.14, v: 'old', tr: -0.05 },
  { x: 940, y: 1640, s: 1.1, v: null, tr: -0.3 },   // пустое место Гоши
  { x: 40, y: 1900, s: 1.05, v: 'tired', tr: 0.6 },
  { x: 1050, y: 1900, s: 1.05, v: 'plain', tr: -0.6 },
];

function lampSwing(t) { return Math.sin(t * 1.4) * 0.18; }

function drawKitchenBg(c, t, o = {}) {
  // обои
  c.fillStyle = '#4a2a1c'; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,190,120,0.06)';
  for (let y = 0; y < H; y += 120) for (let x = (y / 120 % 2) * 60; x < W; x += 120) { c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.fill(); }
  // окно справа
  rr(c, 700, 280, 330, 480, 8); fs(c, '#0a0d22', 10);
  c.save(); rr(c, 700, 280, 330, 480, 8); c.clip();
  if (o.busOut) { glow(c, 860, 620, 260, 'rgba(255,170,70,0.95)', o.busOut); ledText(c, '0', 860, 560, 70, '#ff9a2a', o.busOut); }
  rainFx(c, t, 40, 0.3, 0.1, 30); c.restore();
  c.strokeStyle = OUT; c.lineWidth = 10; c.beginPath(); c.moveTo(865, 280); c.lineTo(865, 760); c.moveTo(700, 500); c.lineTo(1030, 500); c.stroke();
  // настенные часы
  drawWallClock(c, 190, 420, 0.75, t, o.clock ?? (3 + 58 / 60));
  // полка с кружками
  rr(c, 300, 600, 300, 20, 4); fs(c, '#2a160c', 5);
}

function drawWallClock(c, x, y, s, t, hrs, chime = 0) {
  c.save(); c.translate(x, y); c.scale(s, s);
  rr(c, -110, -150, 220, 480, 20); fs(c, '#3a1e10', 8);
  ell(c, 0, -30, 90, 90); fs(c, '#efe4c8', 7);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillStyle = OUT; c.fillRect(Math.sin(a) * 72 - 4, -30 - Math.cos(a) * 72 - 4, 8, 8); }
  const hA = (hrs % 12) / 12 * Math.PI * 2, mA = (hrs % 1) * Math.PI * 2;
  c.lineCap = 'round'; c.strokeStyle = OUT; c.lineWidth = 11; c.beginPath(); c.moveTo(0, -30); c.lineTo(Math.sin(hA) * 42, -30 - Math.cos(hA) * 42); c.stroke();
  c.lineWidth = 7; c.beginPath(); c.moveTo(0, -30); c.lineTo(Math.sin(mA) * 66, -30 - Math.cos(mA) * 66); c.stroke();
  rr(c, -60, 90, 120, 210, 10); fs(c, '#1a0c06', 6);
  const pa = Math.sin(t * Math.PI * 1.0) * 0.35;
  c.save(); c.translate(0, 95); c.rotate(pa); c.strokeStyle = '#c9a224'; c.lineWidth = 6; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 160); c.stroke();
  ell(c, 0, 170, 26, 26); fs(c, '#c9a224', 5); c.restore();
  c.restore();
  if (chime > 0) glow(c, x, y - 30 * s, 260 * s, 'rgba(255,230,160,0.9)', chime);
}

function drawTable(c, t, o = {}) {
  // столешница со скатертью
  c.beginPath(); c.ellipse(540, 1330, 620, 120, 0, 0, Math.PI * 2); fs(c, '#d8cfb8', 9);
  c.save(); c.beginPath(); c.ellipse(540, 1330, 620, 120, 0, 0, Math.PI * 2); c.clip();
  c.strokeStyle = 'rgba(170,40,40,0.35)'; c.lineWidth = 10;
  for (let k = -12; k < 12; k++) { c.beginPath(); c.moveTo(540 + k * 60, 1200); c.lineTo(540 + k * 60, 1460); c.stroke(); c.beginPath(); c.moveTo(-100, 1240 + k * 30); c.lineTo(1200, 1240 + k * 30); c.stroke(); }
  c.restore();
  c.fillStyle = '#8a7a60'; c.beginPath(); c.moveTo(-80, 1330); c.lineTo(1160, 1330); c.lineTo(1160, 1460); c.quadraticCurveTo(540, 1520, -80, 1460); c.closePath(); c.fill();
  c.fillStyle = '#2a160c'; c.fillRect(-20, 1460, W + 40, H - 1460);
  // кружки
  const mugs = o.mugs ?? [180, 330, 470, 610, 760, 900];
  mugs.forEach((mx, i) => { const lift = o.lift && o.lift[i] ? o.lift[i] : 0; drawMug(c, mx, 1335 - lift, 1.0); drawSteam(c, mx, 1280 - lift, t + i, 0.35, 0.8); });
}

function lampLight(c, t, a = 1) {
  const sw = lampSwing(t);
  const px = 540, py = -20, L = 520;
  const lx = px + Math.sin(sw) * L, ly = py + Math.cos(sw) * L;
  c.strokeStyle = OUT; c.lineWidth = 6; c.beginPath(); c.moveTo(px, py); c.lineTo(lx, ly); c.stroke();
  c.save(); c.translate(lx, ly); c.rotate(-sw);
  c.beginPath(); c.moveTo(-110, 60); c.quadraticCurveTo(0, -40, 110, 60); c.closePath(); fs(c, '#a33a22', 7); ell(c, 0, 62, 34, 14); fs(c, '#fff2c0', 4); c.restore();
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.22 * a;
  const g = c.createLinearGradient(0, ly, 0, ly + 1300); g.addColorStop(0, '#ffc070'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(lx - 90, ly + 60); c.lineTo(lx + 90, ly + 60); c.lineTo(lx + 700 + sw * 600, ly + 1400); c.lineTo(lx - 700 + sw * 600, ly + 1400); c.closePath(); c.fill();
  c.restore();
  glow(c, lx, ly + 80, 700, 'rgba(255,170,80,0.85)', 0.75 * a);
  return { lx, ly };
}

function seatedGoshas(c, t, o = {}) {
  const sw = lampSwing(t);
  SEATS.forEach((st, i) => {
    let v = st.v; if (v == null) { if (!o.newbie) return; v = 'young'; }
    const tr = o.trOverride != null ? lerp(st.tr, o.trOverride(st, i), o.turnP ?? 1) : st.tr;
    const opt = Object.assign({ t: t + i * 0.7, seed: i, headTurn: tr, look: { x: -tr * 1.2, y: 0.2 }, eyes: o.eyes || 'normal', mouth: o.mouth || 'flat',
      brow: 'neutral', armL: { a1: 0.6, a2: -1.5 }, armR: { a1: -0.6, a2: 1.5 }, noShadow: true }, GV[v], o.per ? o.per(i, v) || {} : {});
    drawGosha(c, st.x, st.y, st.s, opt, { dir: sw > 0 ? -1 : 1, shadow: 0.5, rim: 'rgba(255,170,90,0.45)', tint: 'rgba(60,20,0,0.12)' });
  });
}

function kitchenWide(c, t, o = {}) {
  drawKitchenBg(c, t, o);
  lampLight(c, t, 0.6);
  // задний ряд — до стола, передние углы — после
  const back = SEATS.slice(0, 4);
  const saved = SEATS.splice(4, 2);
  seatedGoshas(c, t, o);
  drawTable(c, t, o);
  SEATS.push(...saved);
  const front = SEATS.splice(0, 4);
  seatedGoshas(c, t, Object.assign({}, o, { per: (i, v) => (o.per ? o.per(i + 4, v) : null) }));
  SEATS.unshift(...front);
}

function closeGosha(c, t, variant, o = {}, light = {}) {
  // крупный план (голова-плечи) в тёплом свете лампы
  drawKitchenBg(c, t, {});
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 0, W, H);
  const sw = lampSwing(t);
  drawGosha(c, 540, 2350, 2.6, Object.assign({ t, headTurn: 0, look: { x: 0, y: 0 }, armL: { a1: 0.3, a2: -0.3 }, armR: { a1: -0.3, a2: 0.3 }, noShadow: true }, GV[variant], o),
    Object.assign({ dir: sw > 0 ? -1 : 1, shadow: 0.55, rim: 'rgba(255,170,90,0.6)', tint: 'rgba(60,20,0,0.1)' }, light));
  glow(c, 540 + sw * 900, -100, 900, 'rgba(255,170,80,0.7)', 0.5);
}

Object.assign(SHOTS, {
  // ХУК: дверь квартиры приоткрыта, на кухне свет и тени; затем кружки
  aptdoor(c, lt, d, T) {
    const t2 = lineStart('aptdoor', 1) - T.shotStart - 0.1;
    if (lt < t2) {
      const open = ease(lt / 1.2);
      c.save(); camera(c, 540, 960, lerp(1.0, 1.15, lt / t2));
      c.fillStyle = '#0b0608'; c.fillRect(0, 0, W, H);
      // коридор квартиры в перспективе
      c.fillStyle = '#1e1218'; c.beginPath(); c.moveTo(0, 0); c.lineTo(400, 600); c.lineTo(400, 1300); c.lineTo(0, H); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(W, 0); c.lineTo(680, 600); c.lineTo(680, 1300); c.lineTo(W, H); c.closePath(); c.fill();
      c.fillStyle = '#120a0c'; c.beginPath(); c.moveTo(0, H); c.lineTo(400, 1300); c.lineTo(680, 1300); c.lineTo(W, H); c.closePath(); c.fill();
      // кухонный проём со светом
      rr(c, 400, 600, 280, 700, 4); fs(c, '#ffb060', 6);
      c.save(); rr(c, 400, 600, 280, 700, 4); c.clip();
      const g = c.createLinearGradient(0, 600, 0, 1300); g.addColorStop(0, '#ffcf8a'); g.addColorStop(1, '#a55a2a'); c.fillStyle = g; c.fillRect(400, 600, 280, 700);
      // тени сидящих (качаются)
      for (let i = 0; i < 4; i++) { const hx = 440 + i * 70 + Math.sin(lt * 1.5 + i) * 8; c.fillStyle = 'rgba(40,15,5,0.85)';
        ell(c, hx, 960, 28, 32); c.fill(); rr(c, hx - 34, 990, 68, 120, 20); c.fill(); }
      c.fillStyle = 'rgba(60,25,10,0.9)'; c.fillRect(400, 1080, 280, 30);
      c.restore();
      glow(c, 540, 950, 600, 'rgba(255,170,80,0.8)', 0.55);
      c.restore();
      // входная дверь открывается (уходит влево)
      const dw = 900 * (1 - open);
      if (dw > 2) { c.fillStyle = '#3a1a10'; c.fillRect(0, 0, dw, H); c.strokeStyle = OUT; c.lineWidth = 12; c.strokeRect(-10, -10, dw + 10, H + 20); }
    } else {
      const p = lt - t2;
      c.save(); camera(c, 540, 1250, lerp(1.6, 1.75, p / (d - t2)));
      drawKitchenBg(c, lt, {});
      lampLight(c, lt, 0.8);
      drawTable(c, lt, { lift: [0, Math.max(0, Math.sin(p * 2.2)) * 120, 0, Math.max(0, Math.sin(p * 2.2 + 1.5)) * 120, 0, 0] });
      c.restore();
    }
    dust(c, lt, 'rgba(255,200,140,', 40, 0.6);
    vignette(c, 0.8);
  },

  // ПРИХОЖАЯ: ряды мокрых ботинок; Гоша крадётся с фонариком
  shoes(c, lt, d, T) {
    const t2 = lineStart('shoes', 1) - T.shotStart - 0.1;
    if (lt < t2) {
      c.save(); camera(c, 540 + lt * 30, 1100, 1.1);
      c.fillStyle = '#1a1014'; c.fillRect(-200, 0, W + 600, H);
      c.fillStyle = '#3a2a22'; c.fillRect(-200, 900, W + 600, H);
      for (let r = 0; r < 5; r++) for (let k = 0; k < 9; k++) {
        const x = -150 + k * 160 + (r % 2) * 70, y = 1000 + r * 190, s = 0.8 + r * 0.12;
        ell(c, x + 30, y + 40 * s, 90 * s, 18 * s); fs(c, 'rgba(120,150,200,0.25)', 0);
        c.save(); c.translate(x, y); c.scale(s, s);
        for (const o of [0, 55]) { c.beginPath(); c.moveTo(o - 30, 30); c.lineTo(o - 30, -40); c.quadraticCurveTo(o - 30, -60, o, -60); c.lineTo(o + 10, -10); c.quadraticCurveTo(o + 50, -5, o + 50, 30); c.closePath(); fs(c, ['#141414', '#24140c', '#1a1a22'][(k + r) % 3], 6);
          c.fillStyle = 'rgba(200,220,255,0.35)'; c.fillRect(o - 20, -45, 6, 30); }
        c.restore();
      }
      c.restore();
      glow(c, 540, 300, 700, 'rgba(255,170,80,0.5)', 0.4);
    } else {
      const p = (lt - t2) / (d - t2);
      const px = lerp(250, 900, p), camX = px - 540;
      c.fillStyle = '#100a0c'; c.fillRect(0, 0, W, H);
      c.save(); c.translate(-camX * 0.5, 0);
      for (let i = -1; i < 6; i++) { rr(c, i * 380, 300, 260, 1000, 6); fs(c, '#24141a', 6); }
      c.restore();
      c.save(); c.translate(-camX, 0);
      c.fillStyle = '#2a1c18'; c.fillRect(-400, 1350, 3000, H);
      // дверной проём кухни справа (свет)
      rr(c, 1250, 500, 300, 860, 4); fs(c, '#ffb060', 6); glow(c, 1300, 900, 500, 'rgba(255,170,80,0.8)', 0.6);
      drawGosha(c, px, 1660, 1.25, { t: lt, walk: lt * 4, lean: 0.12, headTurn: 0.5, look: { x: 1, y: 0 }, eyes: 'wide', brow: 'worried', mouth: 'grit', flashlight: true, sweat: true,
        armR: { a1: 1.35, a2: -0.2 } }, { dir: 1, shadow: 0.6, rim: 'rgba(255,170,90,0.6)', tint: 'rgba(40,10,10,0.15)' });
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.2;
      const lg = c.createLinearGradient(px + 300, 0, px + 1100, 0); lg.addColorStop(0, '#fff0c0'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = lg; c.beginPath(); c.moveTo(px + 300, 1290); c.lineTo(px + 1100, 960); c.lineTo(px + 1100, 1640); c.closePath(); c.fill(); c.restore();
      c.restore();
    }
    dust(c, lt, 'rgba(255,200,140,', 40, 0.6);
    vignette(c, 0.85);
  },

  // КУХНЯ: за столом — охранники; «все они — я»: головы разом поворачиваются
  kitchen(c, lt, d, T) {
    const tMe = wordTime('все', 'start', T.shotStart + 2) - T.shotStart;
    const snap = ease((lt - tMe + 0.1) / 0.25);
    const z = lt < tMe ? lerp(1.0, 1.1, lt / tMe) : lerp(1.1, 1.25, easeOut((lt - tMe) / 0.4));
    c.save(); camera(c, 540, 1100, z);
    kitchenWide(c, lt, { turnP: snap, trOverride: () => 0, eyes: snap > 0.5 ? 'wide' : 'normal', per: () => snap > 0.5 ? { look: { x: 0, y: 0.3 }, noBlink: true } : null });
    c.restore();
    // спина Гоши на переднем плане
    c.save(); camera(c, 540, 960, 1.0);
    drawGosha(c, 540, 2300, 1.9, { t: lt, back: true, armL: { a1: 0.2, a2: -0.2 }, armR: { a1: -0.2, a2: 0.2 } }, { dir: 1, shadow: 0.75, rim: 'rgba(255,170,90,0.6)', tint: 'rgba(20,5,0,0.4)' });
    c.restore();
    dust(c, lt, 'rgba(255,200,140,', 40, 0.6);
    vignette(c, 0.8);
  },

  // ЛИЦА: разбитая губа, седой, совсем старый
  faces(c, lt, d, T) {
    const S = T.shotStart;
    const t1 = wordTime('этот', 'start', S) - S;
    const t2 = wordTime('этот', 'start', S + t1 + 0.3) - S;
    const t3 = wordTime('совсем', 'start', S) - S - 0.5;
    const v = lt < t2 - 0.15 ? 'bruise' : lt < t3 ? 'grey' : 'old';
    const local = v === 'bruise' ? lt : v === 'grey' ? lt - t2 : lt - t3;
    c.save(); camera(c, 540, 960, 1.0 + local * 0.04);
    closeGosha(c, lt, v, { headTurn: v === 'old' ? 0 : (v === 'grey' ? -0.25 : 0.25), look: { x: 0, y: 0 }, eyes: v === 'old' ? 'normal' : 'normal', brow: v === 'old' ? 'neutral' : 'worried' });
    c.restore();
    if (local < 0.12) { c.fillStyle = `rgba(0,0,0,${1 - local / 0.12})`; c.fillRect(0, 0, W, H); }
    dust(c, lt, 'rgba(255,200,140,', 30, 0.5);
    vignette(c, 0.8);
  },

  // СТАРЫЙ ГОША говорит
  elder(c, lt, d, T) {
    const S = T.shotStart;
    const tSay = wordTime('ты', 'start', S) - 0.05;
    const up = ease((lt - 0.4) / 0.8);
    c.save(); camera(c, 540, 960 + Math.sin(lt * 0.5) * 10, lerp(1.0, 1.12, lt / d));
    closeGosha(c, lt, 'old', { look: { x: 0, y: lerp(0.9, 0, up) }, headTilt: lerp(0.08, 0, up), eyes: 'normal', brow: 'neutral', talk: speaking(T.global, tSay, S + d) });
    c.restore();
    dust(c, lt, 'rgba(255,200,140,', 30, 0.5);
    vignette(c, 0.8);
  },

  // ЧАСЫ бьют четыре; за окном — автобус «0»
  clock(c, lt, d, T) {
    const S = T.shotStart;
    const t4 = wordTime('четыре', 'start', S) - S;
    const tBus = wordTime('автобус', 'start', S) - S - 0.3;
    if (lt < tBus) {
      const hrs = lt < t4 ? 3 + (59 + lt / t4) / 60 : 4;
      const chime = lt > t4 ? Math.max(0, 1 - (lt - t4) / 0.6) : 0;
      c.save(); camera(c, 190, 480, lerp(2.0, 2.2, lt / tBus) + chime * 0.06);
      drawKitchenBg(c, lt, { clock: hrs });
      drawWallClock(c, 190, 420, 0.75, lt, hrs, chime);
      c.restore();
    } else {
      const p = ease((lt - tBus) / 0.6);
      c.save(); camera(c, 865, 520, lerp(2.0, 1.8, p));
      drawKitchenBg(c, lt, { busOut: p * (0.8 + 0.2 * Math.sin(lt * 9)) });
      c.restore();
      c.fillStyle = `rgba(255,140,40,${0.12 * p})`; c.fillRect(0, 0, W, H);
    }
    vignette(c, 0.85);
  },

  // ВСЕ ПОСМОТРЕЛИ: обратный план — Гоша в дверях, головы на переднем плане
  turnall(c, lt, d, T) {
    const S = T.shotStart;
    const tQ = wordTime('сегодня', 'start', S) - S;
    c.save(); camera(c, 540, 1000, lerp(1.0, 1.15, ease(lt / d)));
    c.fillStyle = '#2a160e'; c.fillRect(0, 0, W, H);
    // дверной проём, тёмная прихожая
    rr(c, 300, 300, 480, 1400, 6); fs(c, '#0c0608', 10);
    drawGosha(c, 540, 1680, 1.35, { t: lt, headTurn: 0, look: { x: 0, y: 0.2 }, eyes: 'wide', brow: 'worried', noBlink: true, sweat: true, talk: speaking(T.global, S + tQ, S + d),
      armL: { a1: 0.3, a2: -0.3 }, armR: { a1: -0.3, a2: 0.3 } }, { dir: -1, shadow: 0.4, rim: 'rgba(255,140,60,0.5)', tint: 'rgba(40,10,0,0.1)' });
    glow(c, 540, 900, 700, 'rgba(255,170,80,0.7)', 0.45);
    // затылки сидящих
    const tP = ease(lt / 0.35);
    [140, 400, 680, 940].forEach((x, i) => drawGosha(c, x, 2550 + (i % 2) * 60, 2.0, { t: lt, back: true, headSquash: lerp(0.8, 1, tP), noShadow: true },
      { dir: 1, shadow: 0.8, rim: 'rgba(255,170,90,0.6)', tint: 'rgba(20,5,0,0.45)' }));
    c.restore();
    dust(c, lt, 'rgba(255,200,140,', 30, 0.5);
    vignette(c, 0.8);
  },

  // УЕЗЖАТЬ: старик улыбается, «нет» — качает головой; свет фар скользит
  leave(c, lt, d, T) {
    const S = T.shotStart;
    const tNo = wordTime('нет', 'start', S) - S;
    const tSay = wordTime('сегодня', 'start', S) - 0.05;
    const shakeHead = lt > tNo && lt < tNo + 0.7 ? Math.sin((lt - tNo) * 18) * 0.3 : 0;
    const smile = lt > 0.6;
    c.save(); camera(c, 540, 960, lerp(1.05, 1.2, lt / d));
    closeGosha(c, lt, 'old', { headTurn: shakeHead, eyes: smile && speaking(T.global, tSay, S + d) === 0 ? 'happy' : 'normal', mouth: smile ? 'smile' : 'flat', talk: speaking(T.global, tSay, S + d) });
    c.restore();
    // фары автобуса скользят по стене
    const sweep = ((lt * 0.5) % 1);
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35;
    const g = c.createLinearGradient(lerp(-400, 1400, sweep) - 200, 0, lerp(-400, 1400, sweep) + 200, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(255,170,70,0.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
    vignette(c, 0.8);
  },

  // НОВЕНЬКИЙ: Гоша тает в дверях, на его место садится молодой
  newbie(c, lt, d, T) {
    const S = T.shotStart;
    const tNew = wordTime('новенький', 'start', S) - S;
    const fadeG = ease((lt - 0.3) / (d - 0.8));
    c.save(); camera(c, 600, 1150, lerp(1.0, 1.08, lt / d));
    kitchenWide(c, lt, { newbie: true, per: (i, v) => (v === 'young' ? { mouth: lt > tNew ? 'smile' : 'flat', eyes: lt > tNew ? 'happy' : 'normal', headTurn: -0.2 } : null) });
    // Гоша-призрак у окна, в оранжевом свете фар
    drawGosha(c, 980, 1900, 1.2, { t: lt, alpha: lerp(1, 0.12, fadeG), headTurn: -0.5, look: { x: -1, y: 0 }, eyes: 'wide', brow: 'worried', noShadow: true },
      { dir: 1, shadow: 0.3, rim: 'rgba(255,150,50,0.9)', tint: 'rgba(255,120,0,0.18)' });
    glow(c, 1000, 900, 700, 'rgba(255,150,60,0.9)', 0.5 * fadeG);
    c.restore();
    if (lt > d - 0.3) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
    dust(c, lt, 'rgba(255,200,140,', 40, 0.6);
    vignette(c, 0.8);
  },

  cta3(c, lt, d, T) {
    const fade = ease(lt / 0.6);
    c.fillStyle = '#120806'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(540, 900, 50, 540, 900, 1100); g.addColorStop(0, '#5a2a10'); g.addColorStop(1, '#0a0403');
    c.globalAlpha = fade; c.fillStyle = g; c.fillRect(0, 0, W, H);
    const vs = ['bruise', 'grey', 'old', 'young', 'tired'];
    vs.forEach((v, i) => drawGosha(c, 140 + i * 200, 1500 + (i % 2) * 30, 0.82, Object.assign({ t: lt + i, seed: i, headTurn: (i - 2) * -0.2, eyes: v === 'old' ? 'happy' : 'normal', mouth: v === 'old' ? 'smile' : 'flat' }, GV[v]),
      { dir: 1, shadow: 0.5, rim: 'rgba(255,170,90,0.5)', tint: 'rgba(60,20,0,0.15)' }));
    rr(c, 400, 230, 280, 130, 14); fs(c, '#ddd', 8); c.fillStyle = '#111'; c.font = `900 96px ${FONT}`; c.textAlign = 'center'; c.fillText('47', 540, 330);
    c.save(); c.textAlign = 'center'; c.lineJoin = 'round'; c.font = `900 78px ${FONT}`; c.lineWidth = 14; c.strokeStyle = '#000';
    c.strokeText('ГОСТИ В', 540, 520); c.fillStyle = PAL.yellow; c.fillText('ГОСТИ В', 540, 520);
    c.strokeText('СОРОК СЕДЬМОЙ', 540, 615); c.fillText('СОРОК СЕДЬМОЙ', 540, 615); c.restore();
    c.globalAlpha = 1;
    dust(c, lt, 'rgba(255,200,140,', 50, 0.6);
    vignette(c, 0.8);
  },
});
