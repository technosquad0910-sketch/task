#!/usr/bin/env bash
# One-time setup (idempotent). Everything goes to ~/.cache/lulu-kids-shorts (venv + three.js); nothing global.
# Needs: Python 3.10-3.12, Node 18+, ffmpeg, Chromium for Playwright, network to pypi.org, npmjs, huggingface.co
# (+ its CDN hosts us.aws.cdn.hf.co / cas-bridge.xethub.hf.co) and github.com release assets (spaCy model).
set -euo pipefail
C="$HOME/.cache/lulu-kids-shorts"; mkdir -p "$C"
PY=""; for v in python3.12 python3.11 python3.10; do command -v $v >/dev/null && PY=$v && break; done
[ -z "$PY" ] && { echo "Need Python 3.10-3.12 (Kokoro does not support 3.13)"; exit 1; }
if [ ! -x "$C/venv/bin/python" ]; then
  if command -v uv >/dev/null; then uv venv -q -p "$PY" "$C/venv"; else $PY -m venv "$C/venv"; fi
fi
INSTALL="$C/venv/bin/python -m pip install -q"; command -v uv >/dev/null && INSTALL="uv pip install -q --python $C/venv/bin/python"
$INSTALL "kokoro==0.9.4" "misaki[en]==0.9.4" soundfile scipy praat-parselmouth \
  "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"
[ -d "$C/node_modules/three" ] || (cd "$C" && npm install --silent --no-audit --no-fund three@0.187.0)
node -e "require('playwright')" 2>/dev/null || { echo "Installing playwright (+ Chromium) into $C"; (cd "$C" && npm install --silent playwright && npx playwright install chromium); }
command -v ffmpeg >/dev/null || { echo "ffmpeg is missing (apt install ffmpeg / brew install ffmpeg)"; exit 1; }
"$C/venv/bin/python" -c "import kokoro, parselmouth; print('setup OK')"
