"""Озвучка: Piper TTS (русский мужской голос) + пословные тайминги через faster-whisper.
Выход: build/<ep>/voice.wav, build/<ep>/timeline.json"""
import json, sys, os, re, subprocess, wave, difflib
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = os.environ.get("VOICES_DIR", os.path.join(ROOT, "assets", "voices"))
SR = 22050

def read_wav(p):
    w = wave.open(p); sr = w.getframerate()
    a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return a, sr

def trim(a, thr=0.008):
    idx = np.where(np.abs(a) > thr)[0]
    if len(idx) == 0: return a
    return a[max(0, idx[0] - 200): idx[-1] + 600]

def words_of(text):
    """[(word, highlighted)] — *слово* выделяется жёлтым."""
    out, hl = [], False
    for tok in re.findall(r"\*|[^\s*]+", text):
        if tok == "*": hl = not hl; continue
        out.append([tok, hl])
    # склеиваем знаки препинания, отделённые звёздочками (*Пустой*.)
    res = []
    for w, h in out:
        if res and re.fullmatch(r"[.,:;!?—…]+", w): res[-1][0] += w
        else: res.append([w, h])
    return res

def norm(w): return re.sub(r"[^а-яёa-z0-9]", "", w.lower().replace("ё", "е"))

SPEC_KEYS = ("scene", "hero", "mood", "camera", "fx", "extra", "variant", "title")

def assemble_timeline(ep, lines, total):
    """Группирует реплики в шоты. Реплика без "shot" — универсальная сцена из конструктора."""
    gid = -1
    for i, (ln, src) in enumerate(zip(lines, ep["lines"])):
        if not src.get("shot"):
            if not (src.get("cont") and i > 0): gid += 1
            ln["shot"] = f"g{gid}"; ln["spec"] = {k: src[k] for k in SPEC_KEYS if src.get(k)}
    shots = []
    for ln in lines:
        if shots and shots[-1]["id"] == ln["shot"]: continue
        sh = {"id": ln["shot"], "start": ln["start"]}
        if "spec" in ln: sh["spec"] = ln["spec"]
        shots.append(sh)
    for k, s in enumerate(shots):
        s["start"] = 0.0 if k == 0 else round(s["start"] - 0.15, 3)
    for k, s in enumerate(shots):
        s["end"] = shots[k + 1]["start"] if k + 1 < len(shots) else round(total, 3)
    return {"id": ep["id"], "title": ep["title"], "duration": round(total, 3),
            "hard_cuts": ep.get("hard_cuts", ["walk", "double", "cta"]), "shots": shots, "lines": lines}

def draft_timeline(ep):
    """Черновой таймлайн без озвучки (оценка длительности по тексту) — для превью кадров."""
    t = ep.get("lead_in", 0.4); lines = []
    for ln in ep["lines"]:
        ws = words_of(ln["text"]); total_chars = sum(len(w) for w, _ in ws) or 1
        dur = 0.3 + 0.075 * len(ln["text"].replace("*", "")); c = t; words = []
        for w, h in ws:
            d = dur * len(w) / total_chars; words.append({"w": w, "hl": h, "start": round(c, 3), "end": round(c + d, 3)}); c += d
        lines.append({"shot": ln.get("shot", ""), "text": ln["text"].replace("*", ""), "start": round(t, 3), "end": round(t + dur, 3), "words": words})
        t += dur + ln.get("gap", 0.4)
    return assemble_timeline(ep, lines, t + ep.get("tail", 2.5))

