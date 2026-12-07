#!/usr/bin/env python3
"""Конвейер: сценарий (JSON) -> картинки ComfyUI -> озвучка Piper -> анимация Remotion -> сборка ffmpeg.

Использование:
    python3 make_video.py scenario.json out.mp4

Формат scenario.json:
{
  "title": "Заголовок ролика",
  "voice": "male",       # male | female | piper:ru_RU-dmitri-medium | путь/к/своему_образцу.wav (+ .txt рядом)
  "engine": "qwen",      # qwen (по умолчанию, Qwen3-TTS 1.7B) | chatterbox | piper
  "style": "cinematic, highly detailed",   # добавляется к каждому промпту
  "scenes": [
    {"prompt": "english image prompt", "text": "Текст диктора для этой сцены", "caption": "необязательная подпись"}
  ]
}
"""
import json, os, random, re, shutil, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
COMFY = os.environ.get("COMFY_URL", "http://127.0.0.1:8188")
WORKFLOW = ROOT / "workflows" / "sd_turbo_api.json"
REMOTION = ROOT / "remotion"
PIPER = ROOT / "tts" / "bin" / "piper"
VOICES = ROOT / "voices"
PAD = 0.6  # секунд тишины после реплики
REFS = ROOT / "refs"
VOICE_REFS = {"male": REFS / "spk4471.wav", "female": REFS / "spk3056.wav"}


def comfy_free():
    try:
        req = urllib.request.Request(f"{COMFY}/free", json.dumps({"unload_models": True, "free_memory": True}).encode(),
                                     {"Content-Type": "application/json"})
        urllib.request.urlopen(req)
    except Exception:
        pass


def synth_all(spec, texts, outs, work, voices=None):
    """Озвучивает реплики; голос можно задать на каждую сцену (scene.voice). Одна загрузка модели на голос."""
    engine = spec.get("engine", "qwen")
    voices = voices or [spec.get("voice", "male")] * len(texts)
    if engine == "piper":
        for t, o, v in zip(texts, outs, voices):
            model = VOICES / (v.split(":", 1)[-1] if v.startswith("piper:") else "ru_RU-dmitri-medium")
            subprocess.run([str(PIPER), "-m", f"{model}.onnx", "-f", str(o), "--sentence_silence", "0.3"],
                           input=t, text=True, check=True, capture_output=True)
        return
    comfy_free()  # освобождаем RAM под TTS-модель
    py, script = {"qwen": ("qwen", "qwen_batch.py"), "chatterbox": ("cbox", "cbox_batch.py")}[engine]
    for v in dict.fromkeys(voices):
        ref = Path(VOICE_REFS.get(v, v))
        items = [{"text": t, "out": str(o)} for t, o, vv in zip(texts, outs, voices) if vv == v]
        job = {"ref": str(ref), "ref_text": ref.with_suffix(".txt").read_text().strip(),
               "exaggeration": spec.get("emotion", 0.5), "items": items,
               "language": spec.get("language", "Russian")}
        jf = work / f"tts_job_{len(job['items'])}_{abs(hash(v))}.json"
        jf.write_text(json.dumps(job, ensure_ascii=False))
        subprocess.run([str(ROOT / py / "bin" / "python"), "-I", str(ROOT / "tts_engines" / script), str(jf)], check=True)


def expand(spec, text):
    """Подставляет описания персонажей (spec.characters) вместо их имён-токенов в промпте."""
    for k, v in spec.get("characters", {}).items():
        text = re.sub(rf"\b{re.escape(k)}\b", v, text)
    return text


def log(*a):
    print("[make_video]", *a, flush=True)


def comfy_generate(prompt: str, out: Path, seed: int, size=None):
    wf = json.loads(WORKFLOW.read_text())
    wf["2"]["inputs"]["text"] = prompt
    if size:
        wf["4"]["inputs"]["width"], wf["4"]["inputs"]["height"] = size
    wf["5"]["inputs"]["seed"] = seed
    req = urllib.request.Request(f"{COMFY}/prompt", json.dumps({"prompt": wf}).encode(),
                                 {"Content-Type": "application/json"})
    pid = json.loads(urllib.request.urlopen(req).read())["prompt_id"]
    for _ in range(1800):
        h = json.loads(urllib.request.urlopen(f"{COMFY}/history/{pid}").read())
        if pid in h and h[pid]["status"].get("completed"):
            img = h[pid]["outputs"]["7"]["images"][0]
            data = urllib.request.urlopen(f"{COMFY}/view?{urllib.parse.urlencode(img)}").read()
            out.write_bytes(data)
            return
        if pid in h and h[pid]["status"].get("status_str") == "error":
            raise RuntimeError(f"ComfyUI error: {h[pid]['status']}")
        time.sleep(1)
    raise TimeoutError("ComfyUI did not finish")


