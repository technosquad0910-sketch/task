import json, os, subprocess, wave, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor
EP = int(sys.argv[1]); LANG = sys.argv[2]
SR = 44100
D = os.path.dirname(os.path.abspath(__file__))
OUT = f'{D}/work3/ep{EP}_{LANG}'; os.makedirs(f'{OUT}/vo', exist_ok=True)

EP1 = [
 (1, 5.2, 'max', "Someone hacked my account and ordered five hundred pizzas!", "Кто-то взломал мой аккаунт и заказал пятьсот пицц!", [(0.0, 'doorbell'), (0.9, 'crash')]),
 (2, 4.6, 'pizza', "Delivery for Max! Sign here, please.", "Доставка для Макса! Распишитесь, пожалуйста.", [(0.0, 'whoosh')]),
 (3, 3.8, 'max', "I did not order these!", "Я этого не заказывал!", [(0.4, 'gasp')]),
 (4, 4.6, 'max', "Fine. Time to hack the hacker.", "Ладно. Пора взломать хакера.", [(2.5, 'pop'), (2.9, 'typing')]),
 (5, 4.8, 'hacker', "Too slow, Max. Catch me if you can.", "Слишком медленно, Макс. Попробуй поймай.", [(0.0, 'ding'), (0.3, 'buzz')]),
 (6, 5.0, 'max', "Dodging firewalls!", "Уворачиваюсь от файрволов!", [(0.0, 'whoosh'), (1.5, 'zap'), (2.6, 'zap'), (3.7, 'zap')]),
 (7, 4.6, 'max', "Password... please?", "Пароль... пожалуйста?", [(1.8, 'typing'), (3.1, 'win')]),
 (8, 3.2, None, "", "", [(0.0, 'typing'), (2.2, 'ding')]),
 (9, 4.4, 'max', "Trace complete... location... my house?!", "Трассировка завершена... местоположение... мой дом?!", [(0.0, 'tension')]),
 (10, 3.4, 'max', "Leo?!", "Лео?!", [(0.8, 'door')]),
 (11, 4.4, 'leo', "Surprise! Happy birthday, Max!", "Сюрприз! С днём рождения, Макс!", [(0.0, 'horn'), (0.2, 'pop')]),
 (12, 5.6, 'leo', "I just wanted a party. I used your card. Sorry!", "Я просто хотел устроить праздник. Я взял твою карту. Прости!", []),
 (13, 5.6, 'dad', "Who ordered five hundred pizzas?!", "Кто заказал пятьсот пицц?!", [(0.0, 'sting')]),
]
EP2 = [
 (1, 5.0, 'dad', "You are both grounded! No computers for a week!", "Вы оба наказаны! Неделю без компьютеров!", [(0.0, 'sting')]),
 (2, 5.0, 'leo', "Psst. Let's hack Dad's computer and delete the bill.", "Псс. Давай взломаем папин компьютер и удалим счёт.", [(1.3, 'pop')]),
 (3, 3.8, 'max', "Hack Dad? Challenge accepted.", "Взломать папу? Вызов принят.", [(2.4, 'pop')]),
 (4, 4.6, 'max', "Password... one, two, three, four?", "Пароль... один, два, три, четыре?", [(1.2, 'typing'), (2.9, 'buzz')]),
 (5, 3.6, 'leo', "Try pizza!", "Попробуй «пицца»!", [(0.0, 'ding')]),
 (6, 4.2, 'max', "Pizza?! Seriously?!", "Пицца?! Серьёзно?!", [(0.7, 'typing'), (2.5, 'win')]),
 (7, 5.0, 'max', "Deleting the bill!", "Удаляю счёт!", [(0.0, 'whoosh'), (1.5, 'zap'), (2.6, 'zap'), (3.7, 'zap')]),
 (8, 4.2, 'dad', "Hello, kids.", "Привет, ребята.", [(0.45, 'sting')]),
 (9, 4.4, 'max', "Dad?! You're ANONYMOUS?!", "Папа?! Ты и есть АНОНИМ?!", [(0.0, 'gasp')]),
 (10, 4.8, 'dad', "Who do you think taught you to hack?", "А кто, по-вашему, научил вас взламывать?", []),
 (11, 6.0, 'dad', "Now go clean up five hundred pizza boxes!", "А теперь идите убирать пятьсот коробок из-под пиццы!", [(2.1, 'crash'), (2.9, 'crash'), (3.6, 'crash')]),
]
RAW = EP1 if EP == 1 else EP2
S = [(i, (5.6 if (EP == 1 and LANG == 'ru' and i == 7) else b), w, (en if LANG == 'en' else ru), sf) for (i, b, w, en, ru, sf) in RAW]
MODELS = ({'max': ('en_US-ryan-high', 1.0), 'pizza': ('en_US-ryan-high', 0.9), 'hacker': ('en_US-ryan-high', 0.72), 'leo': ('en_US-lessac-high', 1.22), 'dad': ('en_US-ryan-high', 0.82)} if LANG == 'en' else
          {'max': ('ru_RU-denis-medium', 1.0), 'pizza': ('ru_RU-dmitri-medium', 1.0), 'hacker': ('ru_RU-denis-medium', 0.72), 'leo': ('ru_RU-denis-medium', 1.3), 'dad': ('ru_RU-dmitri-medium', 0.86)})

