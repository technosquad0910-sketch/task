"""Полная сборка эпизода: озвучка -> анимация -> звук -> монтаж -> MP4 + SRT.
python pipeline/build.py episodes/ep01_lift.json [--skip-tts] [--retts]
Строки прогресса: "STAGE <имя>" и "frame i/n" (их читает приложение)."""
import json, os, sys, subprocess, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pipeline", "render"))
from render import render_video, ffmpeg_exe

def stage(name): print(f"STAGE {name}", flush=True)
def run(*a): subprocess.run(a, check=True)
def srt_time(s):
    ms = int(round(s * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); sec, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"

def main():
    ep_path = sys.argv[1]; ep = json.load(open(ep_path, encoding="utf-8")); eid = ep["id"]
    b = os.path.join(ROOT, "build", eid); out = os.path.join(ROOT, "output", eid)
    os.makedirs(b, exist_ok=True); os.makedirs(out, exist_ok=True)
    py = sys.executable; ff = ffmpeg_exe()
    if "--skip-tts" not in sys.argv:
        stage("tts")
        run(py, os.path.join(ROOT, "pipeline", "tts.py"), ep_path, *(["--retts"] if "--retts" in sys.argv else []))
    stage("render")
    render_video(os.path.join(b, "timeline.json"), os.path.join(b, "video.mp4"), progress=lambda m: print(m, flush=True))
    stage("audio")
    run(py, os.path.join(ROOT, "pipeline", "audio.py"), eid)
    stage("mux")
    subs = json.load(open(os.path.join(b, "subs.json"), encoding="utf-8"))
    with open(os.path.join(out, f"{eid}.srt"), "w", encoding="utf-8") as f:
        for i, s in enumerate(subs, 1): f.write(f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{s['text']}\n\n")
    run(ff, "-y", "-loglevel", "error", "-i", os.path.join(b, "video.mp4"), "-i", os.path.join(b, "mix.wav"),
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000",
        "-shortest", "-movflags", "+faststart", os.path.join(out, f"{eid}.mp4"))
    run(ff, "-y", "-loglevel", "error", "-i", os.path.join(b, "voice.wav"), "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000", os.path.join(out, f"{eid}_voice.wav"))
    for n in ("music", "sfx"): shutil.copy(os.path.join(b, f"{n}.wav"), os.path.join(out, f"{eid}_{n}.wav"))
    shutil.copy(os.path.join(b, "timeline.json"), os.path.join(out, f"{eid}_timeline.json"))
    print("DONE", os.path.join(out, f"{eid}.mp4"), flush=True)

if __name__ == "__main__":
    main()
