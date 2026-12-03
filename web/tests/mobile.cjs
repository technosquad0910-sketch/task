// Emulates the Android shell: serves dist/ at https://appassets.androidplatform.net/
// in a landscape phone viewport with touch, then drives joystick + skills.
const { chromium, devices } = require('playwright');
const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ogg': 'audio/ogg', '.webmanifest': 'application/manifest+json' };
const out = process.argv[2] || '/tmp/claude-0/shots';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'] });
  await ctx.route('https://appassets.androidplatform.net/**', (route) => {
    let p = new URL(route.request().url()).pathname; if (p === '/') p = '/index.html';
    const f = path.join(root, decodeURIComponent(p));
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: types[path.extname(f)] || 'application/octet-stream' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('https://appassets.androidplatform.net/index.html');
  await page.waitForTimeout(800);
  await page.tap('.play');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out + '/m1_select.png' });
  await page.tap('.lock');
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const p0 = await page.evaluate(() => ({ x: __game.player.x, z: __game.player.z }));
  // joystick drag up-right using pointer events
  const vp = page.viewportSize();
  await page.mouse.move(150, vp.height - 120); await page.mouse.down();
  await page.mouse.move(200, vp.height - 170, { steps: 5 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out + '/m2_joystick.png' });
  await page.mouse.up();
  const p1 = await page.evaluate(() => ({ x: __game.player.x, z: __game.player.z }));
  // level skill 1 and tap it
  await page.evaluate(() => { __game.player.levelSkill(0); __game.player.cds[0] = 0; });
  await page.tap('.skill-btn.s0');
  await page.waitForTimeout(300);
  const cd = await page.evaluate(() => __game.player.cds[0]);
  // drag-aim skill: level up via + button
  await page.evaluate(() => { __game.player.skillPoints = 1; });
  console.log('moved', (p1.x - p0.x).toFixed(1), (p1.z - p0.z).toFixed(1), 'skill cd after tap', cd.toFixed(2));
  console.log('errors', errors.length, errors.slice(0, 10).join('\n'));
  await browser.close();
})();
