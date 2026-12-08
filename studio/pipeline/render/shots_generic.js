// =====================================================================
//  УНИВЕРСАЛЬНЫЕ СЦЕНЫ — конструктор для приложения.
//  Реплика описывается словами (место, герой, эмоция, камера, эффект),
//  и любой ролик собирается без программирования.
// =====================================================================
const OPTIONS = {
  scene: {
    lift: 'Лифтовый холл', cabin: 'Кабина лифта', corridor: 'Длинный красный коридор', booth: 'Будка охраны',
    cctv: 'Экран камеры наблюдения', street: 'Ночная улица, дождь', busstop: 'Остановка', busfront: 'Автобус в тумане',
    bus: 'Салон автобуса', mirror: 'Зеркало (толпа)', kitchen: 'Кухня с лампой', stairwell: 'Подъезд',
    darkdoor: 'Тёмная дверь, глаза', black: 'Чёрный фон',
  },
  hero: { stand: 'Гоша стоит', closeup: 'Гоша крупно', sit: 'Гоша сидит', walk: 'Гоша идёт', back: 'Гоша спиной', none: 'Без Гоши' },
  mood: { calm: 'Спокоен', worried: 'Тревога', scared: 'Страх', shocked: 'Шок', happy: 'Облегчение', talk: 'Говорит', creepy: 'Жуткий двойник' },
  camera: { push: 'Наезд', pull: 'Отъезд', pan: 'Панорама', shake: 'Тряска', static: 'Статично' },
  fx: { none: 'Нет', flash: 'Вспышка на ключевых словах', redalert: 'Красная тревога', glitch: 'Помехи', blackout: 'Резкая темнота в конце' },
  extra: { none: 'Никого', crowd: 'Толпа с глазами', double: 'Двойник Гоши', granny: 'Соседка', driver: 'Водитель', guards: 'Гоши за столом' },
};

const MOODS = {
  calm: { eyes: 'normal', mouth: 'flat', brow: 'neutral' },
  worried: { eyes: 'normal', mouth: 'flat', brow: 'worried', sweat: true },
  scared: { eyes: 'wide', mouth: 'grit', brow: 'worried', sweat: true, noBlink: true },
  shocked: { eyes: 'wide', mouth: 'o', brow: 'up', noBlink: true },
  happy: { eyes: 'happy', mouth: 'smile', brow: 'neutral' },
  talk: { eyes: 'normal', mouth: 'flat', brow: 'neutral' },
  creepy: { eyes: 'glow', mouth: 'creep', brow: 'angry', noBlink: true },
};

// свет сцены для персонажа
const SCENE_LIGHT = {
  lift: { dir: 1, shadow: 0.55, rim: 'rgba(255,80,60,0.45)', tint: 'rgba(120,0,0,0.12)' },
  cabin: { dir: 1, shadow: 0.5, rim: 'rgba(255,230,160,0.45)' },
  corridor: { dir: 1, shadow: 0.7, rim: 'rgba(255,40,40,0.7)', tint: 'rgba(40,0,0,0.3)' },
  booth: { dir: 1, shadow: 0.45, rim: 'rgba(110,170,255,0.55)', tint: 'rgba(40,20,80,0.08)' },
  street: { dir: -1, shadow: 0.5, rim: 'rgba(255,170,90,0.45)', tint: 'rgba(30,20,80,0.15)' },
  busstop: { dir: -1, shadow: 0.5, rim: 'rgba(255,170,90,0.45)', tint: 'rgba(30,20,80,0.15)' },
  busfront: { dir: -1, shadow: 0.6, rim: 'rgba(255,240,200,0.6)', tint: 'rgba(30,20,80,0.2)' },
  bus: { dir: 1, shadow: 0.55, rim: 'rgba(160,230,190,0.55)', tint: 'rgba(20,30,40,0.15)' },
  mirror: { dir: 1, shadow: 0.55, rim: 'rgba(160,230,190,0.55)', tint: 'rgba(20,30,40,0.15)' },
  kitchen: { dir: 1, shadow: 0.5, rim: 'rgba(255,170,90,0.5)', tint: 'rgba(60,20,0,0.1)' },
  stairwell: { dir: -1, shadow: 0.35, rim: 'rgba(200,220,255,0.4)', tint: 'rgba(40,60,90,0.12)' },
  darkdoor: { dir: -1, shadow: 0.7, rim: 'rgba(255,240,140,0.4)', tint: 'rgba(20,10,0,0.3)' },
  cctv: { dir: -1, shadow: 0.5, rim: 'rgba(110,190,255,0.7)' },
  black: { dir: -1, shadow: 0.5, rim: 'rgba(255,60,60,0.6)', tint: 'rgba(60,0,0,0.15)' },
};

