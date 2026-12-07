"""Chatterbox Multilingual: клон голоса. argv: ref.wav out.wav [exaggeration] (текст — из stdin)"""
import sys, time, torch, torchaudio as ta
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
torch.set_num_threads(4)
ref, out = sys.argv[1], sys.argv[2]
ex = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
text = sys.stdin.read().strip()
t = time.time()
m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
print("load", round(time.time() - t, 1), file=sys.stderr); t = time.time()
wav = m.generate(text, language_id="ru", audio_prompt_path=ref, exaggeration=ex, cfg_weight=0.5)
ta.save(out, wav, m.sr)
print("gen", round(time.time() - t, 1), "audio", round(wav.shape[-1] / m.sr, 1), file=sys.stderr)
