"""Chatterbox Multilingual, клон голоса, пакетно. argv: job.json  {"ref","exaggeration","items":[{"text","out"}]}"""
import sys, json, torch, torchaudio as ta
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
torch.set_num_threads(4)
job = json.load(open(sys.argv[1]))
m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
for it in job["items"]:
    wav = m.generate(it["text"], language_id="ru", audio_prompt_path=job["ref"],
                     exaggeration=job.get("exaggeration", 0.5), cfg_weight=0.5)
    ta.save(it["out"], wav, m.sr)
    print("ok", it["out"], flush=True)
