#!/usr/bin/env bash
# Рендер вертикального ролика Flip + финальное сведение. argv: scenario.json work_dir out.mp4 [music.wav]
set -e
SPEC=$1; W=$2; OUT=$3; MUSIC=${4:-/home/user/studio/music/beat_loop.wav}
python3 /home/user/studio/build_flip.py "$SPEC" "$W" "$W/anim.json" "$W/props_flip.json"
cd /home/user/studio/remotion
npx remotion render src/index.ts Flip "$W/flip_silent.mp4" --props="$W/props_flip.json" --codec=h264 --crf=18 --concurrency=4 --log=error
ffmpeg -y -v error -i "$W/flip_silent.mp4" -i "$W/voice.wav" -stream_loop -1 -i "$MUSIC" \
  -filter_complex "[2:a]volume=0.16[m];[1:a][m]amix=inputs=2:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11[a]" \
  -map 0:v -map "[a]" -c:v libx264 -preset slow -crf 18 -profile:v high -pix_fmt yuv420p -r 30 \
  -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration,size -of compact "$OUT"