def duration(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def main():
    spec = json.loads(Path(sys.argv[1]).read_text())
    final = Path(sys.argv[2]).resolve()
    work = final.parent / (final.stem + "_work")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    pub = REMOTION / "public" / "job"
    shutil.rmtree(pub, ignore_errors=True)
    pub.mkdir(parents=True)

    style = spec.get("style", "cinematic lighting, highly detailed, sharp focus")
    n = len(spec["scenes"])

    # 1) озвучка всех сцен (первой — пока ComfyUI не занял память)
    log(f"озвучка {n} сцен ({spec.get('engine', 'qwen')}, {spec.get('voice', 'male')})")
    raw = [work / f"v{i:02d}.wav" for i in range(n)]
    synth_all(spec, [sc["text"] for sc in spec["scenes"]], raw, work,
              [sc.get("voice", spec.get("voice", "male")) for sc in spec["scenes"]])

    scenes, wavs = [], []
    for i, sc in enumerate(spec["scenes"]):
        padded = work / f"p{i:02d}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw[i]), "-af", f"apad=pad_dur={PAD}",
                        "-ar", "48000", "-ac", "2", str(padded)], check=True)
        wavs.append(padded)
        # 2) картинка
        log(f"сцена {i+1}/{n}: картинка")
        img = pub / f"s{i:02d}.png"
        size = tuple(spec["size"]) if spec.get("size") else None  # напр. [432, 768] — вертикальный кадр
        if not spec.get("skip_images"):
            comfy_generate(f"{expand(spec, sc['prompt'])}, {style}", img, seed=sc.get("seed", random.randint(0, 2**31)), size=size)
        extra = {}
        if sc.get("count"):  # режим счёта: один предмет -> N карточек (точное количество)
            item = pub / f"i{i:02d}.png"
            log(f"сцена {i+1}/{n}: предмет для счёта")
            comfy_generate(f"a single {sc['item_prompt']}, one object only, centered, isolated on plain white background, "
                           "cute cartoon for kids, 3d render, pixar style, bright colors",
                           item, seed=random.randint(0, 2**31), size=(512, 512))
            extra = {"count": sc["count"], "item": f"job/i{i:02d}.png", "digit": sc.get("digit", str(sc["count"]))}
        scenes.append({**extra, "image": f"job/s{i:02d}.png", "seconds": round(duration(padded), 3),
                       "caption": sc.get("caption", ""),
                       "color": sc.get("color", "white")})

    # 3) склейка звука
    lst = work / "audio.txt"
    lst.write_text("".join(f"file '{w}'\n" for w in wavs))
    voice_track = work / "voice.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    str(voice_track)], check=True)

    # 4) анимация в Remotion
    props = work / "props.json"
    props.write_text(json.dumps({"scenes": scenes, "title": spec.get("title", "")}, ensure_ascii=False))
    if spec.get("assets_only"):  # только озвучка + картинки; монтаж делает другая композиция
        log(f"готово (assets_only): {work}")
        return
    silent = work / "video_silent.mp4"
    log("Remotion: рендер анимации")
    subprocess.run(["npx", "remotion", "render", "src/index.ts", "Slideshow", str(silent),
                    f"--props={props}", "--codec=h264", "--crf=18", "--concurrency=4", "--log=error"],
                   cwd=REMOTION, check=True)

    # 5) финальная сборка ffmpeg (стандарты YouTube)
    log("ffmpeg: финальная сборка")
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(silent), "-i", str(voice_track)]
    music = spec.get("music")
    if music:
        cmd += ["-stream_loop", "-1", "-i", music, "-filter_complex",
                "[2:a]volume=0.12[m];[1:a][m]amix=inputs=2:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11[a]"]
    else:
        cmd += ["-filter_complex", "[1:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]"]
    cmd += ["-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
            "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k",
            "-ar", "48000", "-shortest", "-movflags", "+faststart", str(final)]
    subprocess.run(cmd, check=True)
    log(f"готово: {final} ({duration(final):.1f} c)")


if __name__ == "__main__":
    main()
