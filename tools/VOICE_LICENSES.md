# Voice lines: engine, voices, licenses

All 88 voice clips in `assets/audio/voice/*.mp3` (70 hero lines + 18 announcer
lines) were written for this game (script: `data/voice.json`) and synthesised
offline by `tools/gen_voice.py`. No recorded human speech and no third-party
dialogue is used.

## Engine actually used: Kokoro-82M (Apache-2.0)

| Component | Version / source | License | Shipped in the game? |
|---|---|---|---|
| Kokoro-82M TTS weights (`model_quantized.onnx`, q8) | npm `kokoro-q8-shards@1.0.0` = byte-identical shards of `onnx-community/Kokoro-82M-v1.0-ONNX` `model_quantized.onnx`, sha256 `fbae9257…a1478` (verified) | Apache-2.0 (hexgrad/Kokoro-82M) | No - only its audio output |
| Kokoro voice style tensors (`voices/*.bin`) | npm `kokoro-local-runtime@0.1.0` (copied from kokoro-js 1.2.1; its THIRD_PARTY_NOTICES states Apache-2.0 Kokoro-82M assets) | Apache-2.0 | No |
| `kokoro-onnx` 0.6.1 (Python inference wrapper) | PyPI | MIT | No |
| onnxruntime 1.32 | PyPI | MIT | No |
| phonemizer + espeak-ng (via `espeakng-loader`) | PyPI | GPL-3.0 (tools only) | No - used as a build-time program to turn text into phonemes; the generated audio is program output, not a copy of GPL code |
| ffmpeg (rubberband, EQ, loudnorm, alimiter, libmp3lame) | system | LGPL/GPL (tool) | No |

Apache-2.0 places no restriction on using or redistributing audio produced by
the model, including commercially in a game. Hugging Face (`huggingface.co`)
was **not reachable** from the build sandbox (proxy 403), so the model card
could not be re-read here; the Apache-2.0 statement comes from the PyPI
`kokoro` package metadata (by hexgrad) and the npm packages above, which
match the published Kokoro-82M license. Piper and espeak-ng-only fallbacks were
not needed.

Voices used (Kokoro voice ids):

| Character | Kokoro voice | Post-processing (tools/gen_voice.py `FX`) |
|---|---|---|
| Kaelen | bm_george | -0.5 st, warm + presence EQ, small hall |
| Lyra | af_nova | +1 st, airy high shelf, chorus, bright shimmer reverb |
| Thorne | am_onyx | -3.5 st, low shelf boost, dark big-hall reverb |
| Vex | af_nicole | high-passed, breathy envelope-following noise (whisper), tight room |
| Seren | af_aoede | +1 st, bright, outdoor slap echo |
| Mira | af_heart | +0.5 st, warm, soft chorus, medium reverb |
| Grak | am_fenrir | -4 st + sub-octave layer, tanh distortion (growl), low shelf |
| Nyx | bf_isabella | -1 st + octave-down and fifth-up layers, flanger, long dark reverb |
| Bram | bm_lewis | -2 st, mild drive, low shelf, hall |
| Ryn | am_puck | +1.5 st, mid presence, short slapback |
| Announcer | am_michael | -1 st, compressor, presence EQ, arena reverb |

Mastering: silence trimmed, loudness normalised to about -16 LUFS (ffmpeg
loudnorm measurement + linear gain), lookahead limiter at about -1.5 dBFS,
mono MP3 64 kbps / 24 kHz. Total size about 1.1 MB.

## Reproduce

```
tools/fetch_kokoro.sh /tmp/kokoro           # npm + PyPI only
/tmp/kokoro/venv/bin/python tools/gen_voice.py --kokoro /tmp/kokoro [line ids...]
python3 tools/check_voice.py [--whisper <faster-whisper model dir>]
```

`check_voice.py --whisper` was run with OpenAI Whisper *small* (MIT,
CTranslate2 int8, from npm `@skillninja/shortmovie-telop-model-p0..p3`) purely
as an intelligibility check; it is not shipped or used by the game.
