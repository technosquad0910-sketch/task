"""props для композиции Flip. argv: scenario.json work_dir anim.json out_props.json
Кадры: remotion/public/flip/sNN.png; клипы (если есть): remotion/public/flip/clips/sNN.mp4"""
import json, subprocess, sys
from pathlib import Path
PUB = Path("/home/user/studio/remotion/public")
spec = json.load(open(sys.argv[1])); work = sys.argv[2]
base = json.load(open(f"{work}/props.json")); anim = json.load(open(sys.argv[3]))
scenes = []
for i, (sc, b, a) in enumerate(zip(spec["scenes"], base["scenes"], anim)):
    s = {"image": f"flip/s{i:02d}.png", "seconds": b["seconds"], "words": a["words"]}
    clip = PUB / "flip" / "clips" / f"s{i:02d}.mp4"
    if clip.exists():
        d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(clip)],
                           capture_output=True, text=True).stdout.strip()
        s.update(video=f"flip/clips/s{i:02d}.mp4", clipSeconds=float(d))
    for k in ("tag", "tagColor", "table"):
        if sc.get(k): s[k] = sc[k]
    scenes.append(s)
json.dump({"title": spec.get("title", ""), "table": spec.get("table"), "scenes": scenes},
          open(sys.argv[4], "w"), ensure_ascii=False)
print("props ok:", len(scenes), "сцен, клипов:", sum(1 for s in scenes if "video" in s))
