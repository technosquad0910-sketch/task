import json, os, subprocess, wave, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor

SR = 44100
D = os.path.dirname(os.path.abspath(__file__))
os.makedirs(f'{D}/work/vo', exist_ok=True)

# id, orig duration, speaker, en, ru, sfx[(offset,name)]
S = [
 (1, 8, 'max', "My name is Max. Yesterday I was broke.", "Меня зовут Макс. Вчера я был нищим.", [(0.0,'whoosh')]),
 (2, 7, 'max', "Today I have three trillion coins, a rocket, and an alien best friend. Let me explain how this happened.", "Сегодня у меня три триллиона, ракета и лучший друг инопланетянин. Сейчас объясню, как так вышло.", [(0.4,'pop'),(0.5,'ding')]),
 (3, 10, 'max', "I lived in a basement, ate instant noodles, and dreamed big.", "Я жил в подвале, ел лапшу и мечтал о большем.", [(0.2,'trombone')]),
 (4, 7, 'max', "My job paid five coins an hour.", "Работа за пять монет в час.", [(2.2,'moth')]),
 (5, 8, 'max', "And I realized: with honest work, I'd afford a rocket by the year three thousand.", "И я понял: честным трудом я куплю ракету только к три тысячному году.", [(4.5,'tick')]),
 (6, 10, 'max', "The plan was simple. Step one: hack Pentagonum.", "План был простой. Шаг первый: взломать Пентагонум.", [(0.2,'marker'),(5.0,'pop')]),
 (7, 10, 'max', "Step two: take the money from BinanCoin.", "Шаг второй: забрать деньги у БинанКоин.", [(0.3,'marker'),(4.0,'pop')]),
 (8, 10, 'max', "Step three: leave before anyone notices.", "Шаг третий: улететь, пока никто не заметил.", [(0.3,'marker'),(5.5,'bass')]),
 (9, 10, None, "", "", [(0.2,'typing'),(3.0,'typing'),(6.0,'buzz'),(8.0,'typing')]),
 (10, 10, None, "", "", [(0.5,'steps'),(5.0,'snore'),(8.0,'snore')]),
 (11, 10, 'max', "The password at Pentagonum was one two three four five six. Seriously.", "Пароль в Пентагонуме был один два три четыре пять шесть. Серьёзно.", [(0.2,'typing'),(7.2,'ding')]),
 (12, 10, 'max', "Then I got into the BinanCoin server and saw a number that made my eyes pop out: three trillion. So I pressed one button.", "Дальше я попал на сервер БинанКоин и увидел цифру, от которой у меня выпали глаза: три триллиона. Я нажал одну кнопку.", [(8.0,'cash')]),
 (13, 10, None, "", "", [(0.2,'ambient')]),
 (14, 10, 'seller', "A rocket to Mars? I've got one. Check the brakes yourself.", "Ракета на Марс? Есть. Тормоза проверяй сам.", [(0.2,'ambient')]),
 (15, 10, 'max', "I bought it without haggling. When you have three trillion, haggling is boring.", "Я купил её, не торгуясь. Когда у тебя три триллиона, торговаться скучно.", [(6.5,'clink')]),
 (16, 10, 'max', "The flight was terrifying.", "Полёт был страшный.", [(0.2,'rumble'),(0.3,'whoosh')]),
 (17, 8, 'max', "At one point a wing fell off.", "Один раз отвалилось крыло.", [(3.0,'crash')]),
 (18, 7, 'max', "But I turned the music all the way up, and suddenly everything was fine.", "Но я включил музыку на полную, и всё стало нормально.", [(0.2,'pop')]),
 (19, 10, 'max', "I thought Mars was just a desert. Instead, there's a huge city, and everyone in it plays gambling games.", "Я думал, на Марсе пустыня. А там огромный город, и в нём все играют в азартные игры.", [(0.2,'whoosh')]),
 (20, 10, 'max', "They've been sitting at the machines for a thousand years.", "Они сидят за автоматами тысячу лет.", [(0.0,'slots'),(3.0,'slots'),(6.0,'slots')]),
 (21, 7, 'max', "I sat at a table and bet everything.", "Я сел за стол и поставил всё.", [(3.0,'chips')]),
 (22, 8, 'alien', "Are you sure, Earthling?", "Ты уверен, землянин?", [(0.0,'tension')]),
 (23, 8, None, "", "", [(0.0,'drum')]),
 (24, 6, 'max', "I won. But what I won turned out not to be money at all...", "Я выиграл. Но то, что я выиграл, оказалось совсем не деньгами…", [(0.0,'scratch'),(0.1,'win')]),
 (25, 6, 'max', "To be continued.", "Продолжение в следующей серии.", [(1.5,'sting')]),
]

