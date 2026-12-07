#!/usr/bin/env python3
"""Pre-upload check for a YouTube Short (adapted from ECC short-video-distribution, MIT).
Usage: python check_short.py VIDEO.mp4 [youtube_metadata.txt]
Needs only ffmpeg/ffprobe. Limits are a late-2026 snapshot; re-check YouTube Help if one looks off."""
import json, re, subprocess, sys

ok, warn, bad = '✅', '⚠️ ', '❌'
problems = 0
def say(mark, msg):
    global problems
    if mark == bad: problems += 1
    print(f'{mark} {msg}')

def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate',
                          '-of', 'json', path], capture_output=True, text=True, check=True).stdout
    return json.loads(out)

def loudness(path):
    r = subprocess.run(['ffmpeg', '-nostats', '-i', path, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    tail = r.stderr[r.stderr.rfind('Summary:'):]
    i = re.search(r'I:\s*(-?[\d.]+) LUFS', tail); p = re.search(r'Peak:\s*(-?[\d.]+) dBFS', tail)
    return (float(i.group(1)) if i else None, float(p.group(1)) if p else None)

def check_video(path):
    info = probe(path); fmt = info['format']; streams = info['streams']
    v = next((s for s in streams if s['codec_type'] == 'video'), None); a = next((s for s in streams if s['codec_type'] == 'audio'), None)
    dur = float(fmt['duration']); size = int(fmt['size']) / 1e6
    print(f'Файл: {path}\n  {dur:.1f} с, {size:.1f} МБ')
    if not v: say(bad, 'нет видеодорожки'); return
    w, h = v['width'], v['height']; num, den = map(int, v['r_frame_rate'].split('/')); fps = num / den
    print(f'  видео {v["codec_name"]} {w}×{h} @ {fps:.0f} к/с; звук: {a["codec_name"] if a else "нет"}')
    say(ok if h > w else (warn if h == w else bad), 'вертикальный 9:16' if h > w else ('квадрат — Shorts примет, но лучше 9:16' if h == w else 'горизонтальный — это не будет Shorts'))
    if h > w and (w, h) != (1080, 1920): say(warn, f'рекомендуется 1080×1920, сейчас {w}×{h}')
    say(ok if dur <= 60 else (warn if dur <= 180 else bad), f'длительность {dur:.0f} с' + ('' if dur <= 60 else (' — Shorts до 3 мин допустим, но короче = лучше удержание' if dur <= 180 else ' — длиннее 3 мин, это не Shorts')))
    say(ok if v['codec_name'] == 'h264' else warn, 'кодек H.264' if v['codec_name'] == 'h264' else f'кодек {v["codec_name"]} — надёжнее H.264')
    if not a: say(bad, 'нет звука'); return
    say(ok if a['codec_name'] == 'aac' else warn, 'звук AAC' if a['codec_name'] == 'aac' else f'звук {a["codec_name"]} — надёжнее AAC')
    lufs, peak = loudness(path)
    if lufs is not None: say(ok if -17.5 <= lufs <= -12.5 else warn, f'громкость {lufs:.1f} LUFS (цель −14…−16)')
    if peak is not None: say(ok if peak <= -0.5 else warn, f'пик (true peak) {peak:.1f} dBFS (цель ≤ −0.5)')
    print('  Помни: верхние ~10% и нижние ~20% кадра в Shorts закрыты интерфейсом.')

def check_meta(path):
    txt = open(path, encoding='utf-8').read()
    # supports one or several "TITLE: / DESCRIPTION: / TAGS:" blocks
    for block in re.split(r'\n(?==== )', txt):
        t = re.search(r'^TITLE:\s*(.+)$', block, re.M)
        if not t: continue
        title = t.group(1).strip()
        d = re.search(r'^DESCRIPTION:\s*\n(.*?)(?=^TAGS:|\Z)', block, re.M | re.S); desc = d.group(1).strip() if d else ''
        g = re.search(r'^TAGS:\s*(.+)$', block, re.M); tags = [x.strip() for x in g.group(1).split(',')] if g else []
        print(f'\nМетаданные: «{title[:60]}…»' if len(title) > 60 else f'\nМетаданные: «{title}»')
        say(ok if len(title) <= 100 else bad, f'название {len(title)}/100 символов')
        if '<' in title or '>' in title: say(bad, 'в названии нельзя символы < >')
        say(ok if len(desc) <= 5000 else bad, f'описание {len(desc)}/5000 символов')
        tags_len = sum(len(x) + (2 if ' ' in x else 0) for x in tags) + max(0, len(tags) - 1)
        if tags: say(ok if tags_len <= 500 else bad, f'теги: {len(tags)} шт., {tags_len}/500 символов')
        hashtags = re.findall(r'#\w+', title + ' ' + desc)
        say(ok if len(hashtags) <= 15 else (warn if len(hashtags) <= 60 else bad), f'хэштегов {len(hashtags)}' + (' (больше 60 — YouTube проигнорирует все)' if len(hashtags) > 60 else ''))
        if '#shorts' not in (title + desc).lower(): say(warn, 'нет #shorts — не обязательно, но помогает')
        for brand in ['cocomelon', 'baby shark', 'pinkfong', 'peppa', 'bluey', 'paw patrol', 'blippi']:
            if brand in (title + desc + ' '.join(tags)).lower(): say(bad, f'чужой бренд «{brand}» в текстах — убрать')

if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    check_video(sys.argv[1])
    if len(sys.argv) > 2: check_meta(sys.argv[2])
    print('\nИтог:', 'готово к загрузке' if problems == 0 else f'исправить: {problems}')
    sys.exit(1 if problems else 0)
