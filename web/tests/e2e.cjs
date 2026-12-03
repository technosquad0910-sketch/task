// Browser smoke test: menu -> hero select -> match; checks for console errors,
// moves the hero, casts skills, and captures screenshots.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ogg': 'audio/ogg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
const out = process.argv[2] || '/tmp/claude-0/shots';
fs.mkdirSync(out, { recursive: true });
(async () => {
  await new Promise((r) => srv.listen(8765, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://localhost:8765/index.html');
  await page.waitForTimeout(800);
  await page.screenshot({ path: out + '/1_title.png' });
  await page.click('.play');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out + '/2_select.png' });
  await page.click('.lock');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: out + '/3_loading.png' });
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + '/4_spawn.png' });
  // fast-forward simulation to the laning phase
  await page.evaluate(() => { const g = window.__game; g.player.autoPilot = true; g.player.autoSkill = true; for (let i = 0; i < 30 * 75; i++) g.update(1 / 30); });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: out + '/5_lane.png' });
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 30 * 200; i++) g.update(1 / 30); });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: out + '/6_mid.png' });
  await page.keyboard.press('p');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out + '/7_shop.png' });
  await page.keyboard.press('p');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(500);
  await page.screenshot({ path: out + '/8_score.png' });
  await page.keyboard.press('Tab');
  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
  const st = await page.evaluate(() => { const g = window.__game; return { time: g.time, kills: g.kills, lv: g.player.level, hero: g.player.heroId }; });
  console.log('state', JSON.stringify(st), 'fps(swiftshader)', fps);
  console.log('errors', errors.length); errors.slice(0, 20).forEach((e) => console.log('  ' + e));
  await browser.close(); srv.close();
})();
