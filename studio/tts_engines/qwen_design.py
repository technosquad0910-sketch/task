"""Qwen3-TTS VoiceDesign: создаёт голос по описанию. argv: out.wav lang "описание голоса"  (текст — из stdin)"""
import sys, torch, soundfile as sf
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(4)
out, lang, instruct = sys.argv[1], sys.argv[2], sys.argv[3]
m = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cpu", dtype=torch.float32)
wavs, sr = m.generate_voice_design(text=sys.stdin.read().strip(), language=lang, instruct=instruct)
sf.write(out, wavs[0], sr)
print("ok", round(len(wavs[0]) / sr, 1), "s")
