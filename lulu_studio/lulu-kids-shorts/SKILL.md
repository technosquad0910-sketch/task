---
name: lulu-kids-shorts
description: Produce original 3D animated kids' YouTube Shorts (nursery-rhyme / counting / colors / learning songs) starring Lulu the bunny, voiced by Lulu's natural childlike girl voice, using the user's approved free pipeline (Kokoro TTS + child voice shift, synthesized music, Three.js scene, lip-sync, karaoke captions, YouTube metadata). Use this whenever the user asks for a new kids' video, Short, cartoon, nursery rhyme, counting song, colors/animals/ABC song, "another Lulu video", wants to change Lulu's lines, or mentions their kids' channel, even if they don't say "Lulu" or "skill". Everything is free and local — no paid APIs.
---

# Lulu kids' Shorts

The user runs a kids' YouTube channel (American audience, English videos). This skill reproduces the pipeline we built and they approved with the "Five Red Apples" Short. A fresh session should be able to make a new video from just a song idea — the user does not want to re-explain any of this. They write in Russian; answer in Russian unless they switch.

## What the user approved (keep these unless they ask otherwise)

- **Character:** Lulu, an original white bunny with a pink bow, blue overalls, big shiny eyes, on a sunny meadow with an apple tree, smiling sun, clouds, flowers. Original designs only — never copy Cocomelon or any existing show's characters, songs or look (copyright + YouTube policy).
- **Second character — Bobo** (added Dec 2026, user-approved idea): Lulu's friend, an original brown bear cub boy with a red cap and an orange T-shirt with a white star. Voice: Kokoro `af_heart` 50% + `am_puck` 50%, formant ×1.15, pitch 265 Hz (the `kid_boy` preset). Dialogue videos: Lulu asks, Bobo answers; both say the finale together. Bobo appears automatically when any line has `"who": "bobo"` or `"both"`; without that the video is Lulu-only, exactly as before.
- **Voice:** Lulu's natural, warm, childlike girl voice for *everything* (intro, song, outro). Kokoro `af_heart` 60% + `af_bella` 40%, child shift formant ×1.17, pitch 300 Hz, intonation range ×1.3 (in `scripts/voice.py`).
- **No autotune singing.** The user explicitly rejected the robotic pitch-corrected singing. Lulu *recites* the song naturally and rhythmically, each line starting on its downbeat; the melody lives in the music (bells). Counting lines put one word exactly on each beat.
- **Music:** original synthesized backing (ukulele, bass, kick/clap, bell melody), 104 BPM, dips slightly under Lulu's voice.
- **Video:** vertical 1080×1920, 30 fps, 45–60 s (Shorts limit 60 s), title card with bouncing letters, karaoke lyrics (yellow highlight per word, placed above the Shorts UI), big pop-up labels (numbers / color words), items popping onto the tree, confetti + end card, gentle camera moves between shots, Lulu's mouth driven by her voice.
- **Budget $0:** local models only. Kokoro-82M is Apache-2.0 (commercial use OK). Fonts: Fredoka (OFL).

## How to make a new video

1. **Write the song spec** (`song.json`) with the user's idea. Copy the structure of `examples/five_red_apples.json` (counting) or `examples/colorful_balloons.json` (colors). Rules that make it sound and look good:
   - 6–10 lines; each line is 2 bars and must be speakable in ~2–2.5 s (≈ 4–8 words). Total stays under 60 s: duration ≈ 4.6 s × (lines + 2) + 1.5 s at 104 BPM.
   - Simple, positive, repetitive lyrics for 2–5-year-olds; rhymes in line pairs; one learning goal per video. Write original lyrics (public-domain rhymes are OK; never lyrics from copyrighted songs).
   - `intro` (≤ 3 s spoken, e.g. "Hi friends! I'm Lulu! Let's …!") and `outro` ("Yay! We … ! Let's … again!").
   - `who` on a line: `lulu` (default), `bobo` or `both` (both voices at once). `intro`/`outro` can be a string (Lulu) or a list like `[{"who":"lulu","text":"Hi friends! I'm Lulu!"},{"who":"bobo","text":"And I'm Bobo!"}]`. Karaoke outline colour shows who speaks (blue Lulu, brown Bobo, purple both). See `examples/animal_sounds.json`.
   - `items`: what appears on/around the tree — `apple` (default), `balloon`, `star`, each with a `color`. Up to 10. Farm animals `cow`, `duck`, `pig`, `sheep` stand on the meadow by a fence; fruits with smiling faces `banana`, `orange`, `strawberry`, `pear` sit on a red-and-white picnic blanket (`examples/yummy_fruits.json`, a guessing game: Lulu describes, Bobo names it, the fruit pops in on its name); the camera flies to each one when it is named, and it hops on every later `pop`/`count` of its item (its sound).
   - `pop` on a line makes item N appear when Lulu says `word`, with a big `label` (a digit for counting, the color word in CAPS for colors).
   - `"count": true` on a line like "One, two, three, four, five!" or "Red, blue, yellow, green!" → one word per beat, item k bounces, label = digit for number words, otherwise the word.
   - Punctuation shapes Lulu's delivery: `!` = excited, `?` = curious, commas = little breaths.
