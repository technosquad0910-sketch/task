"""Саунд-дизайн и музыка (процедурный синтез, без внешних сервисов) + финальное сведение.
Выход: build/<ep>/music.wav, sfx.wav, mix.wav (48 кГц, стерео)."""
import json, sys, os, re, wave
import numpy as np
from scipy import signal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
rng = np.random.default_rng(7)

def T(n): return np.arange(int(n * SR)) / SR
def lp(x, f, o=2): b, a = signal.butter(o, f / (SR / 2)); return signal.lfilter(b, a, x)
def hp(x, f, o=2): b, a = signal.butter(o, f / (SR / 2), 'high'); return signal.lfilter(b, a, x)
def bp(x, f1, f2, o=2): b, a = signal.butter(o, [f1 / (SR / 2), f2 / (SR / 2)], 'band'); return signal.lfilter(b, a, x)
def env(n, a, d, curve=4):
    t = T(n); e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) * curve / max(d, 1e-4)); return e
def noise(n): return rng.standard_normal(int(n * SR))

def read_wav(p):
    w = wave.open(p); sr = w.getframerate(); ch = w.getnchannels()
    a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    if ch == 2: a = a.reshape(-1, 2).mean(1)
    if sr != SR: a = signal.resample_poly(a, SR // 50, sr // 50) if sr % 50 == 0 else np.interp(np.linspace(0, len(a) - 1, int(len(a) * SR / sr)), np.arange(len(a)), a)
    return a.astype(np.float32)

def write_wav(p, x):
    x = np.clip(x, -1, 1)
    if x.ndim == 1: x = np.stack([x, x], 1)
    with wave.open(p, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype(np.int16).tobytes())

# ---------------- библиотека звуков ----------------
def s_ding():
    t = T(2.2); x = sum(np.sin(2 * np.pi * f * t) * a for f, a in [(1318, 1), (2637, .35), (3950, .12)]) * np.exp(-t * 2.2)
    t2 = T(2.2); y = sum(np.sin(2 * np.pi * f * t2) * a for f, a in [(1046, 1), (2093, .3)]) * np.exp(-t2 * 2.0)
    out = np.zeros(int(2.6 * SR)); out[:len(x)] += x * 0.5; out[int(.28 * SR):int(.28 * SR) + len(y)] += y * 0.5; return out * 0.5
def s_impact(dur=2.5, f0=55):
    t = T(dur); sub = np.sin(2 * np.pi * (f0 + 60 * np.exp(-t * 18)) * t) * np.exp(-t * 2.2)
    n = lp(noise(dur), 900) * np.exp(-t * 9) * 1.5
    return np.tanh((sub + n) * 1.6) * 0.8
def s_clang():
    t = T(1.8); m = sum(np.sin(2 * np.pi * f * t + rng.random() * 6) * np.exp(-t * (3 + i)) / (i + 1)
                       for i, f in enumerate([180, 437, 611, 913, 1270, 1780]))
    return 0.55 * m + 0.6 * s_impact(1.8, 48)
def s_door(dur=1.4):
    t = T(dur); n = bp(noise(dur), 200, 1800) * (np.sin(np.pi * t / dur) ** 0.7)
    rumble = lp(noise(dur), 120) * 2.5
    return (n * 0.35 + rumble * 0.4 * np.sin(np.pi * t / dur)) * 0.8
def s_step(heavy=1.0):
    t = T(0.25); return (lp(noise(0.25), 500) * 2 + np.sin(2 * np.pi * 70 * t)) * np.exp(-t * 28) * 0.35 * heavy
def s_beep(f=880, d=0.16):
    t = T(d); return np.sign(np.sin(2 * np.pi * f * t)) * 0.12 * env(d, 0.005, d, 3)
def s_whoosh(d=0.6, up=True):
    t = T(d); n = noise(d); fc = np.linspace(300, 4000, len(t)) if up else np.linspace(4000, 300, len(t))
    out = np.zeros_like(n); y = 0.0; a_arr = 1 - np.exp(-2 * np.pi * fc / SR)
    for i in range(len(n)): y += a_arr[i] * (n[i] - y); out[i] = y
    return out * np.sin(np.pi * t / d) ** 2 * 0.5
def s_riser(d=3.0):
    t = T(d); f = 80 * (1 + 3 * (t / d) ** 2)
    x = signal.sawtooth(2 * np.pi * np.cumsum(f) / SR) * 0.3 + bp(noise(d), 1500, 6000) * (t / d) * 0.6
    return lp(x, 3000) * (t / d) ** 1.5 * 0.5
def s_heart():
    out = np.zeros(int(0.9 * SR))
    for off, a in [(0, 1), (0.22, 0.7)]:
        t = T(0.3); b = np.sin(2 * np.pi * (48 + 30 * np.exp(-t * 30)) * t) * np.exp(-t * 16) * a
        i = int(off * SR); out[i:i + len(b)] += b
    return out * 0.9
def s_click():
    t = T(0.06); return hp(noise(0.06), 2000) * np.exp(-t * 120) * 0.6 + np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 90) * 0.3
