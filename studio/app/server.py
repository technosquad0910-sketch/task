"""Локальная студия: веб-интерфейс на http://127.0.0.1:7860
Запуск: python app/server.py  (на Windows — start.bat)
Всё работает на этом компьютере: без аккаунтов, кредитов и видеокарты."""
import json, os, re, sys, subprocess, threading, time, mimetypes, webbrowser, urllib.request, traceback
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EPS = os.path.join(ROOT, "episodes"); OUT = os.path.join(ROOT, "output"); UI = os.path.join(ROOT, "app", "ui")
sys.path.insert(0, os.path.join(ROOT, "pipeline")); sys.path.insert(0, os.path.join(ROOT, "pipeline", "render"))
PORT = int(os.environ.get("STUDIO_PORT", "7860"))
OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
QWEN_MODELS = {"quality": "Qwen/Qwen3-TTS-12Hz-1.7B-Base", "fast": "Qwen/Qwen3-TTS-12Hz-0.6B-Base"}

def safe_name(f):
    f = os.path.basename(f or "")
    if not re.fullmatch(r"[\w\-. ]+\.json", f): raise ValueError("Неверное имя файла")
    return f

def options():
    src = open(os.path.join(ROOT, "pipeline", "render", "shots_generic.js"), encoding="utf-8").read()
    body = src[src.index("const OPTIONS"):src.index("};", src.index("const OPTIONS"))]
    res = {}
    for key, block in re.findall(r"(\w+):\s*\{([^}]*)\}", body):
        res[key] = [[k, v] for k, v in re.findall(r"(\w+):\s*'([^']*)'", block)]
    res["variant"] = [["", "Обычный"], ["old", "Старый (седые усы, морщины)"], ["grey", "С проседью"], ["tired", "Уставший"],
                      ["young", "Молодой"], ["bruise", "С синяком"]]
    return res

# ---------- сборка (одна за раз) ----------
JOB = {"running": False, "file": None, "stage": "", "pct": 0, "log": [], "result": None, "error": None, "started": 0}
STAGE_RANGE = {"tts": (0, 50), "render": (50, 90), "audio": (90, 95), "mux": (95, 100)}

def run_build(fname, retts):
    ep = json.load(open(os.path.join(EPS, fname), encoding="utf-8"))
    n_lines = max(1, len(ep.get("lines", [])))
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    if ep.get("qwen_model") in QWEN_MODELS: env["QWEN_TTS_MODEL"] = QWEN_MODELS[ep["qwen_model"]]
    py = sys.executable.replace("pythonw.exe", "python.exe")
    cmd = [py, "-u", os.path.join(ROOT, "pipeline", "build.py"), os.path.join(EPS, fname)] + (["--retts"] if retts else [])
    JOB.update(running=True, file=fname, stage="tts", pct=0, log=[], result=None, error=None, started=time.time())
    done_lines = 0
    try:
        p = subprocess.Popen(cmd, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                             creationflags=0x08000000 if os.name == "nt" else 0)
        for line in p.stdout:
            line = line.rstrip()
            if not line: continue
            JOB["log"].append(line); JOB["log"] = JOB["log"][-400:]
            m = re.match(r"STAGE (\w+)", line)
            if m: JOB["stage"] = m.group(1); JOB["pct"] = STAGE_RANGE.get(m.group(1), (JOB["pct"],))[0]; continue
            lo, hi = STAGE_RANGE.get(JOB["stage"], (0, 0))
            if JOB["stage"] == "tts" and (re.search(r"s audio in", line) or re.match(r"\[\d+\]", line)):
                done_lines += 1; JOB["pct"] = lo + (hi - lo) * min(1, done_lines / (2 * n_lines))
            m = re.match(r"frame (\d+)/(\d+)", line)
            if m and JOB["stage"] == "render": JOB["pct"] = lo + (hi - lo) * int(m.group(1)) / max(1, int(m.group(2)))
            m = re.match(r"DONE (.+)", line)
            if m: JOB["result"] = os.path.relpath(m.group(1).strip(), OUT).replace("\\", "/")
        p.wait()
        if p.returncode != 0: JOB["error"] = "Сборка остановилась с ошибкой — смотрите журнал ниже."
        else: JOB["pct"] = 100; JOB["stage"] = "done"
    except Exception as e:
        JOB["error"] = str(e); JOB["log"].append(traceback.format_exc())
    finally:
        JOB["running"] = False

PREVIEW_LOCK = threading.Lock()

