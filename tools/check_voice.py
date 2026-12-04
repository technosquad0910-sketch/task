#!/usr/bin/env python3
"""Verify the generated voice clips listed in data/voice.json.

For every line: file exists, ffprobe duration, decoded peak (dBFS) and RMS.
With --whisper <ctranslate2 model dir> (needs `pip install faster-whisper`)
each clip is also transcribed and compared to the script text as an
intelligibility check (this is a "listening" substitute, not a quality score).
Exit code 1 if a file is missing, too long, clipping, or (with --whisper)
badly misheard.
"""
import argparse, difflib, json, os, re, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def decode(path, sr=16000):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def norm(t):
    return re.sub(r'[^a-z ]', '', t.lower().replace("'em", 'them').replace('-', ' ')).split()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--whisper', default=None)
    a = ap.parse_args()
    man = json.load(open(os.path.join(ROOT, 'data', 'voice.json')))
    lines = [l for h in man['heroes'].values() for l in h['lines'].values()] + list(man['announcer']['lines'].values())
    model = None
    if a.whisper:
        from faster_whisper import WhisperModel
        model = WhisperModel(a.whisper, device='cpu', compute_type='int8')
    bad, total, sims = 0, 0, []
    for l in lines:
        p = os.path.join(ROOT, 'assets', l['file'])
        if not os.path.exists(p):
            print('MISSING', l['id']); bad += 1; continue
        total += os.path.getsize(p)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p],
                                   capture_output=True, text=True).stdout)
        x = decode(p, 24000)
        peak = 20 * np.log10(np.abs(x).max() + 1e-9)
        rms = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
        flag = ''
        if dur > 2.3: flag += ' LONG'
        if peak > -0.5: flag += ' CLIP'
        heard = ''
        if model:
            segs, _ = model.transcribe(decode(p), language='en', beam_size=5, initial_prompt='Legends of Eternity. Grak. Sunspire. Wyrm. Golem.')
            heard = ' '.join(s.text.strip() for s in segs)
            sim = difflib.SequenceMatcher(None, norm(l['text']), norm(heard)).ratio()
            sims.append(sim)
            if sim < 0.5: flag += ' MISHEARD'
            heard = f' sim {sim:.2f} heard "{heard}"'
        if flag: bad += 1
        print(f'{l["id"]:20s} {dur:5.2f}s peak {peak:6.2f} dBFS rms {rms:6.1f} dB{heard}{flag}')
    print(f'{len(lines)} clips, {total / 1024:.0f} KiB total, {bad} flagged' + (f', mean transcript similarity {np.mean(sims):.2f}' if sims else ''))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
