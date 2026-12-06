#!/usr/bin/env python3
"""Сборка ролика из статичных кадров: наезды/проезды камеры, ценники, озвучка, субтитры.

Запуск:  python3 build_video.py [последний_кадр]   (по умолчанию 8)
Кадры:   bugu-video/frames/NN.jpg
Голос:   bugu-video/voice/NN_*.wav  (длительность кадра берётся из реплики)
Результат: bugu-video/out/preview_01-NN.mp4
"""
import glob, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FR, VO, OV = (os.path.join(ROOT, d) for d in ("frames", "voice", "overlays"))
OUT = os.path.join(ROOT, "out"); TMP = os.path.join(OUT, "_tmp")
W, H, FPS, GAP = 1080, 1920, 30, 0.35
SILENT = {"01": 2.5, "02": 2.0, "09": 2.5, "40": 3.0}

# Движение камеры: (зум_старт, зум_конец, фокус_x_старт, фокус_y_старт, фокус_x_конец, фокус_y_конец)
MOVES = {
    "01": (1.00, 1.15, .50, .60, .50, .60),
    "02": (1.00, 1.18, .45, .50, .42, .50),
    "03": (1.05, 1.22, .50, .38, .50, .33),
    "04": (1.25, 1.03, .50, .40, .50, .45),   # отъезд
    "05": (1.00, 1.12, .50, .45, .50, .42),
    "06": (1.10, 1.22, .50, .40, .50, .45),
    "07": (1.22, 1.22, .35, .50, .62, .50),   # проезд слева направо
    "08": (1.00, 1.28, .60, .45, .72, .42),   # наезд на лицо
}
LABELS = {"05": "loc_mirobod", "06": "loc_qibray", "07": "loc_yunusobod", "08": "loc_eski_shahar"}

def run(*a): subprocess.run(a, check=True)
def dur(f): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))

def shot_length(n):
    if n in SILENT: return SILENT[n]
    return dur(glob.glob(os.path.join(VO, f"{n}_*.wav"))[0]) + GAP

def render_shot(n, d):
    z0, z1, x0, y0, x1, y1 = MOVES.get(n, (1.0, 1.12, .5, .45, .5, .45))
    frames = round(d * FPS); N = max(frames - 1, 1)
    p = f"(on/{N})"; e = f"(1-cos(PI*{p}))/2"           # плавный разгон/торможение
    z = f"({z0}+({z1}-{z0})*{e})"
    fx = f"({x0}+({x1}-{x0})*{e})"; fy = f"({y0}+({y1}-{y0})*{e})"
    x = f"max(0,min(iw-iw/zoom,iw*{fx}-iw/zoom/2))"
    y = f"max(0,min(ih-ih/zoom,ih*{fy}-ih/zoom/2))"
    vf = (f"scale={W*2}:{H*2}:force_original_aspect_ratio=increase:flags=lanczos,crop={W*2}:{H*2},"
          f"zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s={W}x{H}:fps={FPS},format=yuv420p")
    inputs = ["-loop", "1", "-i", os.path.join(FR, f"{n}.jpg")]
    clip = os.path.join(ROOT, "clips", f"{n}.mp4")
    if os.path.exists(clip):                            # анимированный клип вместо картинки
        cl = dur(clip); slow = f"setpts=PTS*{d/cl:.4f}," if cl < d else ""
        vf = f"{slow}scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},fps={FPS},format=yuv420p"
        inputs = ["-an", "-i", clip]
    if n in LABELS:
        inputs += ["-loop", "1", "-i", os.path.join(OV, LABELS[n] + ".png")]
        vf = f"[0]{vf}[v];[1]format=rgba,fade=in:st=0.15:d=0.25:alpha=1[l];[v][l]overlay=10:150:shortest=1"
        args = ["-filter_complex", vf]
    else:
        args = ["-vf", vf]
    out = os.path.join(TMP, f"{n}.mp4")
    run("ffmpeg", "-nostdin", "-v", "error", "-y", *inputs, *args, "-t", f"{d:.3f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(FPS), out)
    return out

def main():
    last = int(sys.argv[1]) if len(sys.argv) > 1 else 8
    os.makedirs(TMP, exist_ok=True)
    shots = [f"{i:02}" for i in range(1, last + 1)]
    lens = [shot_length(n) for n in shots]; total = sum(lens)
    clips = [render_shot(n, d) for n, d in zip(shots, lens)]
    with open(os.path.join(TMP, "list.txt"), "w") as f:
        f.writelines(f"file '{c}'\n" for c in clips)
    silent = os.path.join(TMP, "video.mp4")
    run("ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i",
        os.path.join(TMP, "list.txt"), "-c", "copy", silent)
    subs = os.path.join(VO, "subtitles_uz.srt")
    style = ("FontName=DejaVu Sans,Bold=1,FontSize=9,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,"
             "BorderStyle=1,Outline=1.6,Shadow=0,Alignment=2,MarginV=70,MarginL=20,MarginR=20")
    out = os.path.join(OUT, f"preview_01-{last:02}.mp4")
    run("ffmpeg", "-nostdin", "-v", "error", "-y", "-i", silent, "-i", os.path.join(VO, "OZVUCHKA_FULL.wav"),
        "-filter_complex", f"[0:v]subtitles={subs}:force_style='{style}'[v];"
        f"[1:a]atrim=0:{total:.3f},afade=t=out:st={total-0.4:.3f}:d=0.4,loudnorm=I=-14:TP=-1[a]",
        "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-t", f"{total:.3f}", out)
    print(out, round(total, 2), "s")

if __name__ == "__main__":
    main()