// фон сцены (полный кадр, без героя); front — передний план поверх героя
function genericBg(c, t, scene, red, sp) {
  switch (scene) {
    case 'lift': drawLiftHall(c, t, { ind: red > 0 ? '-7' : ' 1', red, flick: red > 0 ? flicker(t, 2, 22, 0.8) : flicker(t, 3) }); break;
    case 'cabin': drawCabin(c, t, { ind: '-' + (1 + Math.floor(t * 0.8) % 7), red, flick: red > 0 ? flicker(t, 9, 20, 0.9) : 1, litBtn: 5 }); break;
    case 'corridor': drawLongCorridor(c, t); break;
    case 'booth': drawBooth(c, t, { clock: 3, mugOnDesk: !sp.heroSit }); break;
    case 'cctv': drawCCTV(c, t, { doors: ease((t - 0.8) / 1.5), ind: '-7', clockSec: t, extra: sp.cctvExtra }); break;
    case 'street': case 'busstop': {
      nightSky(c, '#0a0b1e', '#26143a'); blocks(c, t, 1180, 40, 7, 0.9, 0.16, '#101126');
      c.fillStyle = '#0e0b16'; c.fillRect(0, 1380, W, H);
      streetLamp(c, 140, 1400, 820, t, flicker(t, 5, 9, 0.5));
      if (scene === 'busstop') {
        rr(c, 380, 760, 640, 50, 10); fs(c, '#2a2a36', 7);
        for (const px of [400, 990]) { rr(c, px - 10, 800, 20, 600, 6); fs(c, '#333', 5); }
        rr(c, 640, 640, 300, 110, 10); fs(c, '#1c3a7a', 6);
        c.fillStyle = '#fff'; c.font = `900 40px ${FONT}`; c.textAlign = 'center'; c.fillText('ОСТАНОВКА', 790, 710);
      }
      break; }
    case 'busfront': {
      nightSky(c, '#090a1c', '#241232'); blocks(c, t, 1250, 0, 3, 1, 0.06, '#0e0f22');
      const g = c.createLinearGradient(0, 1150, 0, H); g.addColorStop(0, '#15101e'); g.addColorStop(1, '#05040a'); c.fillStyle = g; c.fillRect(0, 1150, W, H);
      busFront(c, 540, 1700, 0.95, t, {}); fog(c, 0.2, '90,80,130', 1150); break; }
    case 'bus': busInterior(c, t, { passengers: sp.extra === 'crowd' ? 1 : 0, crowd: sp.extra === 'crowd' ? 0.6 : 0, eyes: 'glow' }); break;
    case 'mirror': mirrorView(c, t, cc => busInterior(cc, t, { passengers: 1, crowd: 0.8, driver: false, front: false, eyes: 'glow', vy: 700 })); break;
    case 'kitchen': drawKitchenBg(c, t, {}); lampLight(c, t, 0.6); break;
    case 'stairwell': {
      c.fillStyle = '#b8b8a8'; c.fillRect(0, 0, W, H); c.fillStyle = '#3d6a5a'; c.fillRect(0, 900, W, 700);
      rr(c, 380, 220, 320, 420, 8); fs(c, '#8aa0c8', 10); glow(c, 540, 430, 500, 'rgba(170,200,255,0.6)', 0.5);
      c.fillStyle = '#6a5a4a'; c.fillRect(0, 1600, W, H);
      rr(c, 760, 760, 300, 860, 8); fs(c, '#5a2a18', 8);
      rr(c, 860, 700, 90, 50, 6); fs(c, '#ddd', 4); c.fillStyle = '#111'; c.font = `900 36px ${FONT}`; c.textAlign = 'center'; c.fillText('47', 905, 738);
      break; }
    case 'darkdoor': {
      c.fillStyle = '#3d6a5a'; c.fillRect(0, 0, W, H); c.fillStyle = '#b8b8a8'; c.fillRect(0, 0, W, 520);
      rr(c, 260, 300, 560, 1400, 6); fs(c, '#020203', 10);
      for (let i = 0; i < 16; i++) { const ex = 300 + hash(i * 2.1) * 480, ey = 420 + hash(i * 3.7) * 1100, a = clamp((t - hash(i) * 2) * 2) * (blinkAt(t, i) ? 0 : 1);
        c.globalAlpha = a; for (const sx of [-1, 1]) { ell(c, ex + sx * 16, ey, 7, 5); fs(c, '#fff3a0', 0); } c.globalAlpha = 1; }
      break; }
    default: {
      c.fillStyle = '#0a0103'; c.fillRect(0, 0, W, H);
      const g = c.createRadialGradient(540, 900, 50, 540, 900, 1100); g.addColorStop(0, '#4a0a0f'); g.addColorStop(1, '#0a0103');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
  }
}

// где стоит герой в каждой сцене: x, y(ноги), масштаб
const HERO_POS = {
  lift: [540, 1560, 1.28], cabin: [470, 1900, 1.45], corridor: [540, 2150, 1.6], booth: [560, 1830, 1.5],
  street: [600, 1560, 1.25], busstop: [640, 1500, 1.25], busfront: [880, 1900, 1.3], bus: [540, 1950, 1.5],
  mirror: [540, 2200, 1.7], kitchen: [540, 1900, 1.35], stairwell: [560, 1830, 1.3], darkdoor: [540, 2100, 1.6],
  cctv: [540, 1800, 1.4], black: [540, 1560, 1.2],
};

function genericExtra(c, t, extra, T, d) {
  if (extra === 'crowd') for (let i = 0; i < 6; i++) drawPassenger(c, 100 + i * 175, 1480 + (i % 2) * 40, 0.85, 300 + i, t, { eyes: 'glow' });
  if (extra === 'double') drawGosha(c, 860, 1620, 1.05, { t, headTurn: -0.4, look: { x: -1, y: 0 }, eyes: 'glow', mouth: 'creep', brow: 'angry', noBlink: true },
    { dir: 1, shadow: 0.7, rim: 'rgba(140,150,255,0.7)', tint: 'rgba(30,0,60,0.25)' });
  if (extra === 'granny') drawBabushka(c, 200, 1650, 1.15, t, speaking(T.global, T.shotStart, T.shotStart + d));
  if (extra === 'driver') drawDriver(c, 300, 1750, 1.3, t, speaking(T.global, T.shotStart, T.shotStart + d));
  if (extra === 'guards') {
    SEATS.forEach(st => { if (st.v) drawGosha(c, st.x, st.y - 120, st.s * 0.9, Object.assign({ t: t + st.x, headTurn: st.tr, noShadow: true }, GV[st.v]), SCENE_LIGHT.kitchen); });
    drawTable(c, t, {});
  }
}

function GENERIC(c, lt, d, T, sp) {
  sp = sp || {};
  const scene = sp.scene || 'black', hero = sp.hero || 'stand', mood = sp.mood || 'calm', cam = sp.camera || 'push', fx = sp.fx || 'none';
  // ключевые слова этой реплики — точки «удара»
  const hits = [];
  for (const ln of TL.lines) for (const w of ln.words) if (w.hl && w.start >= T.shotStart && w.start < T.shotStart + d) hits.push(w.start - T.shotStart);
  const lastHit = hits.filter(h => h <= lt).pop();
  const since = lastHit != null ? lt - lastHit : 99;
  const punch = since < 0.5 ? 0.05 * Math.exp(-since * 8) : 0;
  const red = fx === 'redalert' ? (lastHit != null ? 1 : 0.35) : 0;
  // камера
  let z = 1.03, cx = 540, cy = 960, amp = 0;
  const p = ease(lt / d);
  if (cam === 'push') z = lerp(1.0, 1.16, p);
  if (cam === 'pull') z = lerp(1.18, 1.0, easeOut(lt / d));
  if (cam === 'pan') { cx = lerp(470, 610, p); z = 1.1; }
  if (cam === 'shake') { z = lerp(1.04, 1.14, p); amp = 7; }
  if (since < 0.4 && (fx === 'flash' || fx === 'redalert')) amp += 12 * (1 - since / 0.4);
  if (hero === 'closeup') { z *= 1.0; }
  const [sx, sy] = shake(lt, amp, 26);
  c.save(); camera(c, cx + sx, cy + sy, z + punch);
  genericBg(c, lt, scene, red, { heroSit: hero === 'sit', extra: sp.extra });
  if (sp.extra && sp.extra !== 'none' && sp.extra !== 'guards') genericExtra(c, lt, sp.extra, T, d);
  // герой
  if (hero !== 'none') {
    const m = Object.assign({}, MOODS[mood] || MOODS.calm);
    const L = Object.assign({}, SCENE_LIGHT[scene] || SCENE_LIGHT.black);
    if (red > 0) { L.rim = 'rgba(255,40,40,0.75)'; L.tint = 'rgba(140,0,0,0.25)'; }
    const talk = mood === 'talk' ? speaking(T.global, T.shotStart, T.shotStart + d) : 0;
    let [hx, hy, hs] = HERO_POS[scene] || HERO_POS.black;
    const o = Object.assign({ t: lt, headTurn: Math.sin(lt * 0.7) * 0.12, look: { x: 0, y: 0 }, talk,
      armL: { a1: 0.25, a2: -0.25 }, armR: { a1: -0.25, a2: 0.25 } }, m, sp.variant ? GV[sp.variant] : {});
    if (hero === 'closeup') { hx = 540; hy = 2350; hs = 2.6; o.noShadow = true; }
    if (hero === 'back') { o.back = true; hy = Math.max(hy, 2150); hs = Math.max(hs, 1.6); }
    if (hero === 'sit') { o.armL = { a1: 0.6, a2: -1.6 }; o.armR = { a1: -0.6, a2: 1.6 }; if (scene !== 'booth' && scene !== 'kitchen') hy += 260; }
    if (hero === 'walk') { o.walk = lt * 7; hx = lerp(240, 840, lt / d); o.headTurn = 0.5; o.look = { x: 1, y: 0 }; }
    if (mood === 'scared' || mood === 'shocked') o.look = { x: Math.sin(lt * 3) > 0 ? 0.6 : -0.6, y: -0.2 };
    drawGosha(c, hx, hy, hs, o, L);
  }
  if (sp.extra === 'guards') genericExtra(c, lt, 'guards', T, d);
  // передний план
  if (scene === 'booth') {
    const g = c.createLinearGradient(0, 1330, 0, H); g.addColorStop(0, '#5a3424'); g.addColorStop(0.08, '#3a2018'); g.addColorStop(1, '#120806');
    if (hero === 'sit') { c.fillStyle = g; c.fillRect(-20, 1330, W + 40, H - 1330); c.strokeStyle = OUT; c.lineWidth = 8; c.beginPath(); c.moveTo(-20, 1330); c.lineTo(W + 20, 1330); c.stroke(); drawMug(c, 860, 1355, 1.2); drawSteam(c, 862, 1300, lt, 0.45, 1.1); }
  }
  if (scene === 'kitchen' && hero === 'sit') drawTable(c, lt, {});
  if (scene === 'bus' && hero === 'sit') { rr(c, -40, 1580, 1160, 420, 40); fs(c, '#5a1a22', 10); }
  c.restore();
  // эффекты
  if (red > 0) { c.fillStyle = `rgba(255,0,0,${0.08 + 0.18 * Math.max(0, 1 - since * 2) + 0.05 * Math.sin(lt * 8) ** 2})`; c.fillRect(0, 0, W, H); }
  if (fx === 'flash' && since < 0.25) { c.fillStyle = `rgba(255,255,255,${0.55 * (1 - since / 0.25)})`; c.fillRect(0, 0, W, H); }
  if (fx === 'glitch' && (since < 0.35 || hash(Math.floor(lt * 12)) < 0.08)) {
    for (let i = 0; i < 6; i++) { const y = hash(Math.floor(lt * 30) + i) * H, h = 20 + hash(i + lt) * 90;
      c.drawImage(c.canvas, 0, y, W, h, (hash(i * 7 + Math.floor(lt * 30)) - 0.5) * 120, y, W, h); }
    c.fillStyle = 'rgba(0,255,200,0.06)'; c.fillRect(0, 0, W, H);
  }
  if (fx === 'blackout' && lt > d - 0.3) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
  if (scene === 'black' && sp.title) {
    c.save(); c.textAlign = 'center'; c.lineJoin = 'round'; c.font = `900 80px ${FONT}`; c.lineWidth = 14; c.strokeStyle = '#000';
    const words = sp.title.toUpperCase().split(' '); const lines = []; let cur = '';
    for (const w of words) { if ((cur + ' ' + w).trim().length > 14) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; } lines.push(cur.trim());
    lines.forEach((l, i) => { c.strokeText(l, 540, 520 + i * 95); c.fillStyle = PAL.yellow; c.fillText(l, 540, 520 + i * 95); });
    c.restore();
  }
  const dustCol = { lift: 'rgba(255,200,170,', corridor: 'rgba(255,90,90,', booth: 'rgba(255,190,120,', kitchen: 'rgba(255,200,140,', bus: 'rgba(200,255,220,' }[scene] || 'rgba(200,200,255,';
  dust(c, lt, dustCol, 50, 0.7);
  if (['street', 'busstop', 'busfront'].includes(scene)) rainFx(c, lt, 180, 0.3);
  vignette(c, 0.8);
}
window.STUDIO_OPTIONS = OPTIONS;
