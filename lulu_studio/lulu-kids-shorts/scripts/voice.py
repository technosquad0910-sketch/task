#!/usr/bin/env python3
"""Lulu's voice: a natural, warm ~7-9-year-old girl (Kokoro TTS + child formant shift). No autotune.
Each lyric line is spoken naturally, starting on its downbeat; counting lines put one word on each beat.
Usage: python voice.py song.json WORKDIR      -> WORKDIR/vocal.wav, WORKDIR/timing.json
Settings below are the user's approved ones - change only if the user asks."""
import json, os, re, sys, warnings
from pathlib import Path
import numpy as np, soundfile as sf
warnings.filterwarnings('ignore')
os.environ.setdefault('TOKENIZERS_PARALLELISM', 'false')

SR = 24000
# Characters: Kokoro voice blend + child shift (formant, pitch, intonation range). Lulu = the user's approved voice.
SPEAKERS = {
    'lulu': {'voice': 'af_heart:60,af_bella:40', 'formant': 1.17, 'pitch_hz': 300, 'range': 1.3, 'speed': 0.95},  # girl
    'bobo': {'voice': 'af_heart:50,am_puck:50', 'formant': 1.15, 'pitch_hz': 265, 'range': 1.3, 'speed': 0.97},   # boy (kid_boy preset)
}
# Alternative voice for a variant video (default stays Lulu): LULU_VOICE='af_kore:50,af_nicole:50'
# LULU_KID='{"formant": 1.12, "pitch_hz": 255, "range": 1.35}'   (formant 1.0 + pitch_hz 0 = unchanged adult voice)
if os.environ.get('LULU_VOICE'): SPEAKERS['lulu'] = {**SPEAKERS['lulu'], 'voice': os.environ['LULU_VOICE']}
if os.environ.get('LULU_KID'): SPEAKERS['lulu'] = {**SPEAKERS['lulu'], **json.loads(os.environ['LULU_KID'])}
VOICE, KID = SPEAKERS['lulu']['voice'], SPEAKERS['lulu']      # kept for reference
INTRO_BARS, OUTRO_BARS, BEATS_PER_LINE = 2, 2, 8

_PIPE = None
class Lulu:
    """One character's voice (default: Lulu). The Kokoro model is loaded once and shared."""
    def __init__(self, who='lulu'):
        global _PIPE
        import torch
        from kokoro import KPipeline, KModel
        if _PIPE is None:
            torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
            model = KModel(repo_id='hexgrad/Kokoro-82M').eval()
            _PIPE = KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M', model=model)
        self.pipe, self.cfg = _PIPE, SPEAKERS[who]
        parts = [p.split(':') for p in self.cfg['voice'].split(',')]
        tot = sum(float(w) for _, w in parts)
        self.voice = sum(self.pipe.load_voice(n) * (float(w) / tot) for n, w in parts)

    def say(self, text, speed):
        KID = self.cfg
        import parselmouth
        from parselmouth.praat import call
        audio, words, off = [], [], 0.0
        for r in self.pipe(text, voice=self.voice, speed=speed, split_pattern=None):
            a = r.audio.cpu().numpy()
            for tk in (r.tokens or []):
                if tk.start_ts is not None and re.search(r'[A-Za-z0-9]', tk.text):
                    words.append((tk.text, off + tk.start_ts, off + (tk.end_ts or tk.start_ts)))
            audio.append(a); off += len(a) / SR
        a = np.concatenate(audio).astype(np.float64)
        peak = np.abs(a).max() or 1.0
        snd = call(parselmouth.Sound(a, sampling_frequency=SR), 'Change gender', 75, 600, KID['formant'], KID['pitch_hz'], KID['range'], 1.0)
        a = snd.values[0]; a = a / (np.abs(a).max() + 1e-9) * peak       # same duration -> timestamps still valid
        thr = 0.02 * np.abs(a).max(); idx = np.where(np.abs(a) > thr)[0]
        s, e = max(0, idx[0] - int(0.02 * SR)), min(len(a), idx[-1] + int(0.06 * SR))
        a = a[s:e].astype(np.float32); f = int(0.008 * SR); a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
        return a, [(w, ws - s / SR, we - s / SR) for w, ws, we in words]

