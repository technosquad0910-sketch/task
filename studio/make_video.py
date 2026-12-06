#!/usr/bin/env python3
"""Конвейер: сценарий (JSON) -> картинки ComfyUI -> озвучка Piper -> анимация Remotion -> сборка ffmpeg.

Использование:
    python3 make_video.py scenario.json out.mp4

Формат scenario.json:
{
  "title": "Заголовок ролика",
  "voice": "ru_RU-dmitri-medium",          # или ru_RU-irina-medium
  "style": "cinematic, highly detailed",   # добавляется к каждому промпту
  "scenes": [
    {"prompt": "english image prompt", "text": "Текст диктора для этой сцены", "caption": "необязательная подпись"}
  ]
}
"""
import json, os, random, shutil, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
COMFY = os.environ.get("COMFY_URL", "http://127.0.0.1:8188")
WORKFLOW = ROOT / "workflows" / "sd_turbo_api.json"
REMOTION = ROOT / "remotion"
PIPER = ROOT / "tts" / "bin" / "piper"
VOICES = ROOT / "voices"
PAD = 0.6  # секунд тишины после реплики


def log(*a):
    print("[make_video]", *a, flush=True)


def comfy_generate(prompt: str, out: Path, seed: int):
    wf = json.loads(WORKFLOW.read_text())
    wf["2"]["inputs"]["text"] = prompt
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

    voice = VOICES / (spec.get("voice", "ru_RU-dmitri-medium") + ".onnx")
    style = spec.get("style", "cinematic lighting, highly detailed, sharp focus")
    scenes, wavs = [], []

    for i, sc in enumerate(spec["scenes"]):
        # 1) картинка
        img = pub / f"s{i:02d}.png"
        log(f"сцена {i+1}/{len(spec['scenes'])}: картинка")
        comfy_generate(f"{sc['prompt']}, {style}", img, seed=random.randint(0, 2**31))
        # 2) озвучка
        wav = work / f"v{i:02d}.wav"
        log(f"сцена {i+1}: озвучка")
        subprocess.run([str(PIPER), "-m", str(voice), "-f", str(wav), "--sentence_silence", "0.3"],
                       input=sc["text"], text=True, check=True, capture_output=True)
        padded = work / f"p{i:02d}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-af", f"apad=pad_dur={PAD}",
                        "-ar", "48000", "-ac", "2", str(padded)], check=True)
        secs = duration(padded)
        wavs.append(padded)
        scenes.append({"image": f"job/s{i:02d}.png", "seconds": round(secs, 3), "caption": sc.get("caption", "")})

    # 3) склейка звука
    lst = work / "audio.txt"
    lst.write_text("".join(f"file '{w}'\n" for w in wavs))
    voice_track = work / "voice.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    str(voice_track)], check=True)

    # 4) анимация в Remotion
    props = work / "props.json"
    props.write_text(json.dumps({"scenes": scenes, "title": spec.get("title", "")}, ensure_ascii=False))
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