def tts(job):
    i, who, text = job
    out = f'{OUT}/vo/{i}.wav'
    if os.path.exists(out): return
    subprocess.run([sys.executable, '-m', 'piper', '-m', f'{D}/models/{MODELS[who][0]}.onnx', '-f', out], input=text.encode(), check=True, capture_output=True)
with ThreadPoolExecutor(4) as ex: list(ex.map(tts, [(i, w, t) for (i, b, w, t, s) in S if w]))

def load(path, factor=1.0):
    w = wave.open(path); sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    n = int(len(a) / sr * SR / factor)
    return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a)

shots = []; t0 = 0.0
for (i, base, who, text, sfx) in S:
    a = load(f'{OUT}/vo/{i}.wav', MODELS[who][1]) if who else np.zeros(1)
    vo = len(a) / SR if who else 0
    env = []
    if who:
        w_ = int(SR / 25); n_ = len(a) // w_
        r_ = np.sqrt((a[:n_ * w_].reshape(n_, w_) ** 2).mean(1)); r_ = r_ / (np.percentile(r_, 95) + 1e-9); env = [round(float(v), 2) for v in r_]
    dur = max(base, vo + 0.8)
    shots.append(dict(id=i, start=round(t0, 3), dur=round(dur, 3), who=who, vo=round(vo, 3), text=text, sfx=sfx, env=env))
    t0 += dur
json.dump(dict(total=round(t0, 3), shots=shots), open(f'{OUT}/shots.json', 'w'), indent=1)
print('total', t0)
N = int((t0 + 1) * SR); rng = np.random.default_rng(3)
def env_(n, a=0.005, d=0.2):
    e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na); e *= np.exp(-np.arange(n) / SR / d); return e
def tone(f, d, kind='sine', dec=0.2, vol=1.0):
    n = int(d * SR); t = np.arange(n) / SR
    if kind == 'sine': w = np.sin(2 * np.pi * f * t)
    elif kind == 'square': w = np.sign(np.sin(2 * np.pi * f * t)) * 0.6
    elif kind == 'tri': w = 2 * np.abs(2 * ((f * t) % 1) - 1) - 1
    else: w = 2 * ((f * t) % 1) - 1
    return w * env_(n, 0.004, dec) * vol
def noise(d, dec=0.1, vol=1.0, lp=0):
    n = int(d * SR); x = rng.standard_normal(n)
    if lp > 1: x = np.convolve(x, np.ones(lp) / lp, mode='same')
    return x * env_(n, 0.002, dec) * vol
