"""Готовит данные для анимации: громкость голоса по кадрам (для «говорящего» персонажа)
и тайминги слов (караоке-субтитры). Запуск из окружения с numpy/soundfile/faster-whisper.
argv: work_dir scenario.json language(ru|en) out.json"""
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

FPS = 30
work, lang, out = sys.argv[1], sys.argv[3], sys.argv[4]
texts = [sc["text"] for sc in json.load(open(sys.argv[2]))["scenes"]]
n = len(texts)
model = WhisperModel("small", device="cpu", compute_type="int8")
res = []
for i in range(n):
    f = f"{work}/p{i:02d}.wav"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32)
    hop = 16000 // FPS
    env = np.array([np.sqrt(np.mean(x[k:k + hop] ** 2)) for k in range(0, len(x), hop)])
    env = np.clip(env / (np.percentile(env, 95) + 1e-6), 0, 1)
    env = np.convolve(env, np.ones(3) / 3, mode="same")  # сглаживание
    segs, _ = model.transcribe(x, language=lang, word_timestamps=True)
    heard = [(w.start, w.end) for s in segs for w in s.words]
    script = texts[i].split()
    if len(heard) != len(script):  # слова не сошлись — равномерно по времени речи
        a, b = (heard[0][0], heard[-1][1]) if heard else (0.2, len(x) / 16000 - 0.6)
        step = (b - a) / len(script)
        heard = [(a + k * step, a + (k + 1) * step) for k in range(len(script))]
    words = [{"w": w, "s": round(t[0], 2), "e": round(t[1], 2)} for w, t in zip(script, heard)]
    res.append({"env": [round(float(v), 2) for v in env], "words": words})
    print("scene", i, len(words), "words", file=sys.stderr)
json.dump(res, open(out, "w"))
