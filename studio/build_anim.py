"""Собирает props для композиции Animated. argv: scenario.json work_dir anim.json out_props.json
Фоны: remotion/public/job/bg{i}.png, спрайты: job/actor.png, job/duck.png, job/butterfly.png"""
import json, sys
spec = json.load(open(sys.argv[1])); work = sys.argv[2]
base = json.load(open(f"{work}/props.json")); anim = json.load(open(sys.argv[3]))
scenes = []
for i, (sc, b, a) in enumerate(zip(spec["scenes"], base["scenes"], anim)):
    scenes.append({"image": f"job/bg{i:02d}.png", "seconds": b["seconds"], "color": sc.get("color", "#ffd60a"),
                   "action": sc.get("action", "wave"), "speaker": sc.get("speaker", ""),
                   "env": a["env"], "words": a["words"]})
out = {"title": spec.get("title", ""), "actor": "job/actor.png", "duck": "job/duck.png",
       "butterfly": "job/butterfly.png", "bpm": 112, "scenes": scenes}
json.dump(out, open(sys.argv[4], "w"), ensure_ascii=False)
print("props ok", len(scenes))
