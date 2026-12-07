"""Полная сборка эпизода: озвучка -> анимация -> звук -> монтаж -> MP4 + SRT.
python3 pipeline/build.py episodes/ep01_lift.json [--skip-tts]"""
import json, os, sys, subprocess, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def run(*a, **k): print('>', ' '.join(a)); subprocess.run(a, check=True, **k)
def srt_time(s): h, s = divmod(s, 3600); m, s = divmod(s, 60); return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s % 1) * 1000)) % 1000:03d}"

ep_path = sys.argv[1]; ep = json.load(open(ep_path)); eid = ep['id']
b = os.path.join(ROOT, 'build', eid); out = os.path.join(ROOT, 'output', eid); os.makedirs(out, exist_ok=True)
if '--skip-tts' not in sys.argv: run(sys.executable, os.path.join(ROOT, 'pipeline', 'tts.py'), ep_path)
env = dict(os.environ, NODE_PATH='/opt/node22/lib/node_modules')
run('node', os.path.join(ROOT, 'pipeline', 'render', 'render.mjs'), os.path.join(b, 'timeline.json'), os.path.join(b, 'video.mp4'), env=env)
run(sys.executable, os.path.join(ROOT, 'pipeline', 'audio.py'), eid)
# SRT из тех же блоков, что вшиты в видео
subs = json.load(open(os.path.join(b, 'subs.json')))
with open(os.path.join(out, f'{eid}.srt'), 'w', encoding='utf-8') as f:
    for i, s in enumerate(subs, 1): f.write(f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{s['text']}\n\n")
# монтаж + нормализация громкости под соцсети (-14 LUFS)
run('ffmpeg', '-y', '-loglevel', 'error', '-i', os.path.join(b, 'video.mp4'), '-i', os.path.join(b, 'mix.wav'),
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart', os.path.join(out, f'{eid}.mp4'))
# отдельные дорожки
run('ffmpeg', '-y', '-loglevel', 'error', '-i', os.path.join(b, 'voice.wav'), '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '48000', os.path.join(out, f'{eid}_voice.wav'))
for n in ('music', 'sfx'): shutil.copy(os.path.join(b, f'{n}.wav'), os.path.join(out, f'{eid}_{n}.wav'))
shutil.copy(os.path.join(b, 'timeline.json'), os.path.join(out, f'{eid}_timeline.json'))
print('DONE', os.path.join(out, f'{eid}.mp4'))
