// node render.cjs WORKDIR  -> WORKDIR/video.mp4  (кадры 1080x1920@30 + mix.wav)
// PREVIEW_STEP=45 -> только контактный лист preview.jpg
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const { execFileSync } = require('child_process');
const work = path.resolve(process.argv[2]);
const types = { '.html': 'text/html', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const p = u.startsWith('/work/') ? path.join(work, u.slice(6)) : path.join(__dirname, 'scene.html');
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/html' }); r.end(d); });
});
(async () => {
  const out = path.join(work, 'frames'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  await new Promise((r) => srv.listen(0, r));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  await p.waitForFunction(() => window.sceneReady, null, { timeout: 30000 });
  if (errs.length) { console.error(errs); process.exit(1); }
  const T = JSON.parse(fs.readFileSync(path.join(work, 'timeline.json')));
  const n = Math.ceil(T.duration * 30), step = Number(process.env.PREVIEW_STEP || 1), t0 = Date.now();
  for (let f = 0; f < n; f += step) {
    await p.evaluate((t) => window.renderAt(t), f / 30);
    await p.screenshot({ path: path.join(out, `f${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
    if (f % 150 === 0) console.log(`frame ${f}/${n} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  await b.close(); srv.close();
  if (errs.length) { console.error(errs); process.exit(1); }
  if (step > 1) {
    const cols = 8, rows = Math.ceil(Math.ceil(n / step) / cols);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-pattern_type', 'glob', '-i', path.join(out, 'f*.jpg'), '-vf', `scale=270:480,tile=${cols}x${rows}`, '-frames:v', '1', path.join(work, 'preview.jpg')]);
    return;
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(out, 'f%05d.jpg'), '-i', path.join(work, 'mix.wav'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', path.join(work, 'video.mp4')], { stdio: 'inherit' });
  console.log('video.mp4 ready');
})();