def s_glitch(d=0.35):
    n = int(d * SR); x = np.zeros(n)
    for k in range(0, n, int(0.02 * SR)):
        if rng.random() < 0.7: x[k:k + int(0.02 * SR)] = signal.square(2 * np.pi * rng.uniform(200, 3000) * T(0.02))[:len(x[k:k + int(0.02 * SR)])] * 0.15
    return x
def s_alarm(d=2.5):
    t = T(d); f = 600 + 250 * (signal.sawtooth(2 * np.pi * 2.2 * t, 0.5) + 1) / 2
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.07 * np.minimum(1, t * 4) * np.minimum(1, (d - t) * 4)
def s_gasp():
    t = T(0.5); return bp(noise(0.5), 600, 3500) * np.sin(np.pi * t / 0.5) ** 2 * 0.25
def s_tick():
    t = T(0.04); return hp(noise(0.04), 3000) * np.exp(-t * 200) * 0.2

# ---------------- ambience ----------------
def amb_hum(d, f=50):
    t = T(d); return (np.sin(2 * np.pi * f * t) * .5 + np.sin(2 * np.pi * f * 2 * t) * .3 + np.sin(2 * np.pi * f * 3 * t) * .12) * 0.05 + lp(noise(d), 200) * 0.02
def amb_rain(d):
    n = bp(noise(d), 800, 7000) * 0.06; drops = np.zeros_like(n)
    for k in rng.integers(0, len(n) - 2000, int(d * 25)): drops[k:k + 400] += hp(noise(400 / SR), 3000) * np.exp(-np.arange(400) / 60) * 0.12
    return n + drops
def amb_rumble(d, grow=True):
    t = T(d); r = lp(noise(d), 90, 3) * 4 + np.sin(2 * np.pi * 38 * t) * 0.3
    return r * (0.3 + 0.7 * (t / d if grow else 1)) * 0.35
def amb_static(d):
    return hp(noise(d), 2500) * 0.025 + amb_hum(d, 60) * 0.6

