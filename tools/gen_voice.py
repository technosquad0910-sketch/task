#!/usr/bin/env python3
"""Generate hero + announcer voice lines for Legends of Eternity.

Reads the (original) script in data/voice.json, synthesises each line with the
Kokoro-82M TTS model (Apache-2.0, run locally via onnxruntime), gives every
hero a sound of their own (pitch, EQ, distortion, layers, reverb), loudness
normalises to about -16 LUFS with a -1 dBFS peak ceiling and writes mono MP3s
to assets/audio/voice/<id>.mp3. Durations are written back into voice.json.

Setup:  tools/fetch_kokoro.sh /tmp/kokoro
Run:    /tmp/kokoro/venv/bin/python tools/gen_voice.py --kokoro /tmp/kokoro [--only grak]
Needs ffmpeg with the rubberband filter.
"""
import argparse, glob, json, os, subprocess, sys, tempfile, zlib
import numpy as np
import soundfile as sf
from scipy.signal import fftconvolve, butter, sosfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 24000
MAX_SPEECH = 1.9      # seconds of speech before the reverb tail
TAIL = 0.45           # max reverb tail kept after speech
TARGET_LUFS = -16.0
BITRATE = '64k'

# Per-voice character. pitch = semitones (rubberband, tempo preserved);
# eq = ffmpeg filter chain; drive = tanh distortion amount; layer = (semitones, gain)
# extra pitched copies mixed in; noise = whisper-noise gain following the envelope;
# rev = (decay seconds, wet mix, brightness Hz); echo = (delay s, gain).
FX = {
    'kaelen': dict(pitch=-0.5, eq='equalizer=f=220:t=q:w=1:g=2,equalizer=f=3000:t=q:w=1:g=3', rev=(0.9, 0.16, 6000)),
    'lyra':   dict(pitch=1.0, eq='highpass=f=120,highshelf=f=7000:g=5,equalizer=f=400:t=q:w=1:g=-2',
                   chorus='chorus=0.7:0.9:40:0.25:0.3:2', rev=(1.4, 0.24, 9000)),
    'thorne': dict(pitch=-3.5, eq='lowshelf=f=160:g=5,lowpass=f=7000,equalizer=f=2500:t=q:w=1:g=2', rev=(2.0, 0.30, 3500)),
    'vex':    dict(pitch=0.0, eq='highpass=f=260,highshelf=f=5500:g=4,equalizer=f=1000:t=q:w=1:g=-3', noise=0.22, rev=(0.35, 0.08, 7000)),
    'seren':  dict(pitch=1.0, eq='highpass=f=110,highshelf=f=6000:g=3', echo=(0.19, 0.22), rev=(0.8, 0.12, 8000)),
    'mira':   dict(pitch=0.5, eq='lowshelf=f=250:g=1.5,highshelf=f=7000:g=2', chorus='chorus=0.8:0.9:35:0.2:0.25:1.5', rev=(1.1, 0.2, 7000)),
    'grak':   dict(pitch=-4.0, layer=[(-12, 0.35)], drive=5.0, eq='lowshelf=f=180:g=4,equalizer=f=1200:t=q:w=1:g=3,lowpass=f=6500', rev=(0.6, 0.12, 4000)),
    'nyx':    dict(pitch=-1.0, layer=[(-12, 0.45), (7, 0.12)], eq='lowpass=f=8500,equalizer=f=300:t=q:w=1:g=2',
                   flanger='flanger=delay=2:depth=3:regen=20:speed=0.4', rev=(2.4, 0.34, 3000)),
    'bram':   dict(pitch=-2.0, drive=1.6, eq='lowshelf=f=150:g=4,equalizer=f=2200:t=q:w=1:g=2', rev=(1.3, 0.2, 4500)),
    'ryn':    dict(pitch=1.5, eq='highpass=f=160,equalizer=f=2600:t=q:w=1:g=4', echo=(0.09, 0.15), rev=(0.3, 0.06, 8000)),
    'announcer': dict(pitch=-1.0, eq='lowshelf=f=120:g=3,equalizer=f=3200:t=q:w=1:g=3',
                      comp='acompressor=threshold=-20dB:ratio=3:attack=5:release=80', rev=(1.6, 0.2, 6000)),
}


