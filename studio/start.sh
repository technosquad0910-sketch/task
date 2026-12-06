#!/usr/bin/env bash
# Запускает ComfyUI (CPU) в фоне, если он ещё не запущен
if curl -sf http://127.0.0.1:8188/system_stats >/dev/null; then echo "ComfyUI уже запущен"; exit 0; fi
cd /home/user/studio/ComfyUI && nohup ../venv/bin/python main.py --cpu --listen 127.0.0.1 --port 8188 > /home/user/studio/comfy.log 2>&1 &
for i in $(seq 1 60); do curl -sf http://127.0.0.1:8188/system_stats >/dev/null && { echo "ComfyUI запущен"; exit 0; }; sleep 2; done
echo "ComfyUI не стартовал, см. /home/user/studio/comfy.log"; exit 1
