"""Нейро-озвучка Qwen3-TTS (Apache-2.0): клон голоса рассказчика канала.
Запускается из отдельного venv (см. setup.sh). Вход: JSON [{text, out}], выход: WAV 24 кГц."""
import json, sys, os, time
import torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
jobs = json.load(open(sys.argv[1], encoding="utf-8")); ref_wav, ref_txt = sys.argv[2], open(sys.argv[3], encoding="utf-8").read().strip()
model_id = os.environ.get("QWEN_TTS_MODEL", "Qwen/Qwen3-TTS-12Hz-1.7B-Base")
torch.set_num_threads(os.cpu_count() or 4); torch.manual_seed(int(os.environ.get("TTS_SEED", "7")))
m = Qwen3TTSModel.from_pretrained(model_id, device_map="cpu", dtype=torch.float32)
prompt = m.create_voice_clone_prompt(ref_audio=ref_wav, ref_text=ref_txt)
for j in jobs:
    t = time.time()
    wavs, sr = m.generate_voice_clone(text=j["text"], language="Russian", voice_clone_prompt=prompt)
    sf.write(j["out"], wavs[0], sr)
    print(f"{len(wavs[0]) / sr:5.2f}s audio in {time.time() - t:5.1f}s | {j['text'][:50]}", flush=True)
