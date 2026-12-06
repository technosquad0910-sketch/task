// Renders the scene frame by frame in headless Chromium (software WebGL), then muxes with song.wav via ffmpeg.
// Usage: node render.cjs WORKDIR [THREE_DIR]   -> WORKDIR/frames/*.jpg and WORKDIR/video.mp4
// Preview: PREVIEW_STEP=90 node render.cjs WORKDIR ...  -> every 90th frame + WORKDIR/preview.jpg contact sheet, no video
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const { execFileSync } = require('child_process');
const work = path.resolve(process.argv[2]);
const threeDir = path.resolve(process.argv[3] || path.join(require('os').homedir(), '.cache/lulu-kids-shorts/node_modules/three'));
const sceneDir = path.join(__dirname, '..', 'scene');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = u.startsWith('/work/') ? path.join(work, u.slice(6)) : u.startsWith('/three/') ? path.join(threeDir, u.slice(7)) : path.join(sceneDir, u.replace(/^\/scene\//, '/'));
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});
(async () => {
  const out = path.join(work, 'frames'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  await new Promise((r) => srv.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/scene/index.html`);
  await p.waitForFunction(() => window.sceneReady, null, { timeout: 60000 }).catch(() => {});
  if (errs.length) { console.error('scene errors:', errs); process.exit(1); }
  await p.evaluate(() => document.fonts.ready);
  const T = JSON.parse(fs.readFileSync(path.join(work, 'timing.json')));
  const n = Math.ceil(T.duration * 30), t0 = Date.now(), step = Number(process.env.PREVIEW_STEP || 1);
  for (let f = 0; f < n; f += step) {
    await p.evaluate((t) => window.renderAt(t), f / 30);
    await p.screenshot({ path: path.join(out, `f${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    if (f % 150 === 0) console.log(`  frame ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  await b.close(); srv.close();
  if (errs.length) { console.error('scene errors:', errs); process.exit(1); }
  if (step > 1) {
    const cols = Math.min(8, Math.ceil(n / step));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-pattern_type', 'glob', '-i', path.join(out, 'f*.jpg'), '-vf', `scale=270:480,tile=${cols}x${Math.ceil(Math.ceil(n / step) / cols)}`, '-frames:v', '1', path.join(work, 'preview.jpg')]);
    console.log('preview.jpg ready'); return;
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(out, 'f%05d.jpg'), '-i', path.join(work, 'song.wav'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '19',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', path.join(work, 'video.mp4')], { stdio: 'inherit' });
  console.log(`video.mp4 ready: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
})();