MODELS = {
 ('en','max'): ('en_US-ryan-high', 1.0), ('en','seller'): ('en_US-ryan-high', 0.8), ('en','alien'): ('en_US-lessac-high', 1.25),
 ('ru','max'): ('ru_RU-denis-medium', 1.0), ('ru','seller'): ('ru_RU-dmitri-medium', 0.82), ('ru','alien'): ('ru_RU-denis-medium', 1.35),
}

def tts(job):
    lang, i, who, text = job
    out = f'{D}/work/vo/{lang}_{i}.wav'
    if os.path.exists(out): return
    m = MODELS[(lang, who)][0]
    subprocess.run([sys.executable, '-m', 'piper', '-m', f'{D}/models/{m}.onnx', '-f', out], input=text.encode(), check=True, capture_output=True)

jobs = []
for (i, od, who, en, ru, sfx) in S:
    if who:
        jobs.append(('en', i, who, en)); jobs.append(('ru', i, who, ru))
with ThreadPoolExecutor(4) as ex: list(ex.map(tts, jobs))

def load(path, factor=1.0):
    w = wave.open(path); sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    n = int(len(a) / sr * SR / factor)
    a = np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a)
    return a

shots = []; t0 = 0.0
for (i, od, who, en, ru, sfx) in S:
    dens = {}; envs = {}
    for lang in ('en', 'ru'):
        if who:
            a = load(f'{D}/work/vo/{lang}_{i}.wav', MODELS[(lang, who)][1])
            dens[lang] = len(a) / SR
            w_ = int(SR / 25); n_ = len(a) // w_
            r_ = np.sqrt((a[:n_ * w_].reshape(n_, w_) ** 2).mean(1)) if n_ else np.zeros(1)
            r_ = r_ / (np.percentile(r_, 95) + 1e-9); envs[lang] = [round(float(v), 2) for v in r_]
        else: dens[lang] = 0; envs[lang] = []
    vo = max(dens.values())
    dur = max(float(od), vo + 0.9)
    shots.append(dict(id=i, start=round(t0, 3), dur=round(dur, 3), who=who, vo=round(vo, 3), vo_en=round(dens['en'], 3), vo_ru=round(dens['ru'], 3), en=en, ru=ru, sfx=sfx, env_en=envs['en'], env_ru=envs['ru']))
    t0 += dur
json.dump(dict(total=round(t0, 3), shots=shots), open(f'{D}/work/shots.json', 'w'), ensure_ascii=False, indent=1)
print('total', t0)

# ---------- synth ----------
N = int((t0 + 1) * SR)
rng = np.random.default_rng(7)
def env(n, a=0.005, d=0.2):
    e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na); e *= np.exp(-np.arange(n) / SR / d); return e
def tone(f, d, kind='sine', dec=0.2, vol=1.0):
    n = int(d * SR); t = np.arange(n) / SR
    if kind == 'sine': w = np.sin(2 * np.pi * f * t)
    elif kind == 'square': w = np.sign(np.sin(2 * np.pi * f * t)) * 0.6
    elif kind == 'tri': w = 2 * np.abs(2 * ((f * t) % 1) - 1) - 1
    else: w = 2 * ((f * t) % 1) - 1
    return w * env(n, 0.004, dec) * vol
def noise(d, dec=0.1, vol=1.0, lp=0):
    n = int(d * SR); x = rng.standard_normal(n)
    if lp > 1: x = np.convolve(x, np.ones(lp) / lp, mode='same')
    return x * env(n, 0.002, dec) * vol
def sweep(f0, f1, d, vol=1.0, kind='sine'):
    n = int(d * SR); f = np.linspace(f0, f1, n); ph = 2 * np.pi * np.cumsum(f) / SR
    w = np.sin(ph) if kind == 'sine' else np.sign(np.sin(ph)) * 0.5
    return w * np.sin(np.linspace(0, np.pi, n)) * vol

def mix(*a):
    n = max(len(x) for x in a); o = np.zeros(n)
    for x in a: o[:len(x)] += x
    return o

