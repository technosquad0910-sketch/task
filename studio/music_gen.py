"""Генерирует бесшовную весёлую детскую музыкальную петлю (щипковые арпеджио + бас + шейкер). argv: out.wav"""
import sys, numpy as np, wave
SR, BPM = 44100, 112
beat = 60 / BPM
rng = np.random.default_rng(7)

def pluck(freq, dur, decay=0.996):
    n = int(SR * dur); p = int(SR / freq)
    buf = rng.uniform(-1, 1, p); out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = decay * 0.5 * (buf[i % p] + buf[(i + 1) % p])
    return out * np.exp(-np.arange(n) / (SR * dur * 0.6))

def note(m): return 440 * 2 ** ((m - 69) / 12)
chords = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]  # C G Am F
bars = 8
total = int(SR * beat * 4 * bars)
mix = np.zeros(total + SR * 2)
pattern = [0, 2, 1, 3, 2, 1, 3, 2]
for b in range(bars):
    ch = chords[b % 4]
    for k in range(8):
        t = int(SR * (b * 4 + k * 0.5) * beat)
        s = pluck(note(ch[pattern[k]] + 12), beat * 1.5) * 0.35
        mix[t:t + len(s)] += s
    for k in (0, 2):
        t = int(SR * (b * 4 + k) * beat); d = beat * 1.8; n = int(SR * d)
        tt = np.arange(n) / SR
        bass = np.sin(2 * np.pi * note(ch[0] - 24) * tt) * np.exp(-tt * 3) * 0.45
        mix[t:t + n] += bass
    for k in range(8):
        t = int(SR * (b * 4 + k * 0.5 + 0.25) * beat); n = int(SR * 0.05)
        mix[t:t + n] += rng.uniform(-1, 1, n) * np.exp(-np.arange(n) / (SR * 0.01)) * 0.08
tail = mix[total:]; mix = mix[:total]; mix[:len(tail)] += tail  # бесшовная петля
mix = np.tanh(mix * 1.2); mix /= np.abs(mix).max() * 1.1
st = np.stack([mix, np.roll(mix, int(SR * 0.012))], 1)
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype(np.int16).tobytes())
print("ok", total / SR, "s")