# ---------------- музыка: тёмный эмбиент ----------------
def music(total, shots, cut_silence):
    t = T(total); out = np.zeros((len(t), 2))
    # интенсивность по шотам
    lvl = {'aptdoor': .7, 'shoes': .6, 'kitchen': .9, 'faces': .8, 'elder': .7, 'clock': .85, 'turnall': .95, 'leave': .8, 'newbie': 1.0, 'cta3': .7,
           'hookbus': .8, 'stop': .45, 'arrive': .6, 'inside': .65, 'mirror': .85, 'turn': .9, 'mirror2': 1.0, 'driver': .9, 'home': .95, 'morning': .4, 'twist': 1.0, 'cta2': .7,
           'hook': .8, 'booth': .45, 'monitor': .65, 'walk': .7, 'elevator': 1.0, 'corridor': .9, 'double': 1.0, 'wake': .4, 'final': .9, 'cta': .7}
    inten = np.zeros(len(t))
    MOOD_LVL = {'calm': .45, 'worried': .6, 'scared': .9, 'shocked': 1.0, 'happy': .4, 'talk': .6, 'creepy': 1.0}
    for s in shots:
        v = MOOD_LVL.get(s['spec'].get('mood', 'calm'), .6) if 'spec' in s else lvl.get(s['id'], .6)
        inten[int(s['start'] * SR):int(s['end'] * SR)] = v
    inten = lp(inten, 0.6, 1)
    # дрон: Am — A1, E2, C3 + расстроенные голоса
    drone = np.zeros(len(t))
    for f, a in [(55, .5), (82.41, .35), (130.81, .22), (110, .25), (164.81, .12)]:
        for det in (-0.4, 0.4):
            drone += np.sin(2 * np.pi * (f + det) * t + rng.random() * 6) * a * (0.7 + 0.3 * np.sin(2 * np.pi * 0.07 * t + f))
    drone = lp(drone, 900) * 0.10
    # пульс-синт (восьмые, 70 BPM), минорное арпеджио
    bpm = 70; step = 60 / bpm / 2
    notes = [220, 261.63, 329.63, 261.63, 207.65, 246.94, 329.63, 246.94]
    arp = np.zeros(len(t)); k = 0; pos = 0.0
    while pos < total:
        i = int(pos * SR); f = notes[k % len(notes)]; d = step * 0.95; tt = T(d)
        v = (signal.sawtooth(2 * np.pi * f * tt) * 0.5 + np.sin(2 * np.pi * f / 2 * tt)) * np.exp(-tt * 6)
        seg = arp[i:i + len(v)]; seg += v[:len(seg)]; pos += step; k += 1
    arp = lp(arp, 1400) * 0.05 * np.clip((inten - 0.5) * 2, 0, 1)
    # низкий удар-пульс на сильные доли при высокой интенсивности
    kick = np.zeros(len(t)); pos = 0.0
    while pos < total:
        i = int(pos * SR); tt = T(0.5); v = np.sin(2 * np.pi * (45 + 40 * np.exp(-tt * 25)) * tt) * np.exp(-tt * 7)
        seg = kick[i:i + len(v)]; seg += v[:len(seg)]; pos += step * 4
    kick *= 0.22 * np.clip((inten - 0.75) * 4, 0, 1)
    m = drone * (0.6 + 0.6 * inten) + arp + kick
    # тишина на резкой склейке в финале
    a, b = cut_silence
    g = np.ones(len(t)); g[int(a * SR):int(b * SR)] = 0; g = lp(g, 8, 1)
    m *= g
    # стерео: немного ширины
    out[:, 0] = m + np.roll(drone, 300) * 0.02; out[:, 1] = m + np.roll(drone, -300) * 0.02
    # общий fade
    fade = np.minimum(1, t / 1.5) * np.minimum(1, (total - t) / 1.5)
    return out * fade[:, None]

