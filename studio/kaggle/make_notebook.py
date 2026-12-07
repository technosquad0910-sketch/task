"""Собирает Kaggle-блокнот wan_clips.ipynb: кадры (sNN.png) + shots.json -> видеоклипы Wan 2.2 5B (ComfyUI без веб-интерфейса).
argv: out.ipynb"""
import json, sys

cells = []
def md(t): cells.append({"cell_type": "markdown", "metadata": {}, "source": t})
def code(t): cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": t})

md("""# Ключевые кадры → видеоклипы (Wan 2.2 TI2V-5B, ComfyUI без интерфейса)
**Перед запуском:** справа *Settings* → *Accelerator* = **GPU T4 x2**, *Internet* = **On** (нужен подтверждённый телефон).
Справа *Input* → *Add Input* → свой датасет с кадрами `sNN.png` и `shots.json`.
Потом **Run All**. Готовые клипы — во вкладке *Output*: `clips.zip`.
Если сессия оборвётся — просто запусти снова: уже готовые клипы пропускаются (если сохранял версию через *Save Version*).""")

code("""# ===== НАСТРОЙКИ =====
WIDTH, HEIGHT = 544, 960   # вертикальное видео 9:16 (кратно 32). Для горизонтального: 960, 544
FRAMES = 73                # длина клипа в кадрах при 24 fps (73 ≈ 3 c, 121 ≈ 5 c). Больше кадров — дольше
STEPS = 20                 # шаги семплера: меньше = быстрее, но хуже
CFG = 5.0
TEST_ONLY_FIRST = False    # True — сделать только первый клип (проверить скорость)
NEGATIVE = ("blurry, low quality, distorted, deformed, extra limbs, bad anatomy, static, frozen, "
            "text, watermark, subtitles, flickering, jpeg artifacts")""")

code("""import glob, os, json, subprocess, sys, time
found = glob.glob('/kaggle/input/**/shots.json', recursive=True)
assert found, 'Не найден shots.json — добавь свой датасет через Add Input'
SRC = os.path.dirname(found[0])
SHOTS = json.load(open(found[0]))
print('Датасет:', SRC, '| клипов:', len(SHOTS))
!nvidia-smi --query-gpu=name,memory.total --format=csv""")

code("""# ===== УСТАНОВКА ComfyUI (torch уже есть в Kaggle) =====
# ComfyUI и модели — во временной папке /tmp (в /kaggle/working лимит 20 ГБ)
%cd /tmp
if not os.path.exists('ComfyUI'):
    !git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git
reqs = [l for l in open('/tmp/ComfyUI/requirements.txt').read().splitlines()
        if l.strip() and not l.lower().startswith(('torch', 'torchvision', 'torchaudio'))]
open('/tmp/req.txt', 'w').write('\\n'.join(reqs))
!pip install -q -r /tmp/req.txt
!pip install -q -U huggingface_hub""")

code("""# ===== МОДЕЛИ Wan 2.2 TI2V-5B (Apache-2.0), ~18 ГБ =====
from huggingface_hub import hf_hub_download
import shutil
REPO = 'Comfy-Org/Wan_2.2_ComfyUI_Repackaged'
files = {'split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors': 'diffusion_models',
         'split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors': 'text_encoders',
         'split_files/vae/wan2.2_vae.safetensors': 'vae'}
for f, sub in files.items():
    dst = f'/tmp/ComfyUI/models/{sub}/' + os.path.basename(f)
    if not os.path.exists(dst):
        p = hf_hub_download(REPO, f, local_dir='/tmp/hf')
        shutil.move(p, dst)
    print('ok', dst, round(os.path.getsize(dst) / 1e9, 1), 'GB')""")

code("""# ===== ЗАПУСК ComfyUI ВНУТРИ БЛОКНОТА (только localhost, без туннелей) =====
import urllib.request
log = open('/kaggle/working/comfy.log', 'w')
comfy = subprocess.Popen([sys.executable, 'main.py', '--listen', '127.0.0.1', '--port', '8188'],
                         cwd='/tmp/ComfyUI', stdout=log, stderr=subprocess.STDOUT)
for _ in range(180):
    try:
        urllib.request.urlopen('http://127.0.0.1:8188/system_stats'); print('ComfyUI запущен'); break
    except Exception:
        time.sleep(2)
else:
    print(open('/kaggle/working/comfy.log').read()[-3000:]); raise SystemExit('ComfyUI не стартовал')""")

