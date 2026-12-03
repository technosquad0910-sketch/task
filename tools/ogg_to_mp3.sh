#!/usr/bin/env bash
# Web builds use MP3 (iOS Safari cannot decode OGG); Godot uses the OGG originals.
set -e
cd "$(dirname "$0")/../assets/audio"
for f in *.ogg; do ffmpeg -loglevel error -y -i "$f" -c:a libmp3lame -q:a 4 "${f%.ogg}.mp3"; done
echo "converted $(ls *.mp3 | wc -l) files"