def ff(args, inp=None, level='error'):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', level, '-y'] + args, capture_output=True, input=inp)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode()[-800:])
    return r


def ff_filter(x, chain):
    """Run a mono float signal through an ffmpeg filter chain."""
    if not chain:
        return x
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, 'a.wav'), os.path.join(d, 'b.wav')
        sf.write(a, x.astype(np.float32), SR, subtype='FLOAT')
        ff(['-i', a, '-af', chain + f',aresample={SR}', '-ac', '1', '-c:a', 'pcm_f32le', b])
        y, _ = sf.read(b, dtype='float32')
    return y


def pitch(x, semis):
    if abs(semis) < 0.01:
        return x
    y = ff_filter(x, f'rubberband=pitch={2 ** (semis / 12):.5f}:formant=shifted')
    return y[:len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)))


def trim(x, thr_db=-42, pad=0.03):
    env = np.abs(x)
    thr = 10 ** (thr_db / 20) * max(env.max(), 1e-6)
    idx = np.where(env > thr)[0]
    if not len(idx):
        return x
    a = max(0, idx[0] - int(pad * SR)); b = min(len(x), idx[-1] + int(pad * SR))
    return x[a:b]


def envelope(x, ms=15):
    n = max(1, int(SR * ms / 1000))
    return np.convolve(np.abs(x), np.ones(n) / n, mode='same')


def reverb_ir(decay, bright, rng):
    n = int(SR * decay)
    t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-6.9 * t / decay)       # -60 dB at `decay`
    ir = sosfilt(butter(2, min(bright, SR / 2 - 100) / (SR / 2), 'low', output='sos'), ir)
    pre = int(0.018 * SR)
    ir = np.concatenate([np.zeros(pre), ir])
    for d, g in ((0.011, 0.5), (0.023, 0.35), (0.037, 0.25)):     # early reflections
        ir[int(d * SR)] += g * (1 if rng.random() > 0.5 else -1)
    return ir / np.sqrt(np.sum(ir ** 2))


def process(x, fx, rng):
    x = trim(x)
    speech_len = len(x)
    x = np.pad(x, (0, int(TAIL * SR)))
    base = pitch(x, fx.get('pitch', 0))
    for semis, g in fx.get('layer', []):
        base = base + g * pitch(x, fx.get('pitch', 0) + semis)
    x = base
    if fx.get('drive'):
        d = fx['drive']
        x = np.tanh(d * x / (np.abs(x).max() + 1e-9)) / np.tanh(d)
    chain = ','.join(c for c in (fx.get('eq'), fx.get('chorus'), fx.get('flanger'), fx.get('comp')) if c)
    x = ff_filter(x, chain)
    if fx.get('noise'):   # breathy whisper: band-passed noise riding the voice envelope
        nz = sosfilt(butter(2, [2500 / (SR / 2), 9000 / (SR / 2)], 'band', output='sos'), rng.standard_normal(len(x)))
        x = x + fx['noise'] * nz / (np.abs(nz).max() + 1e-9) * envelope(x) / (envelope(x).max() + 1e-9)
    if fx.get('echo'):
        dly, g = fx['echo']; n = int(dly * SR)
        e = np.zeros_like(x); e[n:] = x[:-n]
        e2 = np.zeros_like(x); e2[2 * n:] = x[:-2 * n]
        x = x + g * e + g * g * e2
    if fx.get('rev'):
        decay, wet, bright = fx['rev']
        ir = reverb_ir(decay, bright, rng)
        w = fftconvolve(x, ir)[:len(x)]
        w *= np.sqrt(np.mean(x ** 2)) / (np.sqrt(np.mean(w ** 2)) + 1e-9)
        x = (1 - wet * 0.5) * x + wet * w
    # trim the tail: keep speech + up to TAIL of decay, cut once it is quiet, fade out
    x = x[:speech_len + int(TAIL * SR)]
    env = envelope(x, 30)
    quiet = np.where(env[speech_len:] < env.max() * 10 ** (-40 / 20))[0]
    end = speech_len + (quiet[0] if len(quiet) else len(x) - speech_len)
    x = x[:min(len(x), max(end, speech_len + int(0.12 * SR)))]
    f = min(len(x), int(0.08 * SR))
    x[-f:] *= np.linspace(1, 0, f)
    fi = int(0.005 * SR); x[:fi] *= np.linspace(0, 1, fi)
    return x, speech_len / SR


