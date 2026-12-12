#!/usr/bin/env python3
"""skit.json -> WORK/timeline.json + WORK/mix.wav  (русская озвучка Edge TTS + лёгкая музыка).
Запуск: python build.py skits/kitchen.json WORK   (нужны: edge-tts, numpy, ffmpeg; SSL: certifi -> ccr bundle)"""
import asyncio, json, os, subprocess, sys, wave
import numpy as np

try:
    import certifi
    for p in ("/root/.ccr/ca-bundle.crt",):
        if os.path.exists(p):
            certifi.where = lambda p=p: p
except Exception:
    pass
import edge_tts

SR = 24000
FPS = 30
INTRO, GAP, OUTRO = 1.8, 0.32, 2.4


def read_wav(p):
    with wave.open(p) as w:
        d = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return d


async def tts(c, text, out):
    for k in range(6):
        try:
            await edge_tts.Communicate(text, c["voice"], rate=c["rate"], pitch=c["pitch"]).save(out)
            if os.path.getsize(out) > 1000:
                return
        except Exception:
            pass
        await asyncio.sleep(1.5 * (k + 1))
    raise RuntimeError("TTS failed: " + text)


def trim_silence(x, thr=0.01):
    idx = np.where(np.abs(x) > thr)[0]
    if len(idx) == 0:
        return x
    return x[max(0, idx[0] - 200): idx[-1] + 400]


def main(skit_path, work):
    S = json.load(open(skit_path))
    os.makedirs(work, exist_ok=True)
    chars = {c["id"]: c for c in S["chars"]}
    clips = []
    for i, (who, text) in enumerate(S["lines"]):
        mp3 = f"{work}/l{i:02d}.mp3"; wav = f"{work}/l{i:02d}.wav"
        asyncio.run(tts(chars[who], text, mp3))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", str(SR), wav], check=True)
        clips.append(trim_silence(read_wav(wav)))
    t = INTRO
    lines = []
    for (who, text), x in zip(S["lines"], clips):
        dur = len(x) / SR
        words = text.split()
        total = sum(len(w) + 1 for w in words)
        ws, acc = [], 0
        for w in words:
            a = t + 0.04 + (dur - 0.08) * acc / total
            acc += len(w) + 1
            b = t + 0.04 + (dur - 0.08) * acc / total
            ws.append({"w": w, "s": round(a, 3), "e": round(b, 3)})
        hop = SR // FPS
        env = [float(np.sqrt(np.mean(x[k:k + hop] ** 2))) for k in range(0, len(x), hop)]
        m = max(env) or 1
        env = [round(min(1, e / (m * 0.75)), 2) for e in env]
        lines.append({"who": who, "text": text, "start": round(t, 3), "end": round(t + dur, 3), "words": ws, "env": env})
        t += dur + GAP
    duration = t - GAP + OUTRO
    # audio mix
    n = int(duration * SR)
    voice = np.zeros(n, np.float32)
    sfx = np.zeros(n, np.float32)
    for L, x in zip(lines, clips):
        a = int(L["start"] * SR)
        voice[a:a + len(x)] += x
        # мягкий «поп» на начало реплики
        tt = np.arange(int(0.12 * SR)) / SR
        pop = np.sin(2 * np.pi * (520 - 1800 * tt) * tt) * np.exp(-tt * 38) * 0.14
        a0 = max(0, a - 1500)
        m_ = min(len(pop), n - a0)
        sfx[a0:a0 + m_] += pop[:m_]
    # музыка: бас + хэт, am - F - C - G
    bpm = 104; beat = 60 / bpm
    music = np.zeros(n, np.float32)
    roots = [55.0, 43.65, 65.41, 49.0]
    tt = np.arange(n) / SR
    bar = beat * 4
    for k in range(int(duration / bar) + 1):
        a = int(k * bar * SR); b = min(n, int((k + 1) * bar * SR))
        f = roots[k % 4]
        seg = np.arange(b - a) / SR
        env_b = np.exp(-seg * 1.6)
        music[a:b] += (np.sin(2 * np.pi * f * seg) + 0.4 * np.sin(2 * np.pi * 2 * f * seg)) * env_b * 0.5
        for q in range(8):
            h = int((k * bar + q * beat / 2) * SR)
            if h + 1500 < n:
                noise = np.random.RandomState(q + k).randn(1500) * np.exp(-np.arange(1500) / 220)
                music[h:h + 1500] += noise * (0.05 if q % 2 else 0.09)
    # утишение музыки под голосом
    ve = np.convolve(np.abs(voice), np.ones(SR // 8) / (SR // 8), mode="same")
    duck = 1 - 0.55 * np.clip(ve * 18, 0, 1)
    music = music * duck * 0.38
    fade = np.ones(n, np.float32)
    fn = int(1.2 * SR); fade[-fn:] = np.linspace(1, 0, fn)
    mix = (voice * 1.0 + sfx + music) * fade
    mix /= max(1e-6, np.max(np.abs(mix))) * 1.12
    pcm = (mix * 32767).astype(np.int16)
    with wave.open(f"{work}/mix.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    T = {k: S[k] for k in ("id", "theme", "series", "hook", "end", "chars")}
    T.update(lines=lines, duration=round(duration, 3), intro=INTRO, outro=OUTRO)
    json.dump(T, open(f"{work}/timeline.json", "w"), ensure_ascii=False)
    print(f"{S['id']}: {duration:.1f} s, {len(lines)} реплик")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