# ---------------- монтаж событий ----------------
def cues_ep01(put, bed, wt, S):
    # HOOK
    h = S['hook']; bed(amb_hum(h['end']), 0, h['end'], 1.2)
    tf = wt('лифт') + 0.2
    put(s_glitch(), tf - 0.25, 1.0); put(s_impact(), tf, 0.9); put(s_ding(), tf + 0.15, 0.7); put(s_heart(), tf + 0.9, 0.6)
    # BOOTH
    b = S['booth']; bed(amb_rain(b['end'] - b['start']), b['start'], b['end'], 0.9)
    for k in np.arange(b['start'], b['end'], 1.0): put(s_tick(), k)
    # MONITOR
    m = S['monitor']; bed(amb_static(m['end'] - m['start']), m['start'], m['end'] - 1.25, 1.0)
    to = wt('лифт', m['start']); put(s_ding(), to - 0.1, 0.45); put(s_door(1.6), to, 0.6)
    tm = wt('минус', m['start']); put(s_riser(1.4), tm - 1.2, 0.6); put(s_impact(2.0, 40), tm + 0.2, 0.7)
    put(s_gasp(), m['end'] - 1.1, 0.8); put(s_heart(), m['end'] - 0.95, 0.7)
    # WALK
    w = S['walk']; bed(amb_hum(w['end'] - w['start'], 50), w['start'], w['end'], 1.0)
    tsl = wt('захлоп'); side_end = tsl - 1.1
    tt = w['start'] + 0.0
    while tt < side_end:  # шаги синхронно с фазой ходьбы (lt*7.5)
        put(s_step(), tt + 0.05, 1.0); tt += np.pi / 7.5
    put(s_door(0.4), tsl - 0.25, 0.9); put(s_clang(), tsl, 1.0)
    # ELEVATOR
    e = S['elevator']; bed(amb_rumble(e['end'] - e['start']), e['start'], e['end'], 1.0)
    for word in ('один', 'три', 'пять'): put(s_beep(880), wt(word, e['start']), 1.0)
    tr = wt('красн', e['start']); put(s_impact(1.5, 60), tr - 0.1, 0.7); bed(s_alarm(e['end'] - tr + 0.1), tr - 0.1, e['end'], 1.0)
    # CORRIDOR
    c = S['corridor']; put(s_ding(), c['start'] + 0.0, 0.5); put(s_door(1.2), c['start'] + 0.05, 0.7)
    bed(amb_hum(c['end'] - c['start'], 45) * 1.5, c['start'], c['end'], 1.0)
    for k in np.arange(c['start'] + 1.2, c['end'] - 0.5, 0.95): put(s_heart(), k, 0.55)
    ts = wt('сидел', c['start']); put(s_whoosh(0.5), ts - 0.55, 0.9); put(s_impact(2.0, 45), ts - 0.1, 0.9)
    # DOUBLE
    dd = S['double']; put(s_riser(dd['end'] - dd['start'] - 0.5), dd['start'], 0.55)
    tp = wt('нажал', dd['start']); put(s_click(), tp + 0.45, 1.0); put(s_impact(2.2, 42), tp + 0.5, 1.0); put(s_ding(), tp + 0.7, 0.6)
    # WAKE
    wk = S['wake']; put(s_whoosh(0.4, False), wk['start'] - 0.2, 0.8); put(s_gasp(), wk['start'] + 0.05, 1.0)
    bed(amb_rain(wk['end'] - wk['start']), wk['start'], wk['end'], 0.9)
    for k in np.arange(wk['start'] + 0.5, wk['end'], 1.0): put(s_tick(), k)
    # FINAL
    f = S['final']; bed(amb_static(f['end'] - f['start']), f['start'], f['end'] - 0.25, 1.0)
    put(s_ding(), f['start'] + 0.3, 0.45); put(s_door(1.3), f['start'] + 0.4, 0.6)
    tout = wt('вышел', f['start'])
    tt = f['start'] + 1.6
    while tt < tout + 0.5: put(s_step(0.7), tt, 0.8); tt += np.pi / 6
    put(s_riser(1.5), tout - 1.2, 0.6); put(s_impact(3.0, 38), tout + 0.55, 1.0); put(s_impact(3.0, 34), f['end'] - 0.25, 1.1)
    # CTA
    ct = S['cta']; put(s_heart(), ct['start'] + 0.8, 0.5); put(s_heart(), ct['start'] + 1.9, 0.4)

    return (f['end'] - 0.25, ct['start'] + 0.3)

def s_hiss(d=0.9):
    t = T(d); return hp(noise(d), 3000) * np.exp(-t * 3) * 0.25
def s_wiper():
    t = T(0.5); return bp(noise(0.5), 300, 1200) * np.sin(np.pi * t / 0.5) ** 2 * 0.12
def s_creak(d=2.2):
    t = T(d); f = 180 + 60 * np.sin(2 * np.pi * 0.6 * t) + 40 * noise(d) * 0.05
    x = signal.sawtooth(2 * np.pi * np.cumsum(f) / SR) * (0.5 + 0.5 * np.sin(2 * np.pi * 9 * t))
    return bp(x, 300, 2500) * np.sin(np.pi * t / d) * 0.25
def amb_engine(d, rev=0.3):
    t = T(d); f = 38 + 6 * rev
    return (signal.sawtooth(2 * np.pi * f * t) * 0.3 + lp(noise(d), 150) * 2) * 0.12
def amb_bus(d):
    return amb_engine(d) + bp(noise(d), 100, 400) * 0.04

