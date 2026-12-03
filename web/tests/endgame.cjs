const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
const out = process.argv[2];
(async () => {
  await new Promise((r) => srv.listen(8766, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + e.stack));
  await page.goto('http://localhost:8766/index.html');
  await page.click('.play'); await page.waitForTimeout(1000); await page.click('.lock');
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 });
  await page.evaluate(() => { const g = __game; g.player.autoPilot = true; g.player.autoSkill = true; });
  // advance until a teamfight near the player
  for (let k = 0; k < 40; k++) {
    const st = await page.evaluate(() => { const g = __game; for (let i = 0; i < 30 * 15; i++) g.update(1 / 30); const p = g.player; const n = g.heroes.filter((h) => h.alive && h.team !== p.team && Math.hypot(h.x - p.x, h.z - p.z) < 12).length; return { t: g.time, n, alive: p.alive }; });
    if (st.n >= 2 && st.alive && st.t > 360) break;
  }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: out + '/e1_fight.png' });
  await page.evaluate(() => { const g = __game; let i = 0; while (!g.over && i++ < 30 * 60 * 40) g.update(1 / 30); });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: out + '/e2_result.png' });
  console.log(await page.evaluate(() => JSON.stringify({ t: __game.time, w: __game.winner, k: __game.kills })), 'errors', errors.length, errors.slice(0, 5).join('\n'));
  await browser.close(); srv.close();
})();