def main(song_path, work):
    song = json.loads(Path(song_path).read_text(encoding='utf-8'))
    work = Path(work); work.mkdir(parents=True, exist_ok=True)
    beat = 60 / song.get('bpm', 104)
    intro = INTRO_BARS * 4 * beat
    nlines = len(song['lines'])
    dur = intro + (nlines * BEATS_PER_LINE + OUTRO_BARS * 4) * beat + 1.5
    N = int(dur * SR) + SR
    tracks = {}
    def place(a, t, who='lulu'):
        v = tracks.setdefault(who, np.zeros(N, np.float32)); i = int(round(t * SR)); v[i:i + len(a)] += a[:N - i]
    voices = {}
    def V(who):
        if who not in voices: voices[who] = Lulu(who)
        return voices[who]
    whos = lambda x: list(SPEAKERS) if x == 'both' else [x or 'lulu']
    words, events = [], []
    norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
    for li, line in enumerate(song['lines']):
        t0 = intro + li * BEATS_PER_LINE * beat
        who = line.get('who', 'lulu')
        if line.get('count'):   # one word per beat, cut from one natural utterance
          for wi, w1 in enumerate(whos(who)):
            a, ws = V(w1).say(line['text'], 0.9)
            for k, (w, s, e) in enumerate(ws):
                s0 = max(0.0, s - 0.03); e0 = ws[k + 1][1] - 0.03 if k + 1 < len(ws) else len(a) / SR
                seg = a[int(s0 * SR):int(e0 * SR)].copy(); f = min(len(seg) // 4, int(0.01 * SR))
                if f: seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f)
                tk = t0 + k * beat; place(seg, tk - 0.02, w1)
                if wi: continue
                words.append({'line': li, 'who': who, 'text': w, 'start': round(tk, 3), 'end': round(tk + e - s, 3)})
                nums = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
                lab = str(nums.index(norm(w)) + 1) if norm(w) in nums else w.strip(',.!?').upper()
                events.append({'t': round(tk, 3), 'type': 'count', 'item': k, 'label': lab})
            pass
        if line.get("count"): continue
        span = (BEATS_PER_LINE - 2) * beat - 0.35            # the line plus a breath before the next one
        for wi, w1 in enumerate(whos(who)):
            sp0 = SPEAKERS[w1]['speed']
            a, ws = V(w1).say(line['text'], sp0)
            speed = float(np.clip(sp0 * (len(a) / SR) / (span * 0.9), 0.78, 1.05))
            a, ws = V(w1).say(line['text'], speed)
            place(a, t0 - 0.03, w1)
            if wi: continue
            for w, s, e in ws:
                words.append({'line': li, 'who': who, 'text': w, 'start': round(t0 - 0.03 + s, 3), 'end': round(t0 - 0.03 + e, 3)})
        if line.get('pop'):
            p = line['pop']; hit = [w for w in words if w['line'] == li and norm(w['text']) == norm(p['word'])]
            tt = hit[0]['start'] if hit else t0
            events.append({'t': tt, 'type': 'pop', 'item': p.get('item', 0), 'label': p.get('label', '')})
        print(f'  line {li + 1}/{nlines}: {len(a) / SR:.2f}s (speed {speed:.2f})  {line["text"]}')
    for key, t in [('intro', 0.8), ('outro', intro + nlines * BEATS_PER_LINE * beat + 0.6)]:
        parts = song.get(key) or []
        if isinstance(parts, str): parts = [{'who': 'lulu', 'text': parts}]   # one speaker (old format)
        t1 = t
        for part in parts:
            for w1 in whos(part.get('who', 'lulu')):
                a, _ = V(w1).say(part['text'], (1.0 if key == 'intro' else 0.97) * SPEAKERS[w1]['speed'] / 0.95)
                place(a, t1, w1)
            t1 += len(a) / SR + 0.22
        if key == 'intro' and t1 - t > intro - 1.0: print('  WARNING: intro is too long for the intro bars; shorten it')
    n = int(dur * SR)
    voc = sum(tracks.values())[:n]; g = 0.9 / (np.abs(voc).max() + 1e-9)
    sf.write(work / 'vocal.wav', voc * g, SR)
    for w1, v in tracks.items(): sf.write(work / f'vocal_{w1}.wav', v[:n] * g, SR)   # per-character tracks for lip-sync
    lines_text = [l['text'] for l in song['lines']]
    timing = {'speakers': sorted(tracks), 'bpm': song.get('bpm', 104), 'beat': beat, 'introBeats': INTRO_BARS * 4, 'duration': dur,
              'lines': lines_text, 'words': words, 'events': sorted(events, key=lambda e: e['t']),
              'endCard': intro + nlines * BEATS_PER_LINE * beat + 0.3}
    (work / 'timing.json').write_text(json.dumps(timing), encoding='utf-8')
    print(f'vocal.wav + timing.json ({dur:.1f}s, {len(words)} words, {len(events)} events)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
