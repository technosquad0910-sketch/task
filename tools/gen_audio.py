#!/usr/bin/env python3
"""Procedural audio generator for Legends of Eternity.

Everything here is synthesized from scratch with numpy: oscillators (polyBLEP
saw/square, sine, FM), noise, ADSR envelopes, a chunk-vectorized one-pole
lowpass (time-varying cutoff), RBJ biquads applied in the frequency domain,
Karplus-Strong plucks, feedback delay and a synthetic convolution reverb.

Outputs OGG Vorbis files to assets/audio (falls back to Opus-in-OGG or MP3 if
libvorbis is unavailable). Deterministic: all randomness uses fixed seeds.

Usage: python3 tools/gen_audio.py [--only name1,name2]
"""
import os
import sys
import wave
import zlib
import shutil
import tempfile
import subprocess
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets", "audio")
TAU = 2.0 * np.pi


# ----------------------------------------------------------------------------
# DSP primitives
# ----------------------------------------------------------------------------
def rng_for(name):
    return np.random.default_rng(zlib.crc32(name.encode()) & 0xFFFFFFFF)


def tvec(dur):
    return np.arange(int(round(dur * SR))) / SR


def ns(dur):
    return int(round(dur * SR))


def phase_from_freq(freq, n=None):
    """Integrate a (possibly time-varying) frequency into phase in cycles."""
    f = np.asarray(freq, dtype=float)
    if f.ndim == 0:
        return f * np.arange(n) / SR
    return np.cumsum(f) / SR


def _polyblep(t, dt):
    out = np.zeros_like(t)
    m = t < dt
    x = t[m] / dt[m]
    out[m] = x + x - x * x - 1.0
    m2 = t > 1.0 - dt
    x = (t[m2] - 1.0) / dt[m2]
    out[m2] = x * x + x + x + 1.0
    return out


def saw(freq, n, ph0=0.0):
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    ph = (phase_from_freq(f) + ph0) % 1.0
    dt = np.clip(np.abs(f) / SR, 1e-6, 0.5)
    return 2.0 * ph - 1.0 - _polyblep(ph, dt)


def square(freq, n, ph0=0.0, pw=0.5):
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    ph = (phase_from_freq(f) + ph0) % 1.0
    dt = np.clip(np.abs(f) / SR, 1e-6, 0.5)
    sq = np.where(ph < pw, 1.0, -1.0)
    sq = sq + _polyblep(ph, dt) - _polyblep((ph + 1.0 - pw) % 1.0, dt)
    return sq


def sine(freq, n, ph0=0.0):
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    return np.sin(TAU * (phase_from_freq(f) + ph0))


def tri(freq, n, ph0=0.0):
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    ph = (phase_from_freq(f) + ph0) % 1.0
    return 4.0 * np.abs(ph - 0.5) - 1.0


def onepole_lp(x, fc, chunk=64):
    """One-pole lowpass y[n] = a*y[n-1] + (1-a)*x[n] with time-varying cutoff.

    Vectorized by solving each 64-sample chunk in closed form (cutoff held
    constant per chunk) and carrying the state across chunks.
    """
    x = np.asarray(x, dtype=float)
    n = len(x)
    if n == 0:
        return x.copy()
    fc = np.broadcast_to(np.asarray(fc, float), (n,))
    L = chunk
    nc = (n + L - 1) // L
    pad = nc * L - n
    xp = np.concatenate([x, np.zeros(pad)]).reshape(nc, L)
    fcp = np.concatenate([fc, np.full(pad, fc[-1])]).reshape(nc, L).mean(axis=1)
    a = np.exp(-TAU * np.clip(fcp, 1.0, 0.45 * SR) / SR)
    a = np.clip(a, 0.03, 0.999999)
    k = np.arange(L)
    apow = a[:, None] ** k[None, :]
    inv = a[:, None] ** (-k[None, :].astype(float))
    X = xp * (1.0 - a)[:, None]
    zs = apow * np.cumsum(X * inv, axis=1)
    aL = a ** L
    ends = zs[:, -1]
    prev = np.empty(nc)
    yp = 0.0
    for c in range(nc):
        prev[c] = yp
        yp = ends[c] + aL[c] * yp
    y = zs + (apow * a[:, None]) * prev[:, None]
    return y.reshape(-1)[:n]


def lp(x, fc, poles=2):
    for _ in range(poles):
        x = onepole_lp(x, fc)
    return x


def hp(x, fc, poles=1):
    for _ in range(poles):
        x = x - onepole_lp(x, fc)
    return x


def bp(x, lo, hi, poles=2):
    return lp(hp(x, lo, poles), hi, poles)


