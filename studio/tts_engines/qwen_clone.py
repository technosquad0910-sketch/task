"""Qwen3-TTS: клон голоса по образцу. argv: ref.wav ref.txt out.wav  (текст — из stdin)"""
import sys, time, torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(4)
ref, reftxt, out = sys.argv[1], open(sys.argv[2]).read().strip(), sys.argv[3]
text = sys.stdin.read().strip()
t = time.time()
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base" if "--big" in sys.argv else "Qwen/Qwen3-TTS-12Hz-0.6B-Base",
                                  device_map="cpu", dtype=torch.float32)
print("load", round(time.time() - t, 1), file=sys.stderr); t = time.time()
wavs, sr = m.generate_voice_clone(text=text, language="Russian", ref_audio=ref, ref_text=reftxt)
sf.write(out, wavs[0], sr)
print("gen", round(time.time() - t, 1), "audio", round(len(wavs[0]) / sr, 1), file=sys.stderr)
