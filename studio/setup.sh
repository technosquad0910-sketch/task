#!/usr/bin/env bash
# Ставит видео-студию в /home/user/studio: ComfyUI (CPU) + SD-Turbo, comfy-mcp-server, Remotion, Piper TTS, ffmpeg.
set -e
REPO="$(cd "$(dirname "$0")" && pwd)"
S=/home/user/studio
mkdir -p $S && cp -r "$REPO"/make_video.py "$REPO"/start.sh "$REPO"/workflows "$REPO"/tts_engines "$REPO"/refs "$REPO"/music_gen.py "$REPO"/prep_anim.py "$REPO"/build_anim.py "$REPO"/cutout.py "$REPO"/sprites "$REPO"/music_beat.py "$REPO"/build_flip.py "$REPO"/render_flip.sh "$REPO"/kaggle $S/ && mkdir -p $S/remotion && cp -r "$REPO"/remotion/. $S/remotion/
command -v ffmpeg >/dev/null || (apt-get update && apt-get install -y ffmpeg)
cd $S
[ -d ComfyUI ] || git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git
[ -d venv ] || python3 -m venv venv
./venv/bin/pip install -q torch torchvision torchaudio
./venv/bin/pip install -q -r ComfyUI/requirements.txt
./venv/bin/pip install -q comfy-mcp-server "mcp[cli]<2"
F=$(ls venv/lib/python3*/site-packages/comfy_mcp_server/__init__.py)
sed -i 's/for t in range(0, 20):/for t in range(0, int(os.environ.get("COMFY_TIMEOUT", "600"))):/; s/^@mcp.tool()$/@mcp.tool(structured_output=False)/' "$F"
CK=ComfyUI/models/checkpoints/sd_turbo.safetensors
[ -s $CK ] || curl -fL -o $CK https://huggingface.co/stabilityai/sd-turbo/resolve/main/sd_turbo.safetensors
[ -d tts ] || python3 -m venv tts
./tts/bin/pip install -q piper-tts
mkdir -p voices
for v in ru/ru_RU/irina/medium/ru_RU-irina-medium ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium; do
  n=$(basename $v)
  [ -s voices/$n.onnx ] || curl -fsL -o voices/$n.onnx https://huggingface.co/rhasspy/piper-voices/resolve/main/$v.onnx
  [ -s voices/$n.onnx.json ] || curl -fsL -o voices/$n.onnx.json https://huggingface.co/rhasspy/piper-voices/resolve/main/$v.onnx.json
done
# Человеческие голоса: Qwen3-TTS (Apache-2.0) и Chatterbox Multilingual (MIT)
[ -d qwen ] || python3 -m venv qwen
./qwen/bin/pip install -q qwen-tts
[ -d cbox ] || python3 -m venv cbox
./cbox/bin/pip install -q chatterbox-tts "setuptools<81"
(cd remotion && npm install --silent)
# Вырезание фона у спрайтов (rembg) и тайминги слов (faster-whisper)
[ -d tools ] || python3 -m venv tools
./tools/bin/pip install -q "rembg[cpu]" pillow faster-whisper soundfile numpy
# Фоновая детская музыка (генерируется, без авторских прав)
mkdir -p music && [ -s music/kids_loop.wav ] || { ./qwen/bin/python -I music_gen.py music/kids_loop.wav; }
[ -s music/beat_loop.wav ] || ./qwen/bin/python -I music_beat.py music/beat_loop.wav
echo "Студия установлена. Запуск ComfyUI: bash $S/start.sh"
