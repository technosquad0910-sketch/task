#!/usr/bin/env python3
"""Original backing music (ukulele, bass, kick/clap, bell melody) + final mix + lip-sync envelope.
Usage: python music_mix.py WORKDIR      (needs WORKDIR/vocal.wav and timing.json from voice.py)
-> WORKDIR/song.wav (final audio) and adds 'mouth' (30 fps) to timing.json."""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import fftconvolve

SR = 24000
NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
hz = lambda n: 440 * 2 ** ((NOTE[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)
CH = {'C': ['C3', 'E3', 'G3'], 'F': ['F3', 'A3', 'C4'], 'G': ['G3', 'B3', 'D4'], 'Am': ['A3', 'C4', 'E4']}
PROG = ['C', 'G', 'C', 'G', 'F', 'C', 'G', 'C']               # 2 bars per lyric line
# bell melody motifs (one per line, 8 beats): (note, beats)
MOTIFS = [[('E5', 1), ('G5', 1), ('A5', .5), ('G5', .5), ('E5', .5), ('D5', .5), ('C5', 2), ('-', 2)],
          [('D5', .5), ('E5', .5), ('F5', .5), ('E5', .5), ('D5', 1), ('E5', 1), ('G5', 2), ('-', 2)],
          [('E5', 1), ('G5', 1), ('A5', .5), ('G5', .5), ('E5', 1), ('C5', 2), ('-', 2)],
          [('D5', .5), ('D5', .5), ('E5', 1), ('F5', .5), ('E5', .5), ('D5', 1), ('C5', 2), ('-', 2)]]

def env(n, a, d): t = np.arange(n) / SR; return np.minimum(1, t / a) * np.exp(-t / d)
def add(buf, x, t, g):
    i = int(t * SR); j = min(len(buf), i + len(x))
    if 0 <= i < len(buf): buf[i:j] += x[:j - i] * g
def pluck(f, dur):
    n = int(dur * SR); p = int(SR / f); buf = np.random.RandomState(int(f)).uniform(-1, 1, p) * 0.5; out = np.zeros(n)
    for i in range(n): out[i] = buf[i % p]; buf[i % p] = 0.5 * (buf[i % p] + buf[(i + 1) % p]) * 0.996
    return out
def bell(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 6) + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 10)) * env(n, 0.002, 0.55)
def bass(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * env(n, 0.01, 0.5) * np.minimum(1, (n - np.arange(n)) / (0.02 * SR))
def kick():
    n = int(0.25 * SR); t = np.arange(n) / SR; f = 120 * np.exp(-t * 18) + 45
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.12)
def noise(dur, d):
    n = int(dur * SR); x = np.diff(np.concatenate([[0], np.random.RandomState(7).uniform(-1, 1, n)])); return x * env(n, 0.001, d)

def backing(T):
    beat = T['beat']; nlines = len(T['lines']); N = int(T['duration'] * SR)
    bars = 2 + nlines * 2 + 2
    chords = ['C', 'G'] + [PROG[i % 8] for i in range(nlines * 2)] + ['C', 'C']
    uk = np.zeros(N); bs = np.zeros(N); dr = np.zeros(N); bl = np.zeros(N); cache = {}
    for b in range(bars):
        ch = chords[b] if b < len(chords) else 'C'; t0 = b * 4 * beat
        for k, bt in enumerate([0, 1, 1.5, 2.5, 3, 3.5]):
            for si, n in enumerate(CH[ch]):
                if n not in cache: cache[n] = pluck(hz(n[:-1] + str(int(n[-1]) + 1)), 1.2)
                add(uk, cache[n], t0 + bt * beat + si * 0.012, 0.22 if k == 0 else 0.15)
        r = CH[ch][0][:-1] + '2'
        add(bs, bass(hz(r), beat * 1.8), t0, 0.5); add(bs, bass(hz(r), beat * 1.8), t0 + 2 * beat, 0.45)
        if b >= 1:
            for k in range(4):
                add(dr, kick(), t0 + k * beat, 0.55 if k % 2 == 0 else 0.3)
                add(dr, noise(0.12, 0.03), t0 + (k + 0.5) * beat, 0.08)
                if k % 2: add(dr, noise(0.25, 0.08), t0 + k * beat, 0.22)
    for i, n in enumerate(['C5', 'E5', 'G5', 'C6', 'G5', 'E5', 'G5', 'C6']): add(bl, bell(hz(n), 1.2), i * beat, 0.16)  # intro jingle
    t = T['introBeats'] * beat
    for li in range(nlines):
        for n, bts in MOTIFS[li % 4]:
            if n != '-': add(bl, bell(hz(n), 1.0), t, 0.10)
            t += bts * beat
    for i, n in enumerate(['G5', 'E5', 'C5', 'E5', 'G5', 'C6']): add(bl, bell(hz(n), 1.2), t + i * beat * 0.5, 0.14)  # outro
    m = uk + bs + dr + bl
    return m / np.abs(m).max()

def main(work):
    work = Path(work); T = json.loads((work / 'timing.json').read_text(encoding='utf-8'))
    voc, _ = sf.read(work / 'vocal.wav'); B = backing(T)
    n = min(len(voc), len(B)); voc, B = voc[:n], B[:n]
    k = int(0.05 * SR); e = np.sqrt(np.convolve(voc ** 2, np.ones(k) / k, 'same'))
    act = np.convolve((e > 0.02).astype(float), np.ones(int(0.25 * SR)) / int(0.25 * SR), 'same')
    duck = 1 - 0.4 * np.clip(act * 1.5, 0, 1)                       # music dips under Lulu's voice
    ir_n = int(1.2 * SR); t = np.arange(ir_n) / SR; ir = np.random.RandomState(3).normal(0, 1, ir_n) * np.exp(-t * 4.5); ir[0] = 0
    r = fftconvolve(voc, ir)[:n]; r = r / (np.abs(r).max() + 1e-9) * np.abs(voc).max()
    V = voc + 0.12 * r; V /= np.abs(V).max()
    mix = np.tanh((0.55 * B * duck + 0.85 * V) * 1.1) * 0.89
    sf.write(work / 'song.wav', np.stack([mix, mix], 1), SR)
    hop = SR // 30; nf = int(T['duration'] * 30)
    def mouth(v):
        rms = np.array([np.sqrt(np.mean(v[i * hop:(i + 1) * hop] ** 2)) if i * hop < len(v) else 0 for i in range(nf)])
        if not (rms > 0).any(): return [0.0] * nf
        m = np.clip(rms / np.percentile(rms[rms > 1e-4], 95), 0, 1); m[rms < 0.004] = 0; m = np.convolve(m, [0.25, 0.5, 0.25], 'same')
        return [round(float(x), 3) for x in m]
    T['mouths'] = {}
    for who in T.get('speakers', []):
        f = work / f'vocal_{who}.wav'
        if f.exists(): T['mouths'][who] = mouth(sf.read(f)[0])
    T['mouth'] = T['mouths'].get('lulu') or mouth(voc); T['fps'] = 30
    (work / 'timing.json').write_text(json.dumps(T), encoding='utf-8')
    print(f'song.wav ({n / SR:.1f}s) + lip-sync envelope ({nf} frames)')

if __name__ == '__main__':
    main(sys.argv[1])