def preview(ep, idx):
    import tts, render
    tl = tts.draft_timeline(ep)
    ln = tl["lines"][idx]; t = round(ln["start"] + 0.75 * (ln["end"] - ln["start"]), 2)
    d = os.path.join(ROOT, "build", "_preview"); os.makedirs(d, exist_ok=True)
    tp = os.path.join(d, "timeline.json"); json.dump(tl, open(tp, "w", encoding="utf-8"), ensure_ascii=False)
    with PREVIEW_LOCK:
        for f in os.listdir(d):
            if f.endswith(".jpg"): os.remove(os.path.join(d, f))
        out = render.render_stills(tp, d, [t])[0]
    return open(out, "rb").read()

STORY_PROMPT = """Ты сценарист коротких мрачных мультфильмов (YouTube Shorts, 45–70 секунд) про охранника Гошу.
Идея: {idea}
Напиши 9–13 реплик рассказчика на русском. Короткие фразы, интрига в первой реплике, неожиданный финал, последняя реплика — призыв подписаться.
Ключевые слова выдели *звёздочками*. Для каждой реплики выбери поля из списков:
{opts}
Ответь ТОЛЬКО JSON: {{"title": "...", "lines": [{{"text": "...", "scene": "...", "hero": "...", "mood": "...", "camera": "...", "fx": "...", "extra": "..."}}]}}"""

