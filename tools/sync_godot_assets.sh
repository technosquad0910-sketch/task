#!/usr/bin/env bash
# Copies the shared game data and original assets into the Godot project so
# res://data/*.json and res://assets/... resolve. Re-run after editing data/ or assets/.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
G="$ROOT/godot"
mkdir -p "$G/data" "$G/assets/audio" "$G/assets/textures" "$G/assets/icons"
cp -f "$ROOT"/data/*.json "$G/data/"
cp -f "$ROOT"/assets/audio/*.ogg "$G/assets/audio/"
cp -f "$ROOT"/assets/textures/*.png "$G/assets/textures/"
cp -f "$ROOT"/assets/icons/*.png "$G/assets/icons/"
echo "synced: $(ls "$G/data" | wc -l) data, $(ls "$G/assets/audio" | wc -l) audio, $(ls "$G/assets/textures" | wc -l) textures, $(ls "$G/assets/icons" | wc -l) icons -> $G"
