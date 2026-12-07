// Рендер кадров движка через Chromium (Playwright) -> FFmpeg.
// node render.mjs <timeline.json> <out.mp4|stills_dir> [--stills t1,t2,...] [--from s --to s]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [,, tlPath, out, ...rest] = process.argv;
const arg = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
const TL = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
const font = fs.readFileSync(path.join(here, '..', '..', 'assets', 'fonts', 'Montserrat.ttf')).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
page.on('console', m => { if (m.type() === 'error') console.error('PAGE:', m.text()); });
page.on('pageerror', e => { console.error('PAGEERR:', e.message); process.exit(1); });
await page.goto('file://' + path.join(here, 'index.html'));
const info = await page.evaluate(([tl, f]) => STUDIO.init(tl, f), [TL, font]);
fs.writeFileSync(path.join(path.dirname(tlPath), 'subs.json'), JSON.stringify(info.subs, null, 1));
const grab = async (t, fmt = 'image/jpeg', q = 0.93) => {
  const d = await page.evaluate(([t, fmt, q]) => { STUDIO.frame(t); return document.getElementById('cv').toDataURL(fmt, q); }, [t, fmt, q]);
  return Buffer.from(d.split(',')[1], 'base64');
};
if (arg('--stills')) {
  fs.mkdirSync(out, { recursive: true });
  for (const t of arg('--stills').split(',').map(Number)) fs.writeFileSync(path.join(out, `f_${t.toFixed(2)}.jpg`), await grab(t));
} else {
  const FPS = 30, from = Number(arg('--from') ?? 0), to = Number(arg('--to') ?? TL.duration);
  const n = Math.round((to - from) * FPS);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    const buf = await grab(from + i / FPS);
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 150 === 0) console.log(`frame ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r));
}
await browser.close();