def cues_ep02(put, bed, wt, S):
    tot = S['cta2']['end']
    # дождь — на всех уличных сценах
    for k in ('hookbus', 'stop', 'arrive', 'home'):
        bed(amb_rain(S[k]['end'] - S[k]['start']), S[k]['start'], S[k]['end'], 1.1)
    h = S['hookbus']; tc = wt('пришёл')
    bed(amb_engine(h['end'] - h['start'], 1.0), h['start'] + 1.0, h['end'], 0.8, fade=2.0)
    put(s_whoosh(0.9), tc - 0.9, 0.9); put(s_impact(2.2, 50), tc, 0.9); put(s_hiss(), tc + 0.3, 1.0)
    st = S['stop']; put(s_beep(660, 0.25), wt('сел', st['start']) - 0.05, 0.9); put(s_beep(440, 0.4), wt('сел', st['start']) + 0.25, 0.9)
    a = S['arrive']; bed(amb_engine(a['end'] - a['start']), a['start'], a['end'], 1.0)
    d_ = a['end'] - a['start']; put(s_hiss(1.2), a['start'] + d_ * 0.62, 1.0); put(s_door(0.8), a['start'] + d_ * 0.66, 0.8)
    put(s_impact(1.8, 45), wt('ноль', a['start']), 0.6)
    for k in ('inside', 'mirror', 'turn', 'mirror2', 'driver'):
        bed(amb_bus(S[k]['end'] - S[k]['start']), S[k]['start'], S[k]['end'], 1.0, fade=0.1)
    for k in np.arange(S['inside']['start'], S['driver']['end'], 1.05): put(s_wiper(), k, 0.8)
    m = S['mirror']; put(s_riser(2.0), wt('битком', m['start']) - 1.6, 0.6); put(s_impact(2.0, 42), wt('меня', m['start']), 0.8)
    tu = S['turn']; put(s_whoosh(0.35), tu['start'] - 0.1, 1.0); put(s_heart(), tu['start'] + 0.7, 0.7)
    m2 = S['mirror2']; put(s_riser(m2['end'] - m2['start']), m2['start'], 0.6); put(s_impact(2.0, 40), wt('ближе', m2['start']), 0.9)
    dr = S['driver']; put(s_heart(), dr['start'] + 0.3, 0.5); put(s_heart(), dr['start'] + 1.3, 0.5)
    hm = S['home']; to = wt('открылись', hm['start']); put(s_hiss(1.2), to - 0.1, 1.0); put(s_door(0.8), to, 0.8)
    tt = to + 0.5
    while tt < hm['end'] - 0.2: put(s_step(0.6), tt, 0.7); tt += 0.21
    mo = S['morning']; put(s_impact(1.5, 55), wt('целая', mo['start']), 0.5)
    for k in np.arange(mo['start'] + 0.5, mo['end'], 1.0): put(s_tick(), k, 0.6)
    tw = S['twist']; put(s_creak(tw['end'] - tw['start'] - 0.3), tw['start'], 1.0)
    put(s_impact(3.0, 34), tw['end'] - 0.3, 1.1)
    ct = S['cta2']; put(s_heart(), ct['start'] + 0.8, 0.5)
    return (tw['end'] - 0.3, ct['start'] + 0.3)

CUES = {'ep01_lift': cues_ep01, 'ep02_bus': cues_ep02}

def s_clock_chime(n=4):
    out = np.zeros(int((n * 1.1 + 2.5) * SR))
    for k in range(n):
        t = T(2.5); x = sum(np.sin(2 * np.pi * f * t) * a for f, a in [(392, 1), (784, .4), (1176, .15)]) * np.exp(-t * 1.6)
        i = int(k * 1.1 * SR); out[i:i + len(x)] += x * 0.35
    return out
def s_horn():
    t = T(1.0); x = (signal.square(2 * np.pi * 311 * t) + signal.square(2 * np.pi * 370 * t)) * 0.08
    return lp(x, 2500) * np.minimum(1, t * 20) * np.minimum(1, (1 - t) * 10)
