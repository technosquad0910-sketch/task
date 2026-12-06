# Voice settings the user approved (Kokoro TTS, free, local)

Kokoro-82M (hexgrad, Apache-2.0), official `kokoro==0.9.4` + `misaki[en]` (bundles espeak-ng), CPU only. Voice grades from the
official VOICES.md: af_heart A, af_bella A−, af_nicole B−, am_fenrir / am_michael / am_puck C+ (male voices are weaker).

Measured in this project (Whisper clarity + pitch range + pace):

| Preset | Voice | Speed | Use |
|---|---|---|---|
| female_narrator (default) | af_heart | 0.90 | warm storyteller, widest intonation |
| female_energetic | af_bella | 0.95 | intros, lists |
| female_soft | af_heart:70,af_nicole:30 | 0.88 | calm, bedtime |
| male_narrator | am_fenrir:50,am_puck:50 | 0.90 | most expressive male |
| male_lively / male_deep / male_calm | am_puck / am_fenrir / am_michael | 0.92 / 0.88 / 0.92 | |
| **kid_girl (Lulu)** | af_heart:60,af_bella:40 + formant 1.17, pitch 300 Hz, range 1.3 | 0.95 | child character — the approved Lulu voice |
| kid_boy | af_heart:50,am_puck:50 + formant 1.15, pitch 265 Hz, range 1.3 | 0.97 | child character |
| cartoon_host | af_bella + formant 1.06, range 1.35 | 0.93 | playful adult kids-show narrator |

Delivery rules that measurably work with Kokoro:
- Speed 0.9 ≈ 155–165 words/min with pauses (YouTube norm). Speed 1.0 is too fast (≈ 185–210 wpm).
- Chunk text into 1–3 sentences (100–250 tokens); very short isolated utterances sound weak, very long ones rush.
- Emphasis: `[word](+2)` stress markers do nothing on already-stressed words. What works: an em dash before a word
  ("changed — everything": pause, louder, higher) or beats ("Every. Single. Day.").
- Loudness for editing: −16 LUFS, peak −1 dBFS, 48 kHz 24-bit WAV; subtitles from Kokoro word timestamps.

The user also has "Voiceover Studio" (a Windows project built in the same session: voiceover.py, presets.json, lexicon.json,
setup_windows.bat, README in Russian) for long-form narration. If they ask for it again and it is not on their machine, rebuild
it from these settings.
