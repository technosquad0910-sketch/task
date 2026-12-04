// Two real browsers play an online match through the real server:
// sign-in (guest + registered), casual queue, draft, lockstep play, movement
// visible on the other client, quick chat, surrender, results. Fails on any
// console error or on a desync reported by the server.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const out = process.argv[2] || '/tmp/online_shots';
fs.mkdirSync(out, { recursive: true });
const PORT = 8791, URL = `http://127.0.0.1:${PORT}/`;
const db = path.join(os.tmpdir(), `loe_online_${Date.now()}.json`);
const srv = spawn(process.execPath, [path.resolve(__dirname, '../../server/index.js')], {
  env: { ...process.env, PORT, LOE_DB: db, LOE_FILL_CASUAL: '3', LOE_DRAFT_SECS: '20', LOE_SURRENDER_AFTER: '0', LOE_DEBUG: process.env.LOE_DEBUG || '' }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = '';
srv.stdout.on('data', (d) => { srvLog += d; }); srv.stderr.on('data', (d) => { srvLog += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let ok = false;
  const errors = [];
  try {
    for (let i = 0; i < 50 && !srvLog.includes('server on'); i++) await sleep(100);
    const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const mk = async (tag) => {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 620 } });
      const p = await ctx.newPage();
      p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} ${m.text()}`); });
      p.on('pageerror', (e) => errors.push(`${tag} pageerror ${e.message}`));
      await p.goto(URL);
      return p;
    };
    const A = await mk('A'), B = await mk('B');
    // A: guest. B: registers an account.
    await A.click('.online'); await A.waitForSelector('.guest');
    if ((await A.inputValue('#srv')) !== URL.replace(/\/$/, '')) throw new Error('server URL not prefilled: ' + await A.inputValue('#srv'));
    await A.click('.guest');
    await B.click('.online'); await B.waitForSelector('.reg');
    await B.fill('#un', 'Rowan_7'); await B.fill('#pw', 'hunter22');
    await B.click('.reg');
    await A.waitForSelector('.lobby'); await B.waitForSelector('.lobby');
    await B.screenshot({ path: out + '/1_lobby.png' });
    if (!(await A.$('.ranked[disabled]'))) throw new Error('guest should not be able to queue ranked');
    await A.click('.casual'); await B.click('.casual');
    await A.waitForSelector('.draft-screen', { timeout: 20000 }); await B.waitForSelector('.draft-screen', { timeout: 20000 });
    await A.click('.hero-card[data-id="seren"]'); await A.waitForTimeout(400);
    await B.waitForTimeout(400);
    const bTaken = await B.$eval('.hero-card[data-id="seren"]', (e) => e.classList.contains('taken') && e.disabled);
    if (!bTaken) throw new Error('hero taken by A not shown as taken for B');
    await B.click('.hero-card[data-id="thorne"]'); await B.waitForTimeout(300);
    await B.screenshot({ path: out + '/2_draft.png' });
    await A.click('.lock'); await B.click('.lock');
    await A.waitForFunction(() => window.__game && window.__game.tick > 30, null, { timeout: 60000 });
    await B.waitForFunction(() => window.__game && window.__game.tick > 30, null, { timeout: 60000 });
    const who = await A.evaluate(() => ({ hero: window.__game.player.heroId, team: window.__game.player.team, humans: window.__game.humans.map((h) => h.heroId) }));
    console.log('A plays', JSON.stringify(who));
    if (who.hero !== 'seren') throw new Error('A should play seren');
    await A.waitForTimeout(1500);
    // A walks with the keyboard; B must see A's hero move the same way.
    const idx = who.humans.indexOf('seren');
    const posB0 = await B.evaluate((i) => { const h = window.__game.humans[i]; return { x: h.x, z: h.z }; }, idx);
    await A.bringToFront();
    await A.evaluate(() => { window.__sent = []; const ws = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (String(d).includes('"cmd"')) window.__sent.push(String(d)); return ws.call(this, d); }; });
    await A.keyboard.down('d'); await A.waitForTimeout(700);
    console.log('A debug', await A.evaluate(() => ({ md: window.__game.player.moveDir, sent: window.__sent.slice(0, 3), active: document.activeElement?.tagName, auto: window.__game.player.autoPilot })));
    await A.waitForTimeout(800); await A.keyboard.up('d');
    await A.waitForTimeout(800);
    const posA = await A.evaluate(() => ({ x: window.__game.player.x, z: window.__game.player.z, t: window.__game.tick }));
    const posB = await B.evaluate((i) => { const h = window.__game.humans[i]; return { x: h.x, z: h.z, t: window.__game.tick }; }, idx);
    console.log('A hero on A', posA, 'on B', posB, 'B start', posB0);
    if (Math.abs(posB.x - posB0.x) < 3) throw new Error('B did not see A move');
    if (Math.abs(posA.t - posB.t) < 15 && Math.hypot(posA.x - posB.x, posA.z - posB.z) > 2) throw new Error('positions disagree');
    // skill + quick chat
    await A.keyboard.press('Control+q');
    await A.click('.qchat-btn'); await A.click('.qchat-menu button:first-child');
    await A.waitForTimeout(1000);
    await A.screenshot({ path: out + '/3_A_ingame.png' });
    await B.screenshot({ path: out + '/4_B_ingame.png' });
    const chatSeen = await B.evaluate(() => [...document.querySelectorAll('.feed-row.chat')].map((e) => e.textContent));
    console.log('B chat feed', chatSeen);
    const sameTeam = (await B.evaluate(() => window.__game.player.team)) === who.team;
    if (sameTeam && !chatSeen.length) throw new Error('teammate did not receive chat');
    // let the match run a little, then surrender from A's pause menu
    await A.waitForTimeout(4000);
    const ticks = await Promise.all([A, B].map((p) => p.evaluate(() => window.__game.tick)));
    console.log('ticks', ticks);
    await A.keyboard.press('Escape'); await A.waitForTimeout(300);
    await A.click('#surrender');
    if (sameTeam) { await B.keyboard.press('Escape'); await B.waitForTimeout(200); await B.click('#surrender'); }
    await A.waitForSelector('.result-screen', { timeout: 30000 }); await B.waitForSelector('.result-screen', { timeout: 30000 });
    const resA = await A.$eval('.res-title', (e) => e.textContent), resB = await B.$eval('.res-title', (e) => e.textContent);
    console.log('results', resA, resB);
    if (resA !== 'DEFEAT') throw new Error('surrendering team should lose');
    if (!sameTeam && resB !== 'VICTORY') throw new Error('other team should win');
    await B.screenshot({ path: out + '/5_results.png' });
    await B.click('.lobbyb'); await B.waitForSelector('.lobby');
    const casual = await B.$eval('.lobby .stats', (e) => e.textContent);
    console.log('B lobby stats after match:', casual.replace(/\s+/g, ' '));
    if (!/Casual\s*[01]W/.test(casual)) throw new Error('casual record not updated');
    if (/desync/i.test(srvLog)) throw new Error('server reported a desync:\n' + srvLog);
    await browser.close();
    ok = errors.length === 0;
  } catch (e) { console.log('FAIL', e.message); }
  console.log('console errors:', errors.length ? errors : 'none');
  console.log('--- server log ---\n' + srvLog.trim().split('\n').slice(-12).join('\n'));
  srv.kill();
  try { fs.unlinkSync(db); } catch { /* ignore */ }
  console.log(ok ? 'ONLINE E2E PASS' : 'ONLINE E2E FAIL');
  process.exit(ok ? 0 : 1);
})();