def s_cups():
    out = np.zeros(int(1.5 * SR))
    for k in range(4):
        t = T(0.3); x = sum(np.sin(2 * np.pi * f * t) for f in (2400 + 300 * k, 3900 + 200 * k)) * np.exp(-t * 30) * 0.05
        i = int(k * 0.33 * SR); out[i:i + len(x)] += x
    return out
def amb_room(d):
    return lp(noise(d), 300) * 0.03 + amb_hum(d, 50) * 0.3

def cues_ep03(put, bed, wt, S):
    tot = S['cta3']['end']
    bed(amb_room(S['cta3']['start']), 0, S['cta3']['start'], 1.0, fade=0.5)
    a = S['aptdoor']; put(s_creak(1.2), a['start'] + 0.1, 0.8)
    for k in np.arange(a['start'] + 0.6, a['end'], 1.6): put(s_cups(), k, 0.8)
    put(s_impact(1.6, 55), wt('мой', a['start']), 0.6)
    sh = S['shoes']; put(s_impact(1.5, 50), wt('тридцать', sh['start']), 0.5)
    tt = wt('крался', sh['start'])
    while tt < sh['end'] - 0.2: put(s_step(0.4), tt, 0.6); tt += np.pi / 4
    for k in np.arange(S['shoes']['start'], S['cta3']['start'], 1.0): put(s_tick(), k, 0.5)
    kt = S['kitchen']; put(s_riser(1.6), wt('все', kt['start'] + 2) - 1.4, 0.6); put(s_impact(2.2, 42), wt('все', kt['start'] + 2), 1.0); put(s_whoosh(0.3), wt('все', kt['start'] + 2) - 0.15, 0.8)
    f = S['faces']
    t1 = wt('этот', f['start']); t2 = wt('этот', t1 + 0.3); t3 = wt('совсем', f['start']) - 0.5
    for tm in (t1 - 0.1, t2 - 0.15, t3): put(s_impact(1.0, 70), tm, 0.45)
    el = S['elder']; put(s_heart(), el['start'] + 0.5, 0.4)
    ck = S['clock']; put(s_clock_chime(4), wt('четыре', ck['start']), 1.0); put(s_horn(), wt('автобус', ck['start']) - 0.2, 0.9)
    ta = S['turnall']; put(s_whoosh(0.35), ta['start'], 0.8); put(s_heart(), ta['start'] + 0.6, 0.6); put(s_heart(), ta['start'] + 1.6, 0.6)
    lv = S['leave']; put(s_horn(), lv['start'] + 2.0, 0.6); put(s_impact(2.2, 40), wt('уезжать', lv['start']), 0.8)
    nb = S['newbie']; put(s_riser(nb['end'] - nb['start'] - 0.3), nb['start'], 0.6); put(s_impact(3.0, 34), nb['end'] - 0.3, 1.1)
    ct = S['cta3']; put(s_heart(), ct['start'] + 0.8, 0.5)
    return (nb['end'] - 0.3, ct['start'] + 0.3)

CUES['ep03_guests'] = cues_ep03

# ---------- универсальная партитура для роликов из конструктора ----------
AMB = {'lift': 'hum', 'cabin': 'rumble', 'corridor': 'hum', 'booth': 'rain', 'cctv': 'static', 'street': 'rain', 'busstop': 'rain',
       'busfront': 'rain', 'bus': 'bus', 'mirror': 'bus', 'kitchen': 'room', 'stairwell': 'room', 'darkdoor': 'drone', 'black': None}
def amb_drone(d):
    t = T(d); return lp(noise(d), 80) * 2.5 * 0.1 + np.sin(2 * np.pi * 41 * t) * 0.04