def main(ep_path):
    ep = json.load(open(ep_path, encoding="utf-8"))
    out_dir = os.path.join(ROOT, "build", ep["id"]); os.makedirs(out_dir, exist_ok=True)
    model = os.path.join(VOICES, ep.get("voice", "ru_RU-dmitri-medium") + ".onnx")
    from faster_whisper import WhisperModel
    wm = WhisperModel("small", device="cpu", compute_type="int8")
    engine = ep.get("engine", "qwen")
    t = ep.get("lead_in", 0.4); chunks = []; lines = []
    texts = [ln["text"].replace("*", "") for ln in ep["lines"]]
    paths = [os.path.join(out_dir, f"line_{i:02d}.wav") for i in range(len(texts))]
    if engine == "qwen":
        todo = [{"text": tx, "out": p} for tx, p in zip(texts, paths) if "--retts" in sys.argv or not os.path.exists(p)]
        if todo:
            jp = os.path.join(out_dir, "tts_jobs.json"); json.dump(todo, open(jp, "w", encoding="utf-8"), ensure_ascii=False)
            qpy = os.environ.get("QWEN_PY") or (os.path.join(ROOT, ".venv-qwen", "bin", "python") if os.path.exists(os.path.join(ROOT, ".venv-qwen", "bin", "python")) else sys.executable)
            ref = os.path.join(VOICES, ep.get("narrator", "narrator_ref"))
            subprocess.run([qpy, os.path.join(ROOT, "pipeline", "qwen_synth.py"), jp, ref + ".wav", ref + ".txt"], check=True)
    for i, ln in enumerate(ep["lines"]):
        clean = texts[i]; wp = paths[i]
        if engine == "piper":
            subprocess.run([sys.executable, "-m", "piper", "-m", model, "-f", wp,
                            "--length-scale", str(ep.get("length_scale", 1.0)), "--sentence-silence", "0.28"],
                           input=clean.encode(), check=True, capture_output=True)
        a, sr = read_wav(wp)
        if sr != SR: a = np.interp(np.linspace(0, len(a) - 1, int(len(a) * SR / sr)), np.arange(len(a)), a).astype(np.float32)
        a = trim(a)
        dur = len(a) / SR
        # распознаём для QC и таймингов
        a16 = np.interp(np.linspace(0, len(a) - 1, int(len(a) * 16000 / SR)), np.arange(len(a)), a).astype(np.float32)
        script = words_of(ln["text"])
        rec, best = [], -1
        for prompt in (clean, None):  # с подсказкой и без: Whisper иногда пропускает начало
            segs, _ = wm.transcribe(a16, language="ru", word_timestamps=True, initial_prompt=prompt)
            cand = [w for s in segs for w in s.words]
            r = difflib.SequenceMatcher(a=[norm(w) for w, _ in script], b=[norm(x.word) for x in cand]).ratio()
            if r > best: rec, best = cand, r
            if r >= 0.98: break
        # сопоставление слов сценария и распознанных слов
        sm = difflib.SequenceMatcher(a=[norm(w) for w, _ in script], b=[norm(r.word) for r in rec])
        times = [None] * len(script)
        for blk in sm.get_matching_blocks():
            for k in range(blk.size):
                r = rec[blk.b + k]; times[blk.a + k] = (r.start, r.end)
        # интерполяция пропусков пропорционально длине слов
        known = [(i2, tt) for i2, tt in enumerate(times) if tt]
        anchors = [(-1, (0.0, 0.0))] + known + [(len(script), (dur, dur))]
        for (ia, ta), (ib, tb) in zip(anchors, anchors[1:]):
            gap = list(range(ia + 1, ib))
            if not gap: continue
            s0, s1 = ta[1], tb[0]; L = sum(len(script[g][0]) for g in gap); c = s0
            for g in gap:
                d = (s1 - s0) * len(script[g][0]) / max(L, 1); times[g] = (c, c + d); c += d
        recog = " ".join(r.word.strip() for r in rec)
        ratio = sm.ratio()
        print(f"[{i:02d}] {dur:5.2f}s match={ratio:.2f} | {recog}")
        words = [{"w": w, "hl": h, "start": round(t + s, 3), "end": round(t + e, 3)} for (w, h), (s, e) in zip(script, times)]
        lines.append({"shot": ln.get("shot", ""), "text": clean, "start": round(t, 3), "end": round(t + dur, 3),
                      "words": words, "asr": recog, "asr_match": round(ratio, 3)})
        chunks.append(np.zeros(int(round((t - (sum(len(c) for c in chunks) / SR)) * SR)), np.float32))
        chunks.append(a)
        t += dur + ln.get("gap", 0.4)
    total = t + ep.get("tail", 2.5)
    voice = np.concatenate(chunks); voice = np.pad(voice, (0, int(total * SR) - len(voice)))
    voice = voice / max(1e-6, np.abs(voice).max()) * 0.89
    with wave.open(os.path.join(out_dir, "voice.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((voice * 32767).astype(np.int16).tobytes())
    tl = assemble_timeline(ep, lines, total)
    json.dump(tl, open(os.path.join(out_dir, "timeline.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("total", round(total, 2), "s")

if __name__ == "__main__":
    main(sys.argv[1])
