#!/usr/bin/env bash
# Установка зависимостей студии (один раз на новую машину/сессию)
set -e
cd "$(dirname "$0")"
pip install -q -r requirements.txt && python3 -m playwright install chromium
mkdir -p assets/voices assets/fonts
V=ru_RU-dmitri-medium
[ -f assets/voices/$V.onnx ] || {
  curl -sfL -o assets/voices/$V.onnx      "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/dmitri/medium/$V.onnx"
  curl -sfL -o assets/voices/$V.onnx.json "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/dmitri/medium/$V.onnx.json"
}
[ -f assets/fonts/Montserrat.ttf ] || curl -sfL -o assets/fonts/Montserrat.ttf "https://raw.githubusercontent.com/google/fonts/main/ofl/montserrat/Montserrat%5Bwght%5D.ttf"
# нейро-озвучка Qwen3-TTS в отдельном окружении (модель ~4 ГБ скачается при первом запуске)
[ -x .venv-qwen/bin/python ] || { python3 -m venv .venv-qwen && .venv-qwen/bin/pip install -q qwen-tts soundfile; }
echo "OK: ffmpeg=$(command -v ffmpeg) node=$(command -v node)"
