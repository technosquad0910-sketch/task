#!/usr/bin/env bash
# Full pipeline: song.json -> WORKDIR/video.mp4 (+ song.wav, vocal.wav, timing.json, frames/).
# Usage: bash make_video.sh path/to/song.json WORKDIR
set -euo pipefail
S="$(cd "$(dirname "$0")" && pwd)"; C="$HOME/.cache/lulu-kids-shorts"
SONG="$(realpath "$1")"; WORK="$(mkdir -p "$2" && realpath "$2")"
[ -x "$C/venv/bin/python" ] || bash "$S/setup.sh"
cp "$SONG" "$WORK/song.json"
echo "== 1/3 Lulu's voice";   "$C/venv/bin/python" "$S/voice.py" "$WORK/song.json" "$WORK" 2>&1 | grep -vE "Warning|warn\(|WeightNorm|super\(\)\.__init__"
echo "== 2/3 music + mix";    "$C/venv/bin/python" "$S/music_mix.py" "$WORK"
echo "== 3/3 animation (about 0.5 s per frame)"
NODE_PATH="$C/node_modules:$(npm root -g)" node "$S/render.cjs" "$WORK" "$C/node_modules/three"
echo "DONE -> $WORK/video.mp4"