def biquad(x, kind, f0, q=0.707, gain_db=0.0):
    """RBJ cookbook biquad, applied exactly via its frequency response (FFT)."""
    x = np.asarray(x, float)
    w0 = TAU * f0 / SR
    cs, sn = np.cos(w0), np.sin(w0)
    alpha = sn / (2 * q)
    A = 10 ** (gain_db / 40)
    if kind == "lowpass":
        b = [(1 - cs) / 2, 1 - cs, (1 - cs) / 2]
        a = [1 + alpha, -2 * cs, 1 - alpha]
    elif kind == "highpass":
        b = [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2]
        a = [1 + alpha, -2 * cs, 1 - alpha]
    elif kind == "bandpass":
        b = [alpha, 0, -alpha]
        a = [1 + alpha, -2 * cs, 1 - alpha]
    elif kind == "peak":
        b = [1 + alpha * A, -2 * cs, 1 - alpha * A]
        a = [1 + alpha / A, -2 * cs, 1 - alpha / A]
    else:
        raise ValueError(kind)
    n = len(x)
    N = 1 << int(np.ceil(np.log2(n + SR // 2)))
    z = np.exp(-1j * np.linspace(0, np.pi, N // 2 + 1))
    H = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.fft.irfft(np.fft.rfft(x, N) * H, N)[:n]


def fftconv(x, h):
    n = len(x) + len(h) - 1
    N = 1 << int(np.ceil(np.log2(n)))
    return np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(h, N), N)[:n]


def adsr(n, a=0.01, d=0.1, s=0.7, r=0.1, sustain_time=None):
    """ADSR envelope of n samples; release begins at n - r."""
    rs = ns(r)
    hold = max(n - rs, 1)
    as_, ds = ns(a), ns(d)
    env = np.empty(n)
    gate = np.ones(hold) * s
    i = np.arange(hold)
    if as_ > 0:
        m = i < as_
        gate[m] = i[m] / as_
    m = (i >= as_) & (i < as_ + ds)
    if ds > 0:
        gate[m] = 1.0 - (1.0 - s) * (i[m] - as_) / ds
    env[:hold] = gate[:hold] if hold <= n else gate[:n]
    last = gate[-1] if hold > 0 else 0.0
    if n > hold:
        env[hold:] = last * np.linspace(1, 0, n - hold) ** 2
    return env


def expdec(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


def fade(x, fin=0.003, fout=0.02):
    x = x.copy()
    a, b = ns(fin), ns(fout)
    if a > 0:
        x[:a] *= np.linspace(0, 1, a)
    if b > 0:
        x[-b:] *= np.linspace(1, 0, b) ** 2
    return x


def normalize(x, db=-3.0):
    peak = np.max(np.abs(x))
    if peak < 1e-9:
        return x
    return x * (10 ** (db / 20) / peak)


def mix(*parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[: len(p)] += p
    return out


def place(buf, sig, t):
    i = ns(t)
    if i >= len(buf):
        return
    m = min(len(sig), len(buf) - i)
    buf[i:i + m] += sig[:m]


def make_ir(dur, rng, damp=4000.0, stereo=False, predelay=0.012):
    n = ns(dur)
    t = np.arange(n) / SR
    chans = []
    for _ in range(2 if stereo else 1):
        nz = rng.standard_normal(n) * np.exp(-6.9 * t / dur)
        # darker as it decays
        nz = onepole_lp(nz, damp * np.exp(-2.0 * t / dur) + 300)
        ir = np.zeros(n + ns(predelay))
        ir[ns(predelay):] = nz
        ir[0] = 0.0
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-12
        chans.append(ir)
    return chans if stereo else chans[0]


def reverb(x, rng, dur=1.2, wet=0.25, damp=4000.0):
    ir = make_ir(dur, rng, damp)
    w = fftconv(x, ir)
    out = np.zeros(len(w))
    out[: len(x)] += x * (1 - wet * 0.5)
    out += w * wet
    return out


def delay(x, time, fb=0.35, wet=0.3, tone=3000.0, total=None):
    """Feedback delay, vectorized by processing in blocks of the delay length."""
    D = max(ns(time), 1)
    n = total or len(x) + D * 6
    xi = np.zeros(n)
    xi[: len(x)] = x
    y = np.zeros(n)
    for s in range(0, n, D):
        e = min(s + D, n)
        prev = y[s - D:e - D] if s >= D else np.zeros(e - s)
        y[s:e] = xi[s:e] + fb * prev
    wetsig = np.zeros(n)
    wetsig[D:] = y[:-D]
    wetsig = onepole_lp(wetsig, tone)
    return xi + wet * wetsig


def karplus(freq, dur, rng, decay=0.996, bright=0.5):
    n = ns(dur)
    D = max(int(SR / freq), 2)
    # index 0 is a leading zero so that y[i-D-1] is defined for the first block
    y = np.zeros(n + 1)
    burst = rng.uniform(-1, 1, D)
    burst = bright * burst + (1 - bright) * np.convolve(burst, [0.5, 0.5], "same")
    y[1:D + 1] = burst
    # y[i] = decay * 0.5*(y[i-D] + y[i-D-1]) for i > D, computed in blocks of D
    for s in range(D + 1, n + 1, D):
        e = min(s + D, n + 1)
        y[s:e] = decay * 0.5 * (y[s - D:e - D] + y[s - D - 1:e - D - 1])
    return y[1:]


def bell(freq, dur, ratios=(1, 2.0, 2.76, 5.4, 8.93), decays=(1.0, 0.6, 0.45, 0.25, 0.15),
         amps=(1, 0.5, 0.4, 0.25, 0.15)):
    n = ns(dur)
    out = np.zeros(n)
    for r, d, a in zip(ratios, decays, amps):
        f = freq * r
        if f > SR * 0.45:
            continue
        out += a * sine(f, n) * expdec(n, d * dur * 0.5)
    att = np.minimum(np.arange(n) / ns(0.002), 1.0)
    return out * att


def noise(n, rng):
    return rng.standard_normal(n)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


NOTE_IDX = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6,
            "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def nm(name):
    """'C#5' -> midi number"""
    p, o = (name[:2], name[2:]) if len(name) > 2 and name[1] in "#b" else (name[:1], name[1:])
    return 12 * (int(o) + 1) + NOTE_IDX[p]


# ----------------------------------------------------------------------------
# Shared synth voices
# ----------------------------------------------------------------------------
def v_brass(freq, dur, rng, bright=1.0, rel=0.12):
    n = ns(dur + rel)
    det = [-0.11, -0.04, 0.04, 0.12]
    sig = np.zeros(n)
    t = np.arange(n) / SR
    vib = 1 + 0.004 * np.sin(TAU * 5.2 * t) * np.minimum(t / 0.4, 1)
    for d in det:
        sig += saw(freq * 2 ** (d / 12) * vib, n, rng.uniform())
    sig /= len(det)
    env = adsr(n, a=0.04, d=0.2, s=0.8, r=rel)
    fenv = adsr(n, a=0.07, d=0.35, s=0.55, r=rel)
    fc = freq * 1.2 + (900 + 2600 * bright) * fenv
    return lp(sig, fc, 2) * env


def v_pad(freqs, dur, rng, att=0.9, rel=1.6, cutoff=1300.0):
    n = ns(dur + rel)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for f in freqs:
        for d in (-0.09, 0.0, 0.1):
            sig += saw(f * 2 ** (d / 12), n, rng.uniform())
        sig += 0.4 * sine(f * 0.5, n)
    sig /= (len(freqs) * 3.4)
    lfo = 0.5 + 0.5 * np.sin(TAU * 0.13 * t + rng.uniform(0, TAU))
    sig = lp(sig, cutoff * (0.7 + 0.6 * lfo), 2)
    return sig * adsr(n, a=att, d=0.5, s=0.85, r=rel)


def v_pluck(freq, dur, rng, bright=3500.0):
    n = ns(dur + 0.25)
    sig = 0.6 * saw(freq, n, rng.uniform()) + 0.4 * square(freq * 1.002, n, rng.uniform(), 0.3)
    fc = 250 + bright * expdec(n, 0.12)
    sig = lp(sig, fc, 2)
    return sig * expdec(n, 0.35) * adsr(n, a=0.003, d=0.05, s=1.0, r=0.2)


def v_flute(freq, dur, rng, rel=0.18):
    n = ns(dur + rel)
    t = np.arange(n) / SR
    vib_amt = 0.006 * np.clip((t - 0.25) / 0.4, 0, 1)
    f = freq * (1 + vib_amt * np.sin(TAU * 5.0 * t))
    sig = sine(f, n) + 0.22 * sine(2 * f, n) + 0.08 * tri(3 * f, n)
    breath = bp(noise(n, rng), freq * 0.8, freq * 3.0, 1) * 0.05
    env = adsr(n, a=0.07, d=0.15, s=0.8, r=rel)
    return (sig + breath) * env


def v_bass(freq, dur, rng, bright=1.0):
    n = ns(dur + 0.04)
    sig = 0.7 * saw(freq, n, rng.uniform()) + 0.5 * square(freq * 0.5, n, rng.uniform())
    fc = 160 + (600 + 900 * bright) * expdec(n, 0.09)
    sig = lp(sig, fc, 2)
    return np.tanh(1.6 * sig) * adsr(n, a=0.004, d=0.1, s=0.75, r=0.04)


def v_softbass(freq, dur, rng):
    n = ns(dur + 0.4)
    sig = sine(freq, n) + 0.25 * tri(freq * 2, n) + 0.12 * saw(freq, n, rng.uniform())
    sig = lp(sig, 700, 1)
    return sig * adsr(n, a=0.05, d=0.3, s=0.7, r=0.4)


def d_kick(rng, punch=1.0, dur=0.45):
    n = ns(dur)
    f = 45 + 110 * expdec(n, 0.03 * punch)
    body = sine(f, n) * expdec(n, 0.16)
    click = lp(noise(n, rng), 3500, 1) * expdec(n, 0.004) * 0.5
    return np.tanh(1.5 * (body + click))


def d_snare(rng, dur=0.3):
    n = ns(dur)
    tone = (sine(185 * (1 + 0.3 * expdec(n, 0.01)), n) * 0.6 + sine(330, n) * 0.25) * expdec(n, 0.05)
    nz = bp(noise(n, rng), 1200, 7500, 1) * expdec(n, 0.09)
    return tone + 0.8 * nz


def d_hat(rng, open_=False):
    n = ns(0.35 if open_ else 0.08)
    nz = hp(noise(n, rng), 7000, 2)
    metal = sum(square(f, n) for f in (3150, 4370, 5210, 6930)) * 0.1
    sig = hp(nz + metal, 6000, 1)
    return sig * expdec(n, 0.11 if open_ else 0.018)


def d_shaker(rng):
    n = ns(0.12)
    sig = hp(noise(n, rng), 5000, 2)
    env = np.minimum(np.arange(n) / ns(0.015), 1) * expdec(n, 0.03)
    return sig * env


def d_tom(freq, rng, dur=0.5):
    n = ns(dur)
    f = freq * (1 + 0.6 * expdec(n, 0.04))
    return (sine(f, n) + 0.2 * lp(noise(n, rng), 900, 1)) * expdec(n, 0.18)


def d_crash(rng, dur=2.2):
    n = ns(dur)
    sig = hp(noise(n, rng), 3500, 2)
    sig += 0.3 * sum(sine(f, n) for f in (3611, 4987, 6203, 7402))
    return lp(sig, 11000, 1) * expdec(n, 0.6)


def d_timpani(freq, rng, dur=1.4):
    n = ns(dur)
    sig = (sine(freq, n) + 0.5 * sine(freq * 1.5, n) * expdec(n, 0.3) + 0.3 * sine(freq * 1.98, n) * expdec(n, 0.2))
    sig = sig * expdec(n, 0.45)
    hit = lp(noise(n, rng), 1200, 2) * expdec(n, 0.02)
    return sig + 0.6 * hit


# ----------------------------------------------------------------------------
# Sound effects
# ----------------------------------------------------------------------------
def whoosh(rng, dur, f_lo, f_hi, curve=None, q=1.6):
    n = ns(dur)
    t = np.linspace(0, 1, n)
    if curve is None:
        curve = np.sin(np.pi * t) ** 2
    fc = f_lo + (f_hi - f_lo) * curve
    nz = noise(n, rng)
    sig = lp(hp(nz, fc / q, 2), fc * q, 2)
    return sig * curve


def sfx_sword_swing(rng):
    dur = 0.42
    n = ns(dur)
    t = np.linspace(0, 1, n)
    env = (t / 0.45) ** 2 * (t < 0.45) + np.exp(-(t - 0.45) * 9) * (t >= 0.45)
    w = whoosh(rng, dur, 500, 4200, env, 1.4)
    ring = sum(a * sine(f, n) for f, a in ((2150, 0.3), (3340, 0.2), (5120, 0.1)))
    ring *= np.clip((t - 0.3) * 8, 0, 1) * np.exp(-np.clip(t - 0.3, 0, 1) * 9) * 0.12
    return w + ring


def sfx_hit_flesh(rng):
    n = ns(0.32)
    thump = sine(55 + 110 * expdec(n, 0.02), n) * expdec(n, 0.07)
    smack = bp(noise(n, rng), 400, 2500, 1) * expdec(n, 0.03)
    crunch = lp(noise(n, rng) * (rng.uniform(size=n) > 0.85), 3000, 1) * expdec(n, 0.05) * 0.6
    return np.tanh(2.0 * (thump + 0.7 * smack + crunch))


def sfx_hit_metal(rng):
    dur = 1.0
    n = ns(dur)
    partials = [(523, 1.0, 0.35), (1237, 0.7, 0.28), (1811, 0.55, 0.22), (2543, 0.45, 0.16),
                (3391, 0.35, 0.12), (4687, 0.25, 0.08), (6100, 0.15, 0.05)]
    ring = sum(a * sine(f * (1 + 0.002 * rng.standard_normal()), n) * expdec(n, d)
               for f, a, d in partials)
    click = hp(noise(n, rng), 2000, 2) * expdec(n, 0.008) * 2.0
    thud = sine(150 + 80 * expdec(n, 0.01), n) * expdec(n, 0.05)
    return reverb(ring * 0.5 + click + 0.6 * thud, rng, 0.6, 0.15)[:n]


def sfx_arrow_shot(rng):
    dur = 0.55
    n = ns(dur)
    twang = karplus(110, dur, rng, decay=0.993, bright=0.8)
    twang = lp(twang, 2500, 1) * 1.2
    t = np.linspace(0, 1, n)
    cur = np.clip(t / 0.08, 0, 1) * np.exp(-np.clip(t - 0.08, 0, 1) * 7)
    w = whoosh(rng, dur, 1500, 6000, cur, 1.3)
    return twang + 0.8 * w


def sfx_gun_shot(rng):
    dur = 0.85
    n = ns(dur)
    crack = hp(noise(n, rng), 1200, 1) * expdec(n, 0.012) * 2.0
    boom = sine(50 + 140 * expdec(n, 0.015), n) * expdec(n, 0.12) * 1.3
    body = lp(noise(n, rng), 1600 * expdec(n, 0.08) + 150, 2) * expdec(n, 0.18) * 1.5
    s = np.tanh(2.5 * (crack + boom + body))
    return reverb(s, rng, 0.9, 0.2, 3000)[:n]


def sfx_magic_cast(rng):
    dur = 1.1
    n = ns(dur)
    t = np.arange(n) / SR
    rise = 1 + 1.0 * (t / dur) ** 1.5
    tone = np.zeros(n)
    for base in (392.0, 587.3, 784.0):
        for d in (-0.15, 0.15):
            tone += sine(base * rise * 2 ** (d / 12), n)
    tone *= adsr(n, a=0.35, d=0.2, s=0.8, r=0.4) * 0.15
    swell = bp(noise(n, rng), 800 * rise, 3000 * rise, 1) * np.sin(np.pi * t / dur) * 0.5
    sparkle = np.zeros(n)
    for _ in range(14):
        st = rng.uniform(0.1, dur - 0.2)
        place(sparkle, bell(rng.uniform(2000, 5000), 0.25) * 0.15, st)
    return reverb(tone + swell + sparkle, rng, 1.0, 0.3)[:n]


def sfx_magic_bolt(rng):
    dur = 0.55
    n = ns(dur)
    t = np.arange(n) / SR
    f = 380 + 900 * expdec(n, 0.12)
    mod = sine(f * 2.01, n) * 2.5 * expdec(n, 0.2)
    car = np.sin(TAU * phase_from_freq(f) + mod)
    zap = bp(noise(n, rng), 1500, 6000, 1) * expdec(n, 0.06) * 0.6
    wob = 1 + 0.3 * np.sin(TAU * 28 * t)
    return (car * wob * adsr(n, 0.005, 0.1, 0.6, 0.2) + zap)


def _explosion(rng, dur, sub=55, tail=0.5, crackles=30):
    n = ns(dur)
    t = np.arange(n) / SR
    nz = noise(n, rng)
    body = lp(nz, 200 + 3800 * expdec(n, tail * 0.25), 2) * expdec(n, tail) * 2.0
    boom = sine(sub * 0.6 + sub * 2 * expdec(n, 0.06), n) * expdec(n, tail * 0.7) * 1.4
    attack = hp(noise(n, rng), 1500, 1) * expdec(n, 0.01) * 1.5
    cr = np.zeros(n)
    for _ in range(crackles):
        st = rng.uniform(0.02, dur * 0.7)
        m = ns(rng.uniform(0.005, 0.02))
        place(cr, hp(noise(m, rng), 2000, 1) * expdec(m, 0.004) * rng.uniform(0.2, 0.7)
              * np.exp(-st / (dur * 0.4)), st)
    s = np.tanh(1.8 * (body + boom + attack + cr))
    return s


def sfx_explosion(rng):
    dur = 1.5
    s = _explosion(rng, dur, 55, 0.35, 30)
    return reverb(s, rng, 1.2, 0.25, 2500)[:ns(dur)]


def sfx_big_explosion(rng):
    dur = 2.5
    n = ns(dur)
    s = _explosion(rng, dur, 40, 0.7, 70)
    sub = sine(28 + 40 * expdec(n, 0.2), n) * expdec(n, 0.8) * 0.9
    second = np.zeros(n)
    place(second, _explosion(rng, 1.5, 70, 0.3, 20) * 0.5, 0.18)
    s = np.tanh(1.3 * (s + sub + second))
    return reverb(s, rng, 2.0, 0.3, 2000)[:n]


def sfx_heal(rng):
    dur = 1.4
    n = ns(dur)
    out = np.zeros(n)
    notes = ["C6", "E6", "G6", "C7", "E7"]
    for i, nn in enumerate(notes):
        place(out, bell(mtof(nm(nn)), 0.9, decays=(1.2, 0.7, 0.5, 0.3, 0.2)) * 0.35, i * 0.09)
    t = np.arange(n) / SR
    pad = sum(sine(mtof(nm(x)), n) for x in ("C5", "G5", "E6")) * 0.08
    pad *= np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    shimmer = hp(noise(n, rng), 6000, 2) * np.sin(np.pi * t / dur) * 0.12
    return reverb(out + pad + shimmer, rng, 1.2, 0.35)[:n]


def sfx_shield(rng):
    dur = 0.95
    n = ns(dur)
    t = np.arange(n) / SR
    trem = 1 + 0.35 * np.sin(TAU * 11 * t)
    f0 = 220 * (1 + 0.25 * (1 - expdec(n, 0.08)))
    tone = sum(a * saw(f0 * r, n, rng.uniform()) for r, a in ((1, 0.5), (1.5, 0.35), (2.0, 0.3), (3.01, 0.15)))
    tone = lp(tone, 600 + 2500 * expdec(n, 0.25), 2) * trem
    env = adsr(n, a=0.03, d=0.2, s=0.6, r=0.45)
    whoom = whoosh(rng, dur, 300, 2500, np.sin(np.pi * np.linspace(0, 1, n)) ** 3, 1.5) * 0.5
    ping = bell(1320, 0.8) * 0.3
    return reverb(tone * env + whoom + mix(ping, np.zeros(n))[:n], rng, 0.8, 0.25)[:n]


def sfx_frost(rng):
    dur = 1.1
    n = ns(dur)
    t = np.arange(n) / SR
    hiss = hp(noise(n, rng), 5000, 2) * (np.minimum(t / 0.05, 1) * expdec(n, 0.35)) * 0.5
    crack = np.zeros(n)
    for _ in range(6):
        st = rng.uniform(0.0, 0.25)
        m = ns(0.03)
        place(crack, hp(noise(m, rng), 2500, 1) * expdec(m, 0.006), st)
    tinks = np.zeros(n)
    for _ in range(22):
        st = rng.uniform(0.02, 0.8)
        place(tinks, bell(rng.uniform(2500, 7000), 0.35, ratios=(1, 2.3, 3.9), decays=(1, .5, .3),
                          amps=(1, .3, .15)) * rng.uniform(0.08, 0.2), st)
    return reverb(hiss + crack * 0.8 + tinks, rng, 1.0, 0.3, 7000)[:n]


def sfx_lightning(rng):
    dur = 1.6
    n = ns(dur)
    t = np.arange(n) / SR
    gate = (rng.uniform(size=n) > 0.6).astype(float)
    gate = onepole_lp(gate, 800)
    crackle = hp(noise(n, rng), 1500, 1) * gate * expdec(n, 0.12) * 2.5
    strike = hp(noise(n, rng), 600, 1) * expdec(n, 0.02) * 2.0
    buzz = saw(60 + 20 * np.sin(TAU * 7 * t), n) * expdec(n, 0.25) * 0.3
    rumble = lp(noise(n, rng), 160, 3) * np.minimum(t / 0.15, 1) * expdec(n, 0.6) * 6.0
    s = np.tanh(1.5 * (crackle + strike + buzz + rumble))
    return reverb(s, rng, 1.5, 0.25, 3000)[:n]


def sfx_dash(rng):
    dur = 0.38
    n = ns(dur)
    t = np.linspace(0, 1, n)
    env = np.clip(t / 0.15, 0, 1) * np.exp(-np.clip(t - 0.15, 0, 1) * 8)
    w = whoosh(rng, dur, 400, 5000, env, 1.5)
    f = 200 + 600 * t
    tone = sine(f, n) * env * 0.15
    return w + tone


def sfx_blink(rng):
    dur = 0.45
    n = ns(dur)
    t = np.arange(n) / SR
    f = np.where(t < 0.12, 300 + 2400 * (t / 0.12) ** 2, 2700 * np.exp(-(t - 0.12) * 6))
    tone = sine(f, n) * 0.5 + 0.3 * square(f * 0.5, n, pw=0.3)
    tone = lp(tone, 4000, 1) * adsr(n, 0.005, 0.1, 0.6, 0.25)
    sparkle = hp(noise(n, rng), 6000, 2) * expdec(n, 0.08) * 0.3
    return delay(tone + sparkle, 0.07, 0.3, 0.35)[:n]


def sfx_stun(rng):
    dur = 1.0
    n = ns(dur)
    t = np.arange(n) / SR
    thump = sine(80 + 120 * expdec(n, 0.02), n) * expdec(n, 0.08) * 1.2
    tw = np.zeros(n)
    for i, base in enumerate((1568, 1976, 2349)):
        f = base * (1 + 0.06 * np.sin(TAU * 6 * t + i * 2.1))
        tw += sine(f, n) * (0.5 + 0.5 * np.sin(TAU * 3 * t + i * 2.1)) * 0.2
    tw *= np.clip(t / 0.05, 0, 1) * expdec(n, 0.45)
    return thump + tw


def sfx_level_up(rng):
    dur = 1.6
    n = ns(dur)
    out = np.zeros(n)
    seq = ["C5", "E5", "G5", "C6"]
    for i, nn in enumerate(seq):
        f = mtof(nm(nn))
        m = ns(0.35)
        v = (square(f, m, pw=0.25) * 0.3 + tri(f * 2, m) * 0.3) * adsr(m, 0.005, 0.1, 0.5, 0.15)
        place(out, lp(v, 5000, 1), i * 0.08)
    chord = np.zeros(ns(1.2))
    for nn in ("C5", "E5", "G5", "C6", "E6"):
        chord += bell(mtof(nm(nn)), 1.2) * 0.15
    place(out, chord, 0.32)
    t = np.arange(n) / SR
    out += hp(noise(n, rng), 7000, 2) * np.clip((t - 0.3) * 4, 0, 1) * expdec(n, 0.4) * 0.15
    return reverb(out, rng, 1.2, 0.3)[:n]


def sfx_gold(rng):
    dur = 0.65
    n = ns(dur)
    out = np.zeros(n)
    place(out, bell(mtof(nm("B6")), 0.5, ratios=(1, 2.4, 4.1), decays=(1, .5, .3), amps=(1, .4, .2)), 0)
    place(out, bell(mtof(nm("E7")), 0.55, ratios=(1, 2.4, 4.1), decays=(1, .5, .3), amps=(1, .4, .2)), 0.075)
    out += hp(noise(n, rng), 5000, 2) * expdec(n, 0.01) * 0.3
    return reverb(out, rng, 0.5, 0.2)[:n]


def sfx_buy(rng):
    dur = 0.6
    n = ns(dur)
    out = np.zeros(n)
    click = bp(noise(ns(0.03), rng), 1500, 5000, 1) * expdec(ns(0.03), 0.004)
    place(out, click, 0)
    for i, nn in enumerate(("G6", "D7", "G7")):
        place(out, bell(mtof(nm(nn)), 0.4, ratios=(1, 2.4, 4.1), decays=(1, .5, .3), amps=(1, .3, .1)) * 0.6, 0.04 + i * 0.06)
    return reverb(out, rng, 0.5, 0.15)[:n]


def sfx_tower_shot(rng):
    dur = 0.8
    n = ns(dur)
    t = np.arange(n) / SR
    charge_n = ns(0.25)
    f = np.where(t < 0.25, 300 + 1500 * (t / 0.25) ** 2, 1800 * np.exp(-(t - 0.25) * 5) + 200)
    whine = (saw(f, n) * 0.4 + sine(f * 2, n) * 0.3)
    whine = lp(whine, 4000, 1)
    env = np.where(t < 0.25, (t / 0.25) ** 2 * 0.5, np.exp(-(t - 0.25) * 6))
    zap = np.zeros(n)
    zap[charge_n:] = (hp(noise(n - charge_n, rng), 800, 1) * expdec(n - charge_n, 0.03) * 1.5
                      + sine(100 + 200 * expdec(n - charge_n, 0.02), n - charge_n) * expdec(n - charge_n, 0.12))
    return reverb(np.tanh(1.5 * (whine * env + zap)), rng, 0.8, 0.2)[:n]


def sfx_tower_destroyed(rng):
    dur = 2.5
    n = ns(dur)
    t = np.arange(n) / SR
    boom = _explosion(rng, dur, 45, 0.5, 40)
    rumble = lp(noise(n, rng), 120 + 200 * expdec(n, 1.0), 3) * np.minimum(t / 0.2, 1) * expdec(n, 1.0) * 6
    clatter = np.zeros(n)
    for _ in range(55):
        st = rng.uniform(0.15, 2.0)
        m = ns(0.08)
        f = rng.uniform(250, 1400)
        rock = (bp(noise(m, rng), f * 0.7, f * 1.5, 1) * 2 + sine(f, m) * 0.3) * expdec(m, 0.015)
        place(clatter, rock * rng.uniform(0.2, 0.7) * np.exp(-st / 1.2), st)
    s = np.tanh(1.2 * (boom + rumble + clatter))
    return reverb(s, rng, 2.0, 0.3, 2000)[:n]


def sfx_minion_death(rng):
    dur = 0.5
    n = ns(dur)
    t = np.arange(n) / SR
    f = 700 * np.exp(-t * 4.0) + 120
    squeak = (square(f, n, pw=0.35) * 0.4 + sine(f * 1.5, n) * 0.3)
    squeak = lp(squeak, 3000, 1) * adsr(n, 0.005, 0.1, 0.6, 0.25)
    puff = bp(noise(n, rng), 300, 2000, 1) * expdec(n, 0.08) * 0.8
    return squeak * 0.8 + puff


def sfx_hero_death(rng):
    dur = 2.2
    n = ns(dur)
    t = np.arange(n) / SR
    out = np.zeros(n)
    drop = 2 ** (-(t / dur) * 7 / 12)  # fall a fifth
    for nn in ("D3", "F3", "A3", "D4"):
        f = mtof(nm(nn)) * drop
        for d in (-0.08, 0.08):
            out += saw(f * 2 ** (d / 12), n, rng.uniform())
    out = lp(out / 8, 1800 * expdec(n, 0.8) + 250, 2) * adsr(n, 0.02, 0.4, 0.7, 1.0)
    hit = d_timpani(mtof(nm("D2")), rng, dur) * 0.8
    knell = bell(mtof(nm("D5")), 2.0) * 0.2
    return reverb(mix(out, hit, knell), rng, 2.0, 0.35, 2500)[:n]


def sfx_monster_roar(rng):
    dur = 1.9
    n = ns(dur)
    t = np.arange(n) / SR
    env = np.clip(t / 0.25, 0, 1) ** 1.5 * np.clip((dur - t) / 0.7, 0, 1)
    jitter = onepole_lp(rng.standard_normal(n), 20) * 6
    f0 = 70 + 25 * np.sin(np.pi * t / dur) + jitter * 8
    src = saw(f0, n) + 0.6 * saw(f0 * 1.013, n) + 0.8 * noise(n, rng) * 0.4
    am = 1 + 0.5 * np.sin(TAU * 31 * t)  # growl roughness
    src = src * am
    out = (biquad(src, "bandpass", 450, 3) * 1.4 + biquad(src, "bandpass", 1100, 4) * 1.0
           + biquad(src, "bandpass", 2400, 5) * 0.5 + lp(src, 300, 2) * 0.8)
    out = np.tanh(1.5 * out) * env
    return reverb(out, rng, 1.4, 0.3, 2500)[:n]


def sfx_recall(rng):
    dur = 2.4
    n = ns(dur)
    t = np.arange(n) / SR
    rise = 1 + (t / dur) * 1.0
    pad = np.zeros(n)
    for nn in ("A4", "C#5", "E5", "A5"):
        f = mtof(nm(nn)) * rise
        pad += sine(f, n) + 0.3 * sine(f * 2.003, n)
    pad *= np.clip(t / 0.6, 0, 1) * np.clip((dur - t) / 0.4, 0, 1) * 0.12
    w = whoosh(rng, dur, 300, 4000, (t / dur) ** 2 * np.clip((dur - t) / 0.3, 0, 1), 1.6) * 0.5
    chimes = np.zeros(n)
    for i in range(10):
        place(chimes, bell(mtof(nm("A5")) * 2 ** (i * 2 / 12), 0.6) * 0.12, 0.2 * i)
    return reverb(pad + w + chimes, rng, 1.5, 0.35)[:n]


def sfx_respawn(rng):
    dur = 1.7
    n = ns(dur)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for nn in ("C4", "G4", "C5", "E5", "G5"):
        f = mtof(nm(nn))
        for d in (-0.07, 0.07):
            out += saw(f * 2 ** (d / 12), n, rng.uniform())
    out = lp(out / 10, 300 + 4000 * np.clip(t / 0.8, 0, 1), 2) * adsr(n, 0.4, 0.3, 0.7, 0.6)
    w = whoosh(rng, dur, 400, 6000, np.clip(t / 0.8, 0, 1) * np.clip((dur - t) / 0.8, 0, 1), 1.5) * 0.4
    place(out, bell(mtof(nm("C7")), 1.0) * 0.2, 0.75)
    return reverb(out + w, rng, 1.5, 0.3)[:n]


def sfx_ui_click(rng):
    n = ns(0.1)
    click = sine(1800 * (1 + 0.5 * expdec(n, 0.003)), n) * expdec(n, 0.012)
    tick = bp(noise(n, rng), 2000, 8000, 1) * expdec(n, 0.002) * 0.5
    return click + tick


def sfx_ui_open(rng):
    dur = 0.32
    n = ns(dur)
    out = np.zeros(n)
    for i, nn in enumerate(("E6", "B6")):
        m = ns(0.22)
        place(out, (sine(mtof(nm(nn)), m) + 0.2 * sine(mtof(nm(nn)) * 2, m)) * expdec(m, 0.06), i * 0.07)
    w = whoosh(rng, dur, 1500, 6000, np.sin(np.pi * np.linspace(0, 1, n)) ** 2, 1.4) * 0.3
    return out * 0.6 + w


def sfx_kill_announce(rng):
    dur = 1.6
    n = ns(dur)
    out = np.zeros(n)
    boom = sine(40 + 120 * expdec(n, 0.03), n) * expdec(n, 0.3) * 1.2
    for nn in ("D3", "A3", "D4", "F4", "A4"):
        place(out, v_brass(mtof(nm(nn)), 0.9, rng, 1.2, 0.4) * 0.3, 0.0)
    out = out[:n] + boom + d_crash(rng, dur)[:n] * 0.25
    return reverb(np.tanh(1.2 * out), rng, 1.6, 0.3)[:n]


def sfx_victory(rng):
    dur = 4.5
    n = ns(dur)
    out = np.zeros(n)
    beat = 0.32
    # C major fanfare: G-C-E | G (held) over I - IV - V - I
    mel = [("G4", 0, 0.5), ("C5", 0.5, 0.5), ("E5", 1, 0.5), ("G5", 1.5, 1.5), ("E5", 3, 0.5),
           ("G5", 3.5, 0.5), ("C6", 4, 4.5)]
    for nn, st, d in mel:
        place(out, v_brass(mtof(nm(nn)), d * beat, rng, 1.3, 0.25) * 0.35, st * beat)
    chords = [(("C4", "E4", "G4"), 0, 3), (("F3", "A3", "C4", "F4"), 3, 1), (("C4", "E4", "G4", "C5"), 4, 6)]
    for notes, st, d in chords:
        for nn in notes:
            place(out, v_brass(mtof(nm(nn)), d * beat, rng, 0.8, 0.5) * 0.14, st * beat)
    for st in (0, 1.5, 3, 4):
        place(out, d_timpani(mtof(nm("C2")) if st != 3 else mtof(nm("G1")), rng) * 0.6, st * beat)
    place(out, d_crash(rng, 3.0) * 0.25, 4 * beat)
    shimmer = np.zeros(n)
    for i in range(8):
        place(shimmer, bell(mtof(nm("C7")) * 2 ** ((i % 4) * 4 / 12), 0.8) * 0.06, 4 * beat + i * 0.09)
    out += shimmer
    return reverb(out, rng, 2.0, 0.3)[:n]


def sfx_defeat(rng):
    dur = 4.5
    n = ns(dur)
    out = np.zeros(n)
    beat = 0.5
    seq = [(("A3", "C4", "E4"), "E5", 0, 1.5), (("F3", "A3", "C4"), "C5", 1.5, 1.5),
           (("D3", "F3", "A3"), "A4", 3, 1.5), (("E3", "G#3", "B3"), "G#4", 4.5, 1.0),
           (("A2", "C3", "E3", "A3"), "A4", 5.5, 3.5)]
    for chord, top, st, d in seq:
        place(out, v_pad([mtof(nm(x)) for x in chord], d * beat, rng, att=0.15, rel=0.8, cutoff=1100) * 0.6, st * beat)
        place(out, v_brass(mtof(nm(top)), d * beat * 0.9, rng, 0.5, 0.5) * 0.22, st * beat)
    for st in (0, 5.5):
        place(out, d_timpani(mtof(nm("A1")), rng, 2.0) * 0.6, st * beat)
    return reverb(out, rng, 2.2, 0.35, 2500)[:n]


def sfx_ultimate(rng):
    dur = 2.2
    n = ns(dur)
    t = np.arange(n) / SR
    tc = 0.9
    rise = np.clip(t / tc, 0, 1)
    f = 100 + 900 * rise ** 2
    charge = sum(saw(f * r, n, rng.uniform()) for r in (1, 1.005, 1.5)) / 3
    charge = lp(charge, 400 + 5000 * rise, 2) * rise ** 2 * (t < tc)
    w = whoosh(rng, dur, 300, 7000, rise ** 3 * (t < tc), 1.4) * 0.7
    impact = np.zeros(n)
    place(impact, _explosion(rng, dur - tc, 45, 0.4, 25), tc)
    place(impact, d_crash(rng, dur - tc) * 0.4, tc)
    shimmer = np.zeros(n)
    for i, nn in enumerate(("C6", "G6", "C7", "E7", "G7")):
        place(shimmer, bell(mtof(nm(nn)), 1.0) * 0.12, tc + 0.05 + i * 0.05)
    s = np.tanh(1.3 * (charge * 0.6 + w + impact)) + shimmer
    return reverb(s, rng, 1.8, 0.3)[:n]


def sfx_footstep(rng):
    n = ns(0.16)
    thud = sine(90 + 60 * expdec(n, 0.01), n) * expdec(n, 0.03)
    grit = bp(noise(n, rng), 600, 4000, 1) * expdec(n, 0.025) * 0.6
    crunch = hp(noise(n, rng) * (rng.uniform(size=n) > 0.7), 2500, 1) * expdec(n, 0.04) * 0.3
    return thud + grit + crunch


SFX = [
    "sfx_sword_swing", "sfx_hit_flesh", "sfx_hit_metal", "sfx_arrow_shot", "sfx_gun_shot",
    "sfx_magic_cast", "sfx_magic_bolt", "sfx_explosion", "sfx_big_explosion", "sfx_heal",
    "sfx_shield", "sfx_frost", "sfx_lightning", "sfx_dash", "sfx_blink", "sfx_stun",
    "sfx_level_up", "sfx_gold", "sfx_buy", "sfx_tower_shot", "sfx_tower_destroyed",
    "sfx_minion_death", "sfx_hero_death", "sfx_monster_roar", "sfx_recall", "sfx_respawn",
    "sfx_ui_click", "sfx_ui_open", "sfx_kill_announce", "sfx_victory", "sfx_defeat",
    "sfx_ultimate", "sfx_footstep",
]


# ----------------------------------------------------------------------------
# Music
# ----------------------------------------------------------------------------
class Song:
    def __init__(self, bpm, bars, beats_per_bar=4, tail=5.0):
        self.bpm = bpm
        self.beat = 60.0 / bpm
        self.bar = self.beat * beats_per_bar
        self.loop_len = ns(self.bar * bars)
        self.n = self.loop_len + ns(tail)
        self.dry = np.zeros((2, self.n))
        self.send = np.zeros((2, self.n))  # reverb send bus

    def add(self, sig, beat_pos, pan=0.0, gain=1.0, rev=0.2):
        i = ns(beat_pos * self.beat)
        if i >= self.n:
            return
        m = min(len(sig), self.n - i)
        ang = (pan + 1) * np.pi / 4
        l, r = np.cos(ang) * gain, np.sin(ang) * gain
        s = sig[:m]
        self.dry[0, i:i + m] += s * l
        self.dry[1, i:i + m] += s * r
        if rev > 0:
            self.send[0, i:i + m] += s * l * rev
            self.send[1, i:i + m] += s * r * rev

    def render(self, rng, rev_dur=2.4, damp=3500.0, peak_db=-1.5):
        irs = make_ir(rev_dur, rng, damp, stereo=True, predelay=0.02)
        wet = np.stack([fftconv(self.send[c], irs[c])[: self.n] for c in range(2)])
        out = self.dry + wet
        # wrap tail onto the start for a seamless loop
        L = self.loop_len
        tail = out[:, L:]
        out = out[:, :L].copy()
        out[:, : tail.shape[1]] += tail
        out = np.tanh(out / (np.max(np.abs(out)) + 1e-9) * 1.1)  # gentle saturation / glue
        return out * (10 ** (peak_db / 20) / np.max(np.abs(out)))


def chord_tones(root_name, quality):
    r = nm(root_name)
    iv = {"m": (0, 3, 7), "M": (0, 4, 7), "m7": (0, 3, 7, 10), "M7": (0, 4, 7, 11), "sus2": (0, 2, 7)}[quality]
    return [r + i for i in iv]


def music_menu():
    rng = rng_for("music_menu")
    s = Song(bpm=80, bars=24, tail=6.0)  # 72 s
    # D dorian: i - III - VII - IV | i - v - VII - IV
    prog = [("D3", "m"), ("F3", "M"), ("C3", "M"), ("G3", "M"),
            ("D3", "m"), ("A3", "m"), ("C3", "M"), ("G3", "M")]
    phrase1 = [
        [("A4", 0, 1.5), ("D5", 1.5, .5), ("E5", 2, 1), ("F5", 3, 1)],
        [("E5", 0, 1.5), ("D5", 1.5, .5), ("C5", 2, 2)],
        [("E5", 0, 1), ("G5", 1, 1), ("E5", 2, 1), ("C5", 3, 1)],
        [("D5", 0, 3), ("B4", 3, 1)],
        [("A4", 0, 1.5), ("D5", 1.5, .5), ("F5", 2, 1), ("A5", 3, 1)],
        [("G5", 0, 1.5), ("F5", 1.5, .5), ("E5", 2, 2)],
        [("C5", 0, 1), ("D5", 1, 1), ("E5", 2, 1), ("G5", 3, 1)],
        [("D5", 0, 3.5)],
    ]
    phrase2 = [
        [("D5", 0, 1), ("F5", 1, 1), ("A5", 2, 2)],
        [("C6", 0, 1.5), ("A5", 1.5, .5), ("F5", 2, 2)],
        [("G5", 0, 1), ("E5", 1, 1), ("G5", 2, 1), ("C6", 3, 1)],
        [("B5", 0, 2), ("A5", 2, 1), ("G5", 3, 1)],
        [("A5", 0, 1.5), ("F5", 1.5, .5), ("D5", 1, 0), ("F5", 2, 1), ("E5", 3, 1)],
        [("E5", 0, 1), ("A5", 1, 1), ("C6", 2, 1), ("B5", 3, 1)],
        [("G5", 0, 2), ("E5", 2, 1), ("G5", 3, 1)],
        [("A5", 0, 3.5)],
    ]
    scale = [nm(x) for x in ("D4", "E4", "F4", "G4", "A4", "B4", "C5")]

    def third_below(m):
        # diatonic third below in D dorian
        pcs = [p % 12 for p in scale]
        pc = m % 12
        if pc not in pcs:
            return m - 3
        idx = pcs.index(pc)
        tgt = pcs[(idx - 2) % 7]
        d = (pc - tgt) % 12
        return m - d

    for bar in range(24):
        root, q = prog[bar % 8]
        tones = chord_tones(root, q)
        b0 = bar * 4
        section = bar // 8
        # pad (one per bar, overlapping release)
        pad_f = [mtof(m + 12) for m in tones]
        s.add(v_pad(pad_f, s.bar * 1.02, rng, att=0.8, rel=1.6, cutoff=1100 + 300 * section),
              b0, pan=0.0, gain=0.55, rev=0.5)
        # soft bass
        s.add(v_softbass(mtof(tones[0] - 12), s.bar * 0.95, rng), b0, 0, 0.5, 0.1)
        # arpeggio: 8ths, chord tones climbing and falling
        arp_notes = [tones[0] + 12, tones[1] + 12, tones[2] + 12, tones[0] + 24,
                     tones[2] + 24 - 12 + 12, tones[0] + 24, tones[2] + 12, tones[1] + 12]
        arp_notes[4] = tones[1] + 24
        for k, m in enumerate(arp_notes):
            pan = -0.45 if k % 2 == 0 else 0.45
            vel = 0.22 if k % 2 else 0.28
            s.add(v_pluck(mtof(m), s.beat * 0.45, rng, bright=2200 + 800 * section), b0 + k * 0.5, pan, vel, 0.35)
        # percussion: soft
        s.add(d_kick(rng, 1.4, 0.5) * 0.5, b0, 0, 0.5, 0.05)
        if section >= 1:
            s.add(d_kick(rng, 1.4, 0.5) * 0.4, b0 + 2.5, 0, 0.5, 0.05)
            s.add(d_tom(mtof(nm("A2")), rng) * 0.35, b0 + 2, 0.1, 0.6, 0.25)
        for k in range(8):
            s.add(d_shaker(rng) * (0.22 if k % 2 else 0.12), b0 + k * 0.5, 0.3, 0.6, 0.15)
        # melody
        if section == 0 and bar >= 0:
            mel = phrase1[bar % 8]
            gain = 0.32
        elif section == 1:
            mel = phrase2[bar % 8]
            gain = 0.32
        else:
            mel = phrase1[bar % 8]
            gain = 0.30
        for name, st, d in mel:
            if d <= 0:
                continue
            m = nm(name)
            s.add(v_flute(mtof(m), d * s.beat, rng), b0 + st, -0.1, gain, 0.45)
            if section == 2:
                s.add(v_flute(mtof(third_below(m)), d * s.beat, rng), b0 + st, 0.25, gain * 0.55, 0.5)
            if section == 1:
                # octave-down bell doubling for a fuller second phrase
                s.add(bell(mtof(m - 12), min(d * s.beat + 0.5, 2.5)) * 0.25, b0 + st, 0.3, gain, 0.5)
    out = s.render(rng, rev_dur=3.0, damp=3000)
    return out


def music_battle():
    rng = rng_for("music_battle")
    s = Song(bpm=140, bars=48, tail=4.0)  # ~82 s
    prog = [("E2", "m"), ("C2", "M"), ("D2", "M"), ("E2", "m"),
            ("E2", "m"), ("C2", "M"), ("A2", "m"), ("B2", "M")]
    leadA = [
        [("E5", 0, 1.5), ("B4", 1.5, .5), ("E5", 2, 1), ("G5", 3, 1)],
        [("G5", 0, 1.5), ("E5", 1.5, .5), ("C5", 2, 2)],
        [("D5", 0, 1), ("F#5", 1, 1), ("A5", 2, 1.5), ("F#5", 3.5, .5)],
        [("G5", 0, 3), ("E5", 3, 1)],
        [("E5", 0, 1.5), ("B4", 1.5, .5), ("E5", 2, 1), ("G5", 3, 1)],
        [("A5", 0, 1.5), ("G5", 1.5, .5), ("E5", 2, 1), ("C5", 3, 1)],
        [("C5", 0, 1), ("E5", 1, 1), ("A5", 2, 1), ("G5", 3, 1)],
        [("F#5", 0, 2), ("D#5", 2, 2)],
    ]
    leadB = [
        [("B5", 0, 1.5), ("G5", 1.5, .5), ("E5", 2, 1), ("G5", 3, 1)],
        [("C6", 0, 2), ("B5", 2, 1), ("A5", 3, 1)],
        [("A5", 0, 1.5), ("F#5", 1.5, .5), ("D5", 2, 1), ("A5", 3, 1)],
        [("G5", 0, 2), ("F#5", 2, 1), ("E5", 3, 1)],
        [("E5", 0, 1), ("G5", 1, 1), ("B5", 2, 1), ("E6", 3, 1)],
        [("E6", 0, 1.5), ("D6", 1.5, .5), ("C6", 2, 1), ("G5", 3, 1)],
        [("A5", 0, 1), ("C6", 1, 1), ("E6", 2, 1), ("C6", 3, 1)],
        [("B5", 0, 2), ("F#5", 2, 1), ("D#5", 3, 1)],
    ]
    kick = d_kick(rng, 1.0, 0.4)
    snare = d_snare(rng)
    for bar in range(48):
        root, q = prog[bar % 8]
        tones = chord_tones(root, q)
        b0 = bar * 4
        sec = bar // 8  # 0 intro, 1-2 lead A, 3 break, 4-5 lead B
        last_of_8 = bar % 8 == 7
        # --- bass ostinato (8ths with octave jumps) ---
        r = tones[0]
        pat = [0, 0, 12, 0, 0, 12, 7, 12] if sec != 3 else [0, 0, 0, 0, 12, 0, 7, 0]
        for k, off in enumerate(pat):
            s.add(v_bass(mtof(r + off), s.beat * 0.42, rng, 1.0 if k % 2 == 0 else 0.6),
                  b0 + k * 0.5, 0, 0.55 if k % 2 == 0 else 0.42, 0.03)
        # --- drums ---
        kicks = [0, 1.5, 2, 3.5] if sec not in (0,) else [0, 2, 2.5]
        if sec == 3:
            kicks = [0, 2]
        for kb in kicks:
            s.add(kick, b0 + kb, 0, 0.9, 0.03)
        if not last_of_8 or sec == 3:
            for sb in (1, 3):
                s.add(snare, b0 + sb, 0.05, 0.55, 0.25)
        else:
            # tom/snare fill on the last bar of every 8
            s.add(snare, b0 + 1, 0.05, 0.55, 0.25)
            fill = [(2, "A2"), (2.5, "F2"), (2.75, "F2"), (3, "D2"), (3.25, "D2"), (3.5, "A1"), (3.75, "A1")]
            for fb, fn in fill:
                s.add(d_tom(mtof(nm(fn)), rng, 0.4), b0 + fb, -0.3 + 0.1 * fb, 0.6, 0.25)
                s.add(snare * 0.6, b0 + fb, 0.05, 0.35, 0.25)
        for k in range(8):
            open_ = (k == 7 and not last_of_8)
            s.add(d_hat(rng, open_), b0 + k * 0.5, 0.35, 0.22 if k % 2 else 0.14, 0.05)
        if bar % 8 == 0:
            s.add(d_crash(rng), b0, -0.35, 0.35, 0.3)
        if sec == 3:
            # war drums in the break
            for tb in (0, 0.75, 1.5, 2, 2.75, 3.5):
                s.add(d_tom(mtof(nm("E2")), rng, 0.5), b0 + tb, -0.2, 0.5, 0.3)
        # --- brass stab chords ---
        voicing = [m + 24 for m in tones] + [tones[0] + 36]
        if sec in (0, 3):
            for st, d in ((0, 0.75), (1.5, 0.5), (2.5, 1.25)):
                for i, m in enumerate(voicing):
                    s.add(v_brass(mtof(m), d * s.beat, rng, 0.7, 0.1), b0 + st, -0.4 + 0.27 * i, 0.09, 0.3)
        else:
            # sustained low strings/brass pad under the lead
            s.add(v_pad([mtof(m + 12) for m in tones], s.bar, rng, att=0.2, rel=0.6, cutoff=1500),
                  b0, 0, 0.35, 0.3)
            for st in (0, 2):
                for i, m in enumerate(voicing[:3]):
                    s.add(v_brass(mtof(m), 0.4 * s.beat, rng, 0.5, 0.08), b0 + st, -0.5 + 0.5 * i, 0.06, 0.3)
        # --- lead ---
        if sec in (1, 2, 4, 5):
            phr = leadA if sec in (1, 2) else leadB
            for name, st, d in phr[bar % 8]:
                m = nm(name)
                g = 0.3 if sec in (1, 4) else 0.33
                s.add(v_brass(mtof(m), d * s.beat * 0.95, rng, 1.2, 0.15), b0 + st, -0.15, g, 0.35)
                if sec in (2, 5):  # octave-down doubling for power
                    s.add(v_brass(mtof(m - 12), d * s.beat * 0.95, rng, 0.9, 0.15), b0 + st, 0.2, g * 0.6, 0.35)
    return s.render(rng, rev_dur=1.8, damp=4000)


# ----------------------------------------------------------------------------
# IO / encoding
# ----------------------------------------------------------------------------
def write_wav(path, data):
    data = np.asarray(data)
    if data.ndim == 1:
        data = data[None, :]
    pcm = np.clip(data.T, -1, 1)
    pcm = (pcm * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(data.shape[0])
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def pick_codec():
    ff = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
    enc = subprocess.run([ff, "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
    if "libvorbis" in enc:
        return ff, ["-c:a", "libvorbis", "-q:a", "4"], ".ogg", "libvorbis (OGG Vorbis)"
    if "libopus" in enc:
        return ff, ["-c:a", "libopus", "-b:a", "96k"], ".ogg", "libopus (Opus in OGG) FALLBACK"
    return ff, ["-c:a", "libmp3lame", "-q:a", "4"], ".mp3", "libmp3lame (MP3) FALLBACK"


def encode(ff, args, wav, out):
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", wav] + args + [out], check=True)


def main():
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    os.makedirs(OUT_DIR, exist_ok=True)
    ff, args, ext, desc = pick_codec()
    print(f"Codec: {desc}")
    tmp = tempfile.mkdtemp(prefix="loe_audio_")
    results = []
    try:
        jobs = [(name, "sfx") for name in SFX] + [("music_menu", "music"), ("music_battle", "music")]
        for name, kind in jobs:
            if only and name not in only:
                continue
            if kind == "sfx":
                rng = rng_for(name)
                x = globals()[name](rng)
                x = np.nan_to_num(x)
                x = x - np.mean(x)
                x = fade(normalize(x, -3.0), 0.002, min(0.03, len(x) / SR * 0.2))
                x = normalize(x, -3.0)
            else:
                x = globals()[name]()
            wav = os.path.join(tmp, name + ".wav")
            write_wav(wav, x)
            out = os.path.join(OUT_DIR, name + ext)
            encode(ff, args, wav, out)
            dur = (x.shape[-1]) / SR
            ch = 1 if x.ndim == 1 else x.shape[0]
            results.append((name + ext, os.path.getsize(out), dur, ch))
            print(f"  {name + ext:28s} {dur:6.2f}s  ch={ch}  {os.path.getsize(out):8d} B", flush=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("\n%-30s %10s %8s %3s" % ("file", "bytes", "secs", "ch"))
    print("-" * 56)
    total = 0
    for f, sz, d, ch in results:
        print("%-30s %10d %8.2f %3d" % (f, sz, d, ch))
        total += sz
    print("-" * 56)
    print("%-30s %10d" % ("TOTAL", total))
    missing = [n for n in SFX + ["music_menu", "music_battle"]
               if (not only or n in only) and not (os.path.exists(os.path.join(OUT_DIR, n + ext))
                                                   and os.path.getsize(os.path.join(OUT_DIR, n + ext)) > 0)]
    if missing:
        print("MISSING:", missing)
        sys.exit(1)
    print("All files present and non-empty.")


if __name__ == "__main__":
    main()
