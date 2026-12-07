"""Qwen3-TTS 1.7B, клон голоса, пакетно. argv: job.json  {"ref","ref_text","items":[{"text","out"}]}"""
import sys, json, torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(4)
job = json.load(open(sys.argv[1]))
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map="cpu", dtype=torch.float32)
prompt = m.create_voice_clone_prompt(ref_audio=job["ref"], ref_text=job["ref_text"]) \
    if hasattr(m, "create_voice_clone_prompt") else None
for it in job["items"]:
    kw = {"voice_clone_prompt": prompt} if prompt is not None else {"ref_audio": job["ref"], "ref_text": job["ref_text"]}
    wavs, sr = m.generate_voice_clone(text=it["text"], language=job.get("language", "Russian"), **kw)
    sf.write(it["out"], wavs[0], sr)
    print("ok", it["out"], flush=True)