def story(idea, model):
    o = options()
    opts = "\n".join(f"{k}: " + ", ".join(x for x, _ in v if x) for k, v in o.items() if k in ("scene", "hero", "mood", "camera", "fx", "extra"))
    req = urllib.request.Request(OLLAMA + "/api/generate", data=json.dumps({
        "model": model, "prompt": STORY_PROMPT.format(idea=idea, opts=opts), "stream": False, "format": "json",
        "options": {"temperature": 0.8}}).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r: txt = json.loads(r.read())["response"]
    data = json.loads(txt); valid = {k: {x for x, _ in v} for k, v in o.items()}
    lines = []
    for ln in data.get("lines", []):
        if not ln.get("text"): continue
        clean = {"text": ln["text"], "gap": 0.4}
        for k in ("scene", "hero", "mood", "camera", "fx", "extra"):
            if ln.get(k) in valid[k]: clean[k] = ln[k]
        lines.append(clean)
    return {"title": data.get("title", idea[:40]), "lines": lines}

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)): body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str): body = body.encode()
        self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}

    def serve_file(self, path, download=False):
        if not os.path.isfile(path): return self.send(404, {"error": "нет файла"})
        size = os.path.getsize(path); ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if path.endswith(".srt"): ctype = "text/plain; charset=utf-8"
        rng = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        start, end = 0, size - 1
        if rng:
            if rng.group(1): start = int(rng.group(1)); end = int(rng.group(2)) if rng.group(2) else size - 1
            else: start = max(0, size - int(rng.group(2)))
            end = min(end, size - 1)
        self.send_response(206 if rng else 200)
        self.send_header("Content-Type", ctype); self.send_header("Accept-Ranges", "bytes"); self.send_header("Content-Length", str(end - start + 1))
        if rng: self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if download: self.send_header("Content-Disposition", f'attachment; filename="{os.path.basename(path)}"')
        self.end_headers()
        with open(path, "rb") as f:
            f.seek(start); left = end - start + 1
            try:
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk: break
                    self.wfile.write(chunk); left -= len(chunk)
            except (ConnectionError, OSError): pass

    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path in ("/", "/index.html"): return self.serve_file(os.path.join(UI, "index.html"))
            if u.path == "/api/episodes":
                res = []
                for f in sorted(os.listdir(EPS)):
                    if not f.endswith(".json"): continue
                    try: ep = json.load(open(os.path.join(EPS, f), encoding="utf-8"))
                    except Exception: continue
                    mp4 = os.path.join(OUT, ep.get("id", ""), ep.get("id", "") + ".mp4")
                    res.append({"file": f, "id": ep.get("id"), "title": ep.get("title", f), "lines": len(ep.get("lines", [])),
                                "custom": all(not l.get("shot") for l in ep.get("lines", [])), "video": os.path.exists(mp4)})
                return self.send(200, res)
            if u.path == "/api/episode": return self.send(200, json.load(open(os.path.join(EPS, safe_name(q.get("f"))), encoding="utf-8")))
            if u.path == "/api/ping": LAST_PING[0] = time.time(); return self.send(200, {"ok": True})
            if u.path == "/api/options": return self.send(200, options())
            if u.path == "/api/job": return self.send(200, {k: (v[-60:] if k == "log" else v) for k, v in JOB.items()})
            if u.path == "/api/outputs":
                eid = re.sub(r"[^\w\-]", "", q.get("id", "")); d = os.path.join(OUT, eid)
                files = sorted(os.listdir(d)) if eid and os.path.isdir(d) else []
                return self.send(200, [{"name": f, "size": os.path.getsize(os.path.join(d, f)), "url": f"/out/{eid}/{f}"} for f in files])
            if u.path == "/api/ollama":
                try:
                    with urllib.request.urlopen(OLLAMA + "/api/tags", timeout=2) as r:
                        return self.send(200, {"ok": True, "models": [m["name"] for m in json.loads(r.read()).get("models", [])]})
                except Exception: return self.send(200, {"ok": False, "models": []})
            if u.path.startswith("/out/"):
                parts = [unquote(p) for p in u.path.split("/")[2:]]
                if len(parts) != 2 or any(p in ("", ".", "..") or "/" in p or "\\" in p for p in parts): return self.send(404, {"error": "нет"})
                return self.serve_file(os.path.join(OUT, *parts), download="dl" in q)
            if u.path == "/api/open_folder":
                d = os.path.join(OUT, re.sub(r"[^\w\-]", "", q.get("id", "")))
                if os.name == "nt" and os.path.isdir(d): os.startfile(d)
                return self.send(200, {"ok": True, "path": d})
            return self.send(404, {"error": "нет такой страницы"})
        except Exception as e:
            return self.send(500, {"error": str(e)})

    def do_POST(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/api/episode":
                ep = self.body(); f = safe_name(q.get("f") or (ep.get("id", "") + ".json"))
                if not re.fullmatch(r"[\w\-]+", ep.get("id", "")): return self.send(400, {"error": "ID: только латиница, цифры, _ и -"})
                json.dump(ep, open(os.path.join(EPS, f), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
                return self.send(200, {"ok": True, "file": f})
            if u.path == "/api/delete":
                os.remove(os.path.join(EPS, safe_name(q.get("f")))); return self.send(200, {"ok": True})
            if u.path == "/api/preview":
                b = self.body(); return self.send(200, preview(b["episode"], int(b["index"])), "image/jpeg")
            if u.path == "/api/build":
                if JOB["running"]: return self.send(409, {"error": "Уже идёт сборка другого ролика"})
                b = self.body(); f = safe_name(b.get("file"))
                threading.Thread(target=run_build, args=(f, bool(b.get("retts"))), daemon=True).start()
                return self.send(200, {"ok": True})
            if u.path == "/api/story":
                b = self.body(); return self.send(200, story(b.get("idea", ""), b.get("model") or "qwen2.5:7b"))
            return self.send(404, {"error": "нет"})
        except Exception as e:
            traceback.print_exc(); return self.send(500, {"error": str(e)})

LAST_PING = [0.0]

def open_window(url):
    """Открывает студию как отдельное окно-приложение (Edge/Chrome --app), иначе обычный браузер."""
    cands = []
    if os.name == "nt":
        for env in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
            base = os.environ.get(env)
            if base:
                cands += [os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
                          os.path.join(base, "Google", "Chrome", "Application", "chrome.exe")]
    for exe in cands:
        if os.path.exists(exe):
            try:
                subprocess.Popen([exe, f"--app={url}", "--window-size=1500,950", "--no-first-run"]); return True
            except Exception: pass
    webbrowser.open(url); return False

def main():
    if sys.stdout is None or sys.stderr is None:  # запуск без консоли (pythonw): пишем журнал в файл
        os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
        lf = open(os.path.join(ROOT, "logs", "studio.log"), "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = lf
    url = f"http://127.0.0.1:{PORT}/"
    try: srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    except OSError:  # студия уже запущена — просто открываем окно
        print("Студия уже запущена:", url, flush=True); open_window(url); return
    print(f"Студия запущена: {url}\nОкно студии закроется — студия выключится сама.", flush=True)
    LAST_PING[0] = time.time() + (40 if "STUDIO_IDLE" not in os.environ else 0)  # запас на запуск окна
    def watchdog():  # нет окна студии (пингов) и нет сборки — выключаемся
        while True:
            time.sleep(3)
            if not JOB["running"] and time.time() - LAST_PING[0] > float(os.environ.get("STUDIO_IDLE", "150")):
                print("Окно закрыто — выключаюсь", flush=True); os._exit(0)
    if "--no-browser" not in sys.argv:
        threading.Thread(target=watchdog, daemon=True).start()
        threading.Timer(0.8, lambda: open_window(url)).start()
    try: srv.serve_forever()
    except KeyboardInterrupt: pass

if __name__ == "__main__":
    main()
