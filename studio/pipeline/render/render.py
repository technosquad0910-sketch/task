"""Рендер кадров движка (Canvas) через Chromium (Playwright) -> FFmpeg.
python render.py <timeline.json> <out.mp4>                  — видео
python render.py <timeline.json> <dir> --stills 1,2.5,4     — отдельные кадры (JPG)
"""
import base64, json, os, sys, subprocess, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
FPS = 30

def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"

def _browser(p):
    exe = os.environ.get("STUDIO_CHROMIUM")
    return p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()

def _open(p, tl):
    br = _browser(p)
    page = br.new_page(viewport={"width": 1080, "height": 1920})
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto((HERE / "index.html").as_uri())
    font = base64.b64encode((ROOT / "assets" / "fonts" / "Montserrat.ttf").read_bytes()).decode()
    info = page.evaluate("([tl, f]) => STUDIO.init(tl, f)", [tl, font])
    if errs: raise RuntimeError("Ошибка в сцене: " + errs[0])
    return br, page, info, errs

def _grab(page, t, q=0.93):
    d = page.evaluate("([t, q]) => { STUDIO.frame(t); return document.getElementById('cv').toDataURL('image/jpeg', q); }", [t, q])
    return base64.b64decode(d.split(",", 1)[1])

def render_stills(tl_path, out_dir, times):
    from playwright.sync_api import sync_playwright
    tl = json.loads(Path(tl_path).read_text(encoding="utf-8"))
    os.makedirs(out_dir, exist_ok=True); out = []
    with sync_playwright() as p:
        br, page, info, errs = _open(p, tl)
        for t in times:
            fp = Path(out_dir) / f"f_{t:.2f}.jpg"; fp.write_bytes(_grab(page, t)); out.append(str(fp))
            if errs: raise RuntimeError("Ошибка в сцене: " + errs[0])
        br.close()
    return out

def render_video(tl_path, out_mp4, crf=20, progress=print):
    from playwright.sync_api import sync_playwright
    tl = json.loads(Path(tl_path).read_text(encoding="utf-8"))
    with sync_playwright() as p:
        br, page, info, errs = _open(p, tl)
        (Path(tl_path).parent / "subs.json").write_text(json.dumps(info["subs"], ensure_ascii=False, indent=1), encoding="utf-8")
        n = int(round(tl["duration"] * FPS))
        ff = subprocess.Popen([ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                               "-vf", "scale=in_range=pc:out_range=tv", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p", "-r", str(FPS), str(out_mp4)],
                              stdin=subprocess.PIPE)
        t0 = time.time()
        for i in range(n):
            ff.stdin.write(_grab(page, i / FPS))
            if errs: ff.kill(); raise RuntimeError("Ошибка в сцене: " + errs[0])
            if i % 30 == 0: progress(f"frame {i}/{n} {time.time() - t0:.0f}s")
        ff.stdin.close(); ff.wait(); br.close()
        progress(f"frame {n}/{n} done")

if __name__ == "__main__":
    tl, out = sys.argv[1], sys.argv[2]
    if "--stills" in sys.argv:
        ts = [float(x) for x in sys.argv[sys.argv.index("--stills") + 1].split(",")]
        render_stills(tl, out, ts)
    else:
        render_video(tl, out, progress=lambda m: print(m, flush=True))
