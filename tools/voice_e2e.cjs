// Browser check for voice lines: builds must exist (cd web && npm run build).
// Serves web/dist, plays through menu -> hero select -> match, records which
// voice MP3s are fetched and which clips actually start playing (by hooking
// AudioBufferSourceNode.start), triggers kill / ultimate / recall / death /
// respawn / turret / gameOver events, and checks a missing file does not throw.
// Usage: node tools/voice_e2e.cjs
const path = require('path');
const { chromium } = require('playwright'); // global install (NODE_PATH), as web/tests/e2e.cjs uses
const http = require('http'); const fs = require('fs');
const root = path.resolve(__dirname, '../web/dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await new Promise((r) => srv.listen(8766, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [], fetched = new Set(), failed = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); // the deliberate missing-file 404 is expected
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { const u = r.url(); if (u.includes('/voice/')) { const f = u.split('/').pop(); if (r.ok()) fetched.add(f); else failed.push(f + ' ' + r.status()); } });
  await page.addInitScript(() => {
    window.__played = [];
    const abUrl = new WeakMap();
    const ab = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = function () { const u = this.url; return ab.call(this).then((b) => { abUrl.set(b, u); return b; }); };
    const dec = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (b, ok, bad) {
      const u = abUrl.get(b) || '';
      const tagIt = (buf) => { if (u.includes('/voice/')) buf.__voice = u.split('/').pop(); return buf; };
      return dec.call(this, b, ok && ((buf) => ok(tagIt(buf))), bad);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer && this.buffer.__voice) { window.__played.push(this.buffer.__voice); (window.__times = window.__times || []).push([this.context.currentTime, this.buffer.duration, this.buffer.__voice]); } return start.apply(this, a); };
  });
  await page.goto('http://localhost:8766/index.html');
  await sleep(800);
  await page.click('.play');
  await sleep(1000);
  await page.click('.lock');
  await page.waitForFunction(() => window.__game && window.__view && window.__view.audio, null, { timeout: 30000 });
  const tag = () => page.evaluate(async () => { // label decoded buffers with their file
    const A = __view.audio;
    for (const [f, p] of A.voiceBuffers) { const b = await p; if (b) b.__voice = f.split('/').pop(); }
  });
  await sleep(2500); await tag(); await sleep(2500);
  const hero = await page.evaluate(() => __game.player.heroId);
  const ctxState = await page.evaluate(() => __view.audio.ctx && __view.audio.ctx.state);
  const steps = async (sec) => { for (let i = 0; i < sec * 10; i++) { await page.evaluate(() => { for (let k = 0; k < 3; k++) __game.update(1 / 30); }); await sleep(100); await tag(); } };
  // ultimate cast (same payload as Game.castAbility emits)
  await page.evaluate(() => __game.emit('cast', { unit: __game.player, index: 2 }));
  await steps(2.5);
  // player kills an enemy hero (first blood) and then a second one (double kill)
  await page.evaluate(() => { const g = __game; const es = g.heroes.filter((h) => h.team !== g.player.team && h.alive); g.kill(es[0], g.player); g.kill(es[1], g.player); });
  await steps(6);
  await page.evaluate(() => __game.emit('recallStart', { unit: __game.player }));
  await steps(2.5);
  await page.evaluate(() => { const g = __game; const e = g.heroes.find((h) => h.team !== g.player.team && h.alive); g.kill(g.player, e); });
  await steps(5);
  await page.evaluate(() => __game.emit('respawn', { unit: __game.player }));
  await steps(2.5);
  await page.evaluate(() => { const g = __game; const t = g.units.find((u) => u.kind === 'tower' && u.team !== g.player.team && u.alive); g.kill(t, g.player); });
  await steps(3);
  // missing file must not throw
  const missingOk = await page.evaluate(() => { try { const A = __view.audio; A.queueVoice({ file: 'audio/voice/does_not_exist.mp3', prio: 9, until: A.ctx.currentTime + 2, preempt: true }); A.playVoice('nobody', 'kill'); A.announce('nothing'); return true; } catch (e) { return String(e); } });
  await steps(1);
  await page.evaluate(() => { const g = __game; g.over = true; g.winner = g.player.team; g.emit('gameOver', { winner: g.winner }); });
  await sleep(2500); await tag(); await sleep(500);
  const played = await page.evaluate(() => window.__played);
  const times = await page.evaluate(() => window.__times || []);
  const overlaps = [];
  for (let i = 1; i < times.length; i++) if (times[i][0] < times[i - 1][0] + times[i - 1][1] - 0.01) overlaps.push(times[i - 1][2] + ' cut by ' + times[i][2]);
  console.log('starts (ctx s):', times.map((t) => t[0].toFixed(2) + ' ' + t[2] + ' (' + t[1].toFixed(2) + 's)').join(', '));
  console.log('preemptions (voice cut by higher priority):', overlaps.length ? overlaps.join('; ') : 'none');
  console.log('hero', hero, 'audio ctx', ctxState);
  console.log('fetched', fetched.size, 'voice files:', [...fetched].sort().join(' '));
  console.log('failed fetches', failed.length, failed.join(' '));
  console.log('played in order:', played.join(' -> '));
  console.log('missing-file call ok:', missingOk);
  console.log('console errors', errors.length); errors.slice(0, 10).forEach((e) => console.log('  ' + e));
  await browser.close(); srv.close();
  process.exit(errors.length || missingOk !== true || !played.length ? 1 : 0);
})();