code("""# ===== ГЕНЕРАЦИЯ КЛИПОВ =====
import random, urllib.parse
API = 'http://127.0.0.1:8188'
OUT = '/kaggle/working/clips'; os.makedirs(OUT, exist_ok=True)

def workflow(image, prompt, seed, prefix):
    return {
      '1': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'wan2.2_ti2v_5B_fp16.safetensors', 'weight_dtype': 'default'}},
      '2': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', 'type': 'wan'}},
      '3': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'wan2.2_vae.safetensors'}},
      '4': {'class_type': 'CLIPTextEncode', 'inputs': {'text': prompt, 'clip': ['2', 0]}},
      '5': {'class_type': 'CLIPTextEncode', 'inputs': {'text': NEGATIVE, 'clip': ['2', 0]}},
      '6': {'class_type': 'LoadImage', 'inputs': {'image': image}},
      '7': {'class_type': 'Wan22ImageToVideoLatent', 'inputs': {'vae': ['3', 0], 'width': WIDTH, 'height': HEIGHT,
            'length': FRAMES, 'batch_size': 1, 'start_image': ['6', 0]}},
      '8': {'class_type': 'ModelSamplingSD3', 'inputs': {'model': ['1', 0], 'shift': 8.0}},
      '9': {'class_type': 'KSampler', 'inputs': {'model': ['8', 0], 'seed': seed, 'steps': STEPS, 'cfg': CFG,
            'sampler_name': 'uni_pc', 'scheduler': 'simple', 'positive': ['4', 0], 'negative': ['5', 0],
            'latent_image': ['7', 0], 'denoise': 1.0}},
      '10': {'class_type': 'VAEDecode', 'inputs': {'samples': ['9', 0], 'vae': ['3', 0]}},
      '11': {'class_type': 'SaveImage', 'inputs': {'images': ['10', 0], 'filename_prefix': prefix}},
    }

def run(wf):
    req = urllib.request.Request(API + '/prompt', json.dumps({'prompt': wf}).encode(), {'Content-Type': 'application/json'})
    pid = json.loads(urllib.request.urlopen(req).read())['prompt_id']
    while True:
        h = json.loads(urllib.request.urlopen(f'{API}/history/{pid}').read())
        if pid in h:
            st = h[pid]['status']
            if st.get('status_str') == 'error':
                raise RuntimeError(json.dumps(st)[:2000])
            if st.get('completed'):
                return h[pid]['outputs']['11']['images']
        time.sleep(3)

shots = SHOTS[:1] if TEST_ONLY_FIRST else SHOTS
for k, sh in enumerate(shots):
    name = os.path.splitext(sh['file'])[0]
    dst = f'{OUT}/{name}.mp4'
    if os.path.exists(dst):
        print('уже есть', dst); continue
    shutil.copy(f"{SRC}/{sh['file']}", '/tmp/ComfyUI/input/' + sh['file'])
    t = time.time()
    imgs = run(workflow(sh['file'], sh['prompt'], random.randint(0, 2**31), f'wan_{name}/f'))
    folder = f"/tmp/ComfyUI/output/{imgs[0]['subfolder']}"
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', '24', '-pattern_type', 'glob', '-i', f'{folder}/f_*.png',
                    '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', dst], check=True)
    shutil.rmtree(f'/tmp/ComfyUI/output/wan_{name}', ignore_errors=True)
    print(f'[{k+1}/{len(shots)}] {dst} — {round((time.time() - t) / 60, 1)} мин')""")

code("""# ===== УПАКОВКА =====
!cd /kaggle/working && zip -q -r clips.zip clips && ls -la clips clips.zip
print('Готово! Скачай clips.zip во вкладке Output (справа) и пришли его в чат.')""")

nb = {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
      "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}
for c in nb["cells"]:
    c["source"] = c["source"].splitlines(keepends=True)
json.dump(nb, open(sys.argv[1], "w"), ensure_ascii=False, indent=1)
print("ok", sys.argv[1], len(cells), "cells")