def cues_generic(put, bed, wt, TL):
    shots = TL['shots']; lines = TL['lines']
    makers = {'hum': lambda d: amb_hum(d), 'rumble': lambda d: amb_rumble(d), 'rain': amb_rain, 'static': amb_static,
              'bus': lambda d: amb_engine(d) + bp(noise(d), 100, 400) * 0.04, 'room': lambda d: lp(noise(d), 300) * 0.03 + amb_hum(d, 50) * 0.3, 'drone': amb_drone}
    cut = (0, 0)
    for k, s in enumerate(shots):
        sp = s.get('spec', {}); a, b = s['start'], s['end']; kind = AMB.get(sp.get('scene'))
        if kind: bed(makers[kind](b - a), a, b, 1.0, fade=0.15)
        if sp.get('scene') in ('booth', 'kitchen', 'stairwell'):
            for tt in np.arange(a + 0.5, b, 1.0): put(s_tick(), tt, 0.5)
        if k > 0: put(s_whoosh(0.35), a - 0.12, 0.45)
        mood = sp.get('mood'); fx = sp.get('fx', 'none')
        if mood in ('scared', 'shocked', 'creepy'):
            for tt in np.arange(a + 0.4, b - 0.3, 0.95): put(s_heart(), tt, 0.45)
        if sp.get('hero') == 'walk':
            tt = a + 0.1
            while tt < b - 0.2: put(s_step(), tt, 0.8); tt += np.pi / 7
        if fx == 'glitch': put(s_glitch(), a + 0.1, 0.8)
        if fx == 'redalert': bed(s_alarm(b - a), a, b, 0.8)
        if fx == 'blackout': put(s_impact(3.0, 34), b - 0.3, 1.1); cut = (b - 0.3, b + 0.3)
        # удар на первом ключевом слове каждой реплики этого шота
        for ln in lines:
            if not (a <= ln['start'] < b): continue
            hl = [w for w in ln['words'] if w['hl']]
            if hl:
                g = 0.9 if fx in ('flash', 'redalert') else 0.5
                put(s_impact(1.8, 48), hl[0]['start'] - 0.05, g)
                if fx == 'flash': put(s_ding(), hl[0]['start'], 0.35)
    put(s_heart(), shots[-1]['start'] + 0.8, 0.5)
    return cut


def main(ep_id):
    d = os.path.join(ROOT, 'build', ep_id)
    TL = json.load(open(os.path.join(d, 'timeline.json'), encoding="utf-8"))
    total = TL['duration']; N = int(total * SR) + SR
    sfx = np.zeros(N)
    def put(x, at, g=1.0):
        i = int(max(0, at) * SR); j = min(N, i + len(x)); sfx[i:j] += x[:j - i] * g
    def bed(x, a, b, g=1.0, fade=0.3):
        n = min(len(x), int((b - a) * SR)); x = x[:n].copy(); f = min(int(fade * SR), n // 2)
        if f > 0: x[:f] *= np.linspace(0, 1, f); x[n - f:] *= np.linspace(1, 0, f)
        put(x, a, g)
    def wt(sub, frm=0.0, which='start'):
        for ln in TL['lines']:
            for w in ln['words']:
                if w['start'] >= frm and re.sub(r'[^а-яёa-z0-9]', '', w['w'].lower()).startswith(sub): return w[which]
        return frm
    S = {s['id']: s for s in TL['shots']}
    fn = CUES.get(TL['id'])
    cut_silence = fn(put, bed, wt, S) if fn else cues_generic(put, bed, wt, TL)

    voice = read_wav(os.path.join(d, 'voice.wav')); voice = np.pad(voice, (0, max(0, N - len(voice))))[:N]
    mus = music(N / SR, TL['shots'], cut_silence)
    # дакинг: огибающая голоса приглушает музыку и эмбиент
    venv = lp(np.abs(voice), 6, 1); venv = venv / max(venv.max(), 1e-6)
    duck = 1 - 0.78 * np.clip(venv * 4, 0, 1)
    sfx_st = np.stack([sfx, sfx], 1)
    mix = voice[:, None] * 1.0 + mus * duck[:, None] * 0.7 + sfx_st * (0.35 + 0.55 * duck)[:, None]
    # мягкий лимитер
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)
    mix *= 0.95 / max(np.abs(mix).max(), 1e-6)
    write_wav(os.path.join(d, 'music.wav'), mus * 0.9)
    write_wav(os.path.join(d, 'sfx.wav'), sfx_st * 0.8)
    write_wav(os.path.join(d, 'mix.wav'), mix[:int(total * SR)])
    print('mix ok', round(total, 2), 's')

if __name__ == '__main__':
    main(sys.argv[1])