def encode(x, out):
    with tempfile.TemporaryDirectory() as d:
        a = os.path.join(d, 'a.wav')
        sf.write(a, x.astype(np.float32), SR, subtype='FLOAT')
        r = ff(['-i', a, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], level='info')
        txt = r.stderr.decode()
        meas = json.loads(txt[txt.rindex('{'):txt.rindex('}') + 1])
        gain = TARGET_LUFS - float(meas['input_i'])
        ff(['-i', a, '-af', f'volume={gain:.2f}dB,alimiter=limit=0.84:level=false:attack=3:release=40,aresample={SR}',
            '-ac', '1', '-c:a', 'libmp3lame', '-b:a', BITRATE, out])
    return float(meas['input_i']) + gain


def regen_filter(args, gid, line):
    return not args.ids or line['id'] in args.ids


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kokoro', default='/tmp/kokoro', help='dir with kokoro-q8.onnx and voices/*.bin (tools/fetch_kokoro.sh)')
    ap.add_argument('--only', default=None, help='hero id or "announcer"')
    ap.add_argument('ids', nargs='*', help='only regenerate these line ids')
    args = ap.parse_args()
    from kokoro_onnx import Kokoro

    vfile = os.path.join(args.kokoro, 'voices.npz')
    if not os.path.exists(vfile):
        v = {os.path.basename(f)[:-4]: np.fromfile(f, dtype=np.float32).reshape(-1, 1, 256)
             for f in glob.glob(os.path.join(args.kokoro, 'voices', '*.bin'))}
        np.savez(vfile, **v)
    tts = Kokoro(os.path.join(args.kokoro, 'kokoro-q8.onnx'), vfile)

    man_path = os.path.join(ROOT, 'data', 'voice.json')
    man = json.load(open(man_path))
    groups = [(hid, h) for hid, h in man['heroes'].items()] + [('announcer', man['announcer'])]
    os.makedirs(os.path.join(ROOT, 'assets', 'audio', 'voice'), exist_ok=True)
    for gid, g in groups:
        if args.only and args.only != gid:
            continue
        fx = FX[gid]
        for kind, line in g['lines'].items():
            if not regen_filter(args, gid, line):
                continue
            rng = np.random.default_rng(zlib.crc32(line["id"].encode()))
            speed = line.get('speed', g.get('speed', 1.0))
            while True:
                s, sr = tts.create(line['text'], voice=g['voice'], speed=speed, lang='en-us')
                assert sr == SR
                speech = len(trim(np.asarray(s, dtype=np.float32))) / SR
                if speech <= MAX_SPEECH or speed >= 1.35:
                    break
                speed = min(1.35, speed * speech / MAX_SPEECH + 0.02)
            y, speech = process(np.asarray(s, dtype=np.float32), fx, rng)
            out = os.path.join(ROOT, 'assets', line['file'])
            lufs = encode(y, out)
            line['dur'] = round(len(y) / SR, 2)
            print(f'{line["id"]:22s} {g["voice"]:12s} speed {speed:.2f} speech {speech:.2f}s clip {len(y)/SR:.2f}s ~{lufs:.1f} LUFS  "{line["text"]}"')
            sys.stdout.flush()
    json.dump(man, open(man_path, 'w'), indent=1)


if __name__ == '__main__':
    main()