2. **Run** (first run installs everything into `~/.cache/lulu-kids-shorts`, ~5–10 min; later runs skip it):
   ```bash
   bash <skill-dir>/scripts/make_video.sh song.json <workdir>
   ```
   Steps inside: `voice.py` (Lulu's voice + word timings) → `music_mix.py` (music, mix, lip-sync) → `render.cjs` (frames → `video.mp4`). Rendering is ~0.5 s per frame on CPU (≈ 12–15 min for 50 s) — run it in the background and tell the user it is rendering.
3. **Preview before the full render** (saves 15 minutes when something is off):
   ```bash
   PREVIEW_STEP=90 NODE_PATH="$HOME/.cache/lulu-kids-shorts/node_modules:$(npm root -g)" node <skill-dir>/scripts/render.cjs <workdir> $HOME/.cache/lulu-kids-shorts/node_modules/three
   ```
   Open `<workdir>/preview.jpg` and look: Lulu fully in frame, items visible (not hidden in leaves or cut off at the top), labels readable, lyrics above the bottom 20 % (Shorts UI).
4. **Check the audio** you cannot hear: if `faster-whisper` is available, transcribe `song.wav` and compare with the lyrics (we got 99 % on the approved video). Tell the user honestly what you measured versus what only they can judge by ear.
5. **Deliver** `video.mp4` with the file-sending tool, plus YouTube texts (below). Remind the user that files in a temporary cloud session disappear when it ends — download the video.

## YouTube texts (fill in per video)

- Title (≤ 100 chars): `<Song Title> <emoji> <Learning goal> for Kids | <Hook> with Lulu the Bunny #shorts`
- Description: one friendly sentence, the full lyrics, "Original song, characters and animation.", hashtags (#kidssongs #nurseryrhymes #learn… #toddlers #shorts).
- Studio settings: Audience **"Yes, it's made for kids"** (COPPA); tick **"Altered or synthetic content"** (AI voice); Category: Education.
- Videos made so far (don't repeat): Five Red Apples (counting), Colorful Balloons (colors), Animal Sounds (Lulu & Bobo, farm animals), Yummy Fruits (Lulu & Bobo, fruit riddles).
- Variety matters: YouTube may not monetize mass-produced look-alike videos — change topic, items, lyrics and colors between videos.

## Changing things

- Lulu's lines only → edit `song.json`, rerun `make_video.sh` (voice + music are quick; rendering is the slow part).
- Voice is too childlike / not enough → `KID['formant']` in `scripts/voice.py`: 1.12 milder, 1.17 approved, ≥ 1.22 starts to sound like a chipmunk and loses clarity.
- Faster/slower → `bpm` in `song.json` (keep 96–112 for toddlers).
- New object kinds or scenery → `scene/scene.js` (`makeItem`, landscape section). Keep it deterministic (no `Math.random` in `renderAt`), since frames are rendered one by one.
- Real singing in a natural child voice is not possible with free TTS; options are the user (or someone they know) recording over the backing track, or an open-source singing model (e.g. DiffSinger) after checking each voicebank's license. Say this if asked.

## Environment notes

- Needs Python 3.10–3.12 (Kokoro does not support 3.13), Node 18+, ffmpeg, Playwright Chromium (preinstalled in Claude cloud sessions). The cloud network allowlist must include `huggingface.co`, `us.aws.cdn.hf.co`, `cas-bridge.xethub.hf.co` / `cas-server.xethub.hf.co` (model download) and `github.com` + `release-assets.githubusercontent.com` (spaCy model); the user already allowed these in their Default environment.
- Voiceover settings for ordinary (non-cartoon) narration are in `references/voice_settings.md`.
