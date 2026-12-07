# Видео-студия: «создай видео»

Если `/home/user/studio` нет (новый контейнер) — сначала `bash studio/setup.sh` (~10 мин).

Когда пользователь пишет «создай видео …» — сразу, без лишних вопросов:

1. `bash /home/user/studio/start.sh` — поднять ComfyUI (если не запущен).
2. Написать сценарий `scenario.json` (5–10 сцен; `prompt` — на английском для картинки,
   `text` — текст диктора на русском, `caption` — короткая подпись). Формат — в шапке
   `/home/user/studio/make_video.py`. Голос: `"voice": "male"` или `"female"`, движок `"engine": "qwen"` (по умолчанию, самый естественный) или `"chatterbox"`. Piper — робот, не использовать. Голос можно менять по сценам (`scene.voice`) — два ведущих звучат живее. Цвет подписи: `scene.color`. Музыка: `"music": "/home/user/studio/music/kids_loop.wav"` (детская петля, `music_gen.py`).
3. `python3 /home/user/studio/make_video.py scenario.json /home/user/task/output/<имя>.mp4`
   - картинки — ComfyUI (SD-Turbo, CPU), MCP-сервер `comfy` из `.mcp.json` даёт тот же генератор напрямую;
   - анимация — Remotion (`/home/user/studio/remotion`, композиция `Slideshow`, Ken Burns + кроссфейды + подписи);
   - озвучка — Qwen3-TTS 1.7B, клон живого диктора (~6 c счёта на 1 c речи на CPU);
   - финал — ffmpeg: H.264 High, yuv420p, 1080p30, AAC 192k, громкость −14 LUFS, faststart.
4. Отправить готовый mp4 пользователю (SendUserFile).

## Видео на счёт (цифры, «сколько предметов»)
SD-Turbo не умеет рисовать точное количество. Для счёта в сцене задавай `"count": N, "item_prompt": "red apple"`
(и `"digit"`, если надо не число) — ComfyUI рисует ОДИН предмет, Remotion раскладывает N карточек с большой цифрой,
карточки появляются по одной под счёт «раз, два…». Пример — `output/kids_numbers.json`.

## Видео на английском
`"language": "English"`, голоса — `"voice": "/home/user/studio/refs/en/host.wav"` (ведущая) и `.../en/frog.wav` (мультяшный персонаж).
Новый голос по описанию: `qwen/bin/python -I tts_engines/qwen_design.py out.wav English "описание" < text.txt`, рядом положить `out.txt` с текстом.
Не копировать чужие песни/персонажей (Baby Shark, Cocomelon и т.п.) — делать оригинальные в том же жанре. Пример — `output/little_frog.json`.
