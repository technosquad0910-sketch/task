"""Генерирует бесшовную хип-хоп петлю (бочка, клэп, хэты, 808-бас, синт-аккорды), без авторских прав. argv: out.wav"""
import sys, wave
import numpy as np

SR, BPM = 44100, 92
beat = 60 / BPM
bars = 8
total = int(SR * beat * 4 * bars)
mix = np.zeros(total + SR * 2)
rng = np.random.default_rng(3)


def add(sig, t, gain=1.0):
    i = int(t * SR)
    mix[i:i + len(sig)] += sig * gain


def kick():
    n = int(SR * 0.45); tt = np.arange(n) / SR
    f = 120 * np.exp(-tt * 25) + 45
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 7)


def clap():
    n = int(SR * 0.25); tt = np.arange(n) / SR
    env = np.exp(-tt * 18) * (1 + 0.6 * (np.sin(2 * np.pi * 90 * tt) > 0))
    return rng.uniform(-1, 1, n) * env


def hat(open_=False):
    n = int(SR * (0.18 if open_ else 0.05)); tt = np.arange(n) / SR
    s = rng.uniform(-1, 1, n); s = np.diff(np.concatenate([[0], s]))  # «яркий» шум
    return s * np.exp(-tt * (18 if open_ else 70))


def bass(freq, dur):
    n = int(SR * dur); tt = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * tt) + 0.3 * np.sin(4 * np.pi * freq * tt)
    return np.tanh(1.8 * s) * np.minimum(1, tt * 80) * np.exp(-tt * 1.2)


def chord(freqs, dur):
    n = int(SR * dur); tt = np.arange(n) / SR
    s = sum(np.sign(np.sin(2 * np.pi * f * tt)) * 0.3 + np.sin(2 * np.pi * f * 1.005 * tt) for f in freqs)
    lp = np.convolve(s, np.ones(24) / 24, mode="same")  # смягчаем
    return lp * np.exp(-tt * 1.5) / len(freqs)


def hz(m): return 440 * 2 ** ((m - 69) / 12)

prog = [(57, [69, 72, 76]), (53, [65, 69, 72]), (48, [64, 67, 72]), (55, [62, 67, 71])]  # Am F C G
for b in range(bars):
    root, ch = prog[b % 4]
    t0 = b * 4 * beat
    for k in (0, 1.5, 2.75): add(kick(), t0 + k * beat, 0.9)
    for k in (1, 3): add(clap(), t0 + k * beat, 0.45)
    for k in range(8):
        add(hat(open_=(k == 7)), t0 + k * 0.5 * beat, 0.18 if k % 2 else 0.25)
    if b % 2 == 1:
        add(hat(), t0 + 3.75 * beat, 0.15); add(hat(), t0 + 3.875 * beat, 0.12)
    add(bass(hz(root - 24), beat * 1.4), t0, 0.55)
    add(bass(hz(root - 24), beat * 0.9), t0 + 2.5 * beat, 0.45)
    add(chord([hz(m) for m in ch], beat * 3.5), t0, 0.22)

tail = mix[total:]; mix = mix[:total]; mix[:len(tail)] += tail  # бесшовная петля
mix = np.tanh(mix * 1.3); mix /= np.abs(mix).max() * 1.12
st = np.stack([mix, np.roll(mix, int(SR * 0.008))], 1)
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype(np.int16).tobytes())
print("ok", round(total / SR, 1), "s")