def sweep(f0, f1, d, vol=1.0, kind='sine'):
    n = int(d * SR); f = np.linspace(f0, f1, n); ph = 2 * np.pi * np.cumsum(f) / SR
    w = np.sin(ph) if kind == 'sine' else np.sign(np.sin(ph)) * 0.5
    return w * np.sin(np.linspace(0, np.pi, n)) * vol
def mix(*a):
    n = max(len(x) for x in a); o = np.zeros(n)
    for x in a: o[:len(x)] += x
    return o
def place(buf, a, at, vol=1.0):
    s = int(at * SR)
    if s >= len(buf): return
    e = min(len(buf), s + len(a)); buf[s:e] += a[:e - s] * vol

def sfxwave(name):
    if name == 'ding': return mix(tone(1318, .5, 'sine', .25, .6), tone(1975, .5, 'sine', .2, .3))
    if name == 'doorbell': return np.concatenate([tone(880, .5, 'sine', .35, .7), tone(660, .8, 'sine', .5, .7)])
    if name == 'pop': return sweep(300, 900, .12, .7)
    if name == 'whoosh': return np.convolve(rng.standard_normal(int(1.0 * SR)), np.ones(30) / 30, mode='same') * np.sin(np.linspace(0, np.pi, int(1.0 * SR))) * .8
    if name == 'typing': return np.concatenate([np.concatenate([noise(.03, .02, .5, 5), np.zeros(int(rng.uniform(.04, .12) * SR))]) for _ in range(24)])
    if name == 'buzz': return tone(110, .6, 'square', .5, .5)
    if name == 'crash': return mix(noise(.9, .4, 1.0, 4), tone(80, .6, 'saw', .3, .6))
    if name == 'gasp': return sweep(300, 900, .25, .5, 'sine') + 0 if False else noise(.3, .15, .5, 12)
    if name == 'zap': return mix(sweep(1800, 200, .25, .5, 'square'), noise(.15, .08, .3, 3))
    if name == 'win': return np.concatenate([tone(f, .16, 'square', .1, .4) for f in (523, 659, 784, 1047, 1319)])
    if name == 'tension': return sweep(110, 170, 2.0, .35, 'square')
    if name == 'door': return sweep(300, 120, .9, .5, 'saw')
    if name == 'horn': return sweep(500, 1100, .5, .45, 'square')
    if name == 'sting': return mix(tone(220, 1.2, 'saw', .5, .5), tone(277, 1.2, 'saw', .5, .4), tone(330, 1.2, 'saw', .5, .4))
    return np.zeros(100)

bpm = 128; beat = 60 / bpm; mus = np.zeros(N)
bass = [110, 110, 87.3, 87.3, 130.8, 130.8, 98, 98]
arp = [[220, 262, 330, 262], [220, 262, 349, 262], [262, 330, 392, 330], [247, 294, 392, 294]]
b = 0.0; bar = 0
while b < t0 + 1:
    for k in range(8):
        place(mus, tone(bass[(bar % 4) * 2 + k // 4], beat / 2 * .95, 'tri', .3, .5), b + k * beat / 2)
        place(mus, tone(arp[bar % 4][k % 4] * 2, beat / 2 * .9, 'square', .12, .16), b + k * beat / 2)
    for k in range(4):
        place(mus, noise(.08, .05, .35, 30) if k % 2 else tone(55, .15, 'sine', .08, .8), b + k * beat)
    b += beat * 4; bar += 1

track = np.zeros(N); place(track, mus, 0, 0.15)
for sh in shots:
    for (off, name) in sh['sfx']: place(track, sfxwave(name), sh['start'] + off, 0.55)
    if sh['who']: place(track, load(f'{OUT}/vo/{sh["id"]}.wav', MODELS[sh['who']][1]), sh['start'] + 0.3, 1.0)
track /= max(1.0, np.abs(track).max() / 0.95)
w = wave.open(f'{OUT}/audio.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((track * 32767).astype(np.int16).tobytes()); w.close()
print('audio ok')