def sfxwave(name):
    if name == 'ding': return tone(1318, .5, 'sine', .25, .6) + tone(1975, .5, 'sine', .2, .3)
    if name == 'pop': return sweep(300, 900, .12, .7)
    if name == 'whoosh': return np.convolve(rng.standard_normal(int(1.2 * SR)), np.ones(30) / 30, mode='same') * np.sin(np.linspace(0, np.pi, int(1.2 * SR))) * .8
    if name == 'trombone':
        return np.concatenate([tone(f, .45, 'saw', .6, .35) for f in (233, 220, 208, 196)])
    if name == 'moth': return sum(sweep(2000 + 300 * k, 2600, .5, .08) for k in range(3))
    if name == 'tick': return np.concatenate([tone(1000, .05, 'sine', .02, .5), np.zeros(int(.45 * SR))] * 4)
    if name == 'marker': return noise(.5, .3, .25, 8)
    if name == 'bass': return mix(tone(60, 1.0, 'sine', .5, 1.0), noise(.3, .08, .5, 20))
    if name == 'typing': return np.concatenate([np.concatenate([noise(.03, .02, .5, 5), np.zeros(int(rng.uniform(.04, .13) * SR))]) for _ in range(24)])
    if name == 'buzz': return tone(110, .6, 'square', .5, .5)
    if name == 'steps': return np.concatenate([np.concatenate([noise(.06, .04, .8, 40), np.zeros(int(.4 * SR))]) for _ in range(10)])
    if name == 'snore': return np.concatenate([sweep(90, 140, .8, .5, 'saw'), np.zeros(int(.4 * SR)), sweep(140, 80, .8, .5, 'saw')])
    if name == 'cash': return np.concatenate([tone(2093, .1, 'sine', .08, .5), np.zeros(int(.05 * SR))] * 3 + [tone(1568, .8, 'sine', .4, .6), noise(.6, .3, .3, 3)])
    if name == 'clink': return mix(*[np.pad(tone(2500 + 500 * k, .25, 'sine', .08, .3), (int(k * .07 * SR), 0)) for k in range(5)])
    if name == 'rumble': return noise(2.5, 1.5, .8, 120)
    if name == 'crash': return mix(noise(.9, .4, 1.0, 4), tone(80, .6, 'saw', .3, .6))
    if name == 'slots': return np.concatenate([np.concatenate([tone(800 + 100 * (k % 4), .06, 'square', .04, .25), np.zeros(int(.06 * SR))]) for k in range(20)])
    if name == 'chips': return np.concatenate([noise(.04, .02, .6, 6) if k % 2 == 0 else np.zeros(int(.07 * SR)) for k in range(12)])
    if name == 'tension': return sweep(110, 160, 2.0, .35, 'square')
    if name == 'drum': return np.concatenate([np.concatenate([noise(.12, .09, .7, 60), np.zeros(int((.5 - k * .03) * SR))]) for k in range(12)])
    if name == 'scratch': return sweep(1500, 200, .35, .7, 'square')
    if name == 'win': return np.concatenate([tone(f, .18, 'square', .1, .4) for f in (523, 659, 784, 1047, 784, 1047, 1319)])
    if name == 'sting': return tone(220, 1.2, 'saw', .5, .5) + tone(277, 1.2, 'saw', .5, .4) + tone(330, 1.2, 'saw', .5, .4)
    if name == 'ambient': return noise(2.0, 1.2, .08, 400)
    return np.zeros(100)

def place(buf, a, at, vol=1.0):
    s = int(at * SR)
    if s >= len(buf): return
    e = min(len(buf), s + len(a)); buf[s:e] += a[:e - s] * vol

# music: A minor chiptune loop
bpm = 118; beat = 60 / bpm
mus = np.zeros(N)
bass_notes = [110, 110, 87.3, 87.3, 130.8, 130.8, 98, 98]
arp = [[220, 262, 330, 262], [220, 262, 349, 262], [262, 330, 392, 330], [247, 294, 392, 294]]
b = 0.0; bar = 0
while b < t0 + 1:
    for k in range(8):
        place(mus, tone(bass_notes[(bar * 2 + k // 4) % 8 if False else (bar % 4) * 2 + (k // 4)], beat / 2 * 0.95, 'tri', .3, .5), b + k * beat / 2)
    for k in range(8):
        place(mus, tone(arp[bar % 4][k % 4] * 2, beat / 2 * 0.9, 'square', .12, .18), b + k * beat / 2)
    for k in range(4):
        place(mus, noise(.08, .05, .35, 30) if k % 2 == 1 else tone(55, .15, 'sine', .08, .8), b + k * beat)
    b += beat * 4; bar += 1

for lang in ('en', 'ru'):
    track = np.zeros(N)
    place(track, mus, 0, 0.16)
    for sh in shots:
        for (off, name) in sh['sfx']:
            place(track, sfxwave(name), sh['start'] + off, 0.55)
        if sh['who']:
            a = load(f'{D}/work/vo/{lang}_{sh["id"]}.wav', MODELS[(lang, sh['who'])][1])
            place(track, a, sh['start'] + 0.3, 1.0)
    track /= max(1.0, np.abs(track).max() / 0.95)
    pcm = (track * 32767).astype(np.int16)
    w = wave.open(f'{D}/work/audio_{lang}.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes()); w.close()
print('audio ok')
