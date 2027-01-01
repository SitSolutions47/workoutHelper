# Sound generation

Everything in `public/sounds/` was generated with these scripts. Numbers, colors and directions
came from a local [ComfyUI](https://github.com/comfyanonymous/ComfyUI) instance, all other spoken
words from offline [Piper](https://github.com/rhasspy/piper) voices. Re-run the scripts when you
want a different voice, another language, or new sounds.

## Layout the app expects

The file names are derived from `src/app/features/sound-timer/sounds/sound-catalog.ts` and the
`spoken-words.json` next to it — a sound is looked up by its id, so renaming a file means renaming
it there too. Sounds the user records in the app are stored on their device, not here.

```
public/sounds/
  de/numbers/1.mp3 … 30.mp3     spoken callouts, one recording per language
  de/colors/red.mp3 …           red blue green yellow orange purple black white
  de/directions/left.mp3 …      left right up down forward back
  de/<category>/<word>.mp3      the words in spoken-words.json: combos punches defense footwork
                                commands exercises sections breaks
  de/rounds/round-1.mp3 …       "Runde 1" … and of-2.mp3 … "von 2" …, played one after the other
  en/…                          the same folders in English
  signals/beep.mp3 …            beep whistle buzzer gong …, see SOUNDS in synth_signals.py
  bells/round-start.mp3         rings at the start of every round
  bells/round-end.mp3           rings when a round is over
```

If a file is missing the app does not break: it speaks the word with the Web Speech API and
synthesizes the signal tones with the Web Audio API instead (see `core/audio/`).

## Adding spoken words

Add the word with its German and English label to `spoken-words.json`, then:

```bash
pip install "sherpa-onnx<2" numpy     # 2.x can't run these voices
python generate_speech_piper.py --voices <voices folder> --out takes --only commands.new-word
python process_audio.py --jobs takes/jobs.json --rate 24000 --bitrate 32k
```

The voices are downloaded once, see the comment in `generate_speech_piper.py`; everything else runs
offline. `--only` also takes a whole category, e.g. `rounds`, whose words come from the script
itself. After generating many words, `pick_takes.py` checks them with speech recognition and
records the ones it mishears again.

## Prerequisites for the ComfyUI scripts

- ComfyUI running on `http://127.0.0.1:8188`
- `ffmpeg` and `ffprobe` on `PATH`
- For the spoken files: the [ComfyUI-EdgeTTS](https://github.com/1038lab/ComfyUI-EdgeTTS) custom
  node, plus `pip install edge-tts` in ComfyUI's environment. Edge TTS sends the words to
  Microsoft's speech service, so this step needs an internet connection.
- For the Stable Audio signal sounds: `stable_audio_3_medium_base.safetensors` in
  `models/checkpoints/` and `t5gemma_b_b_ul2.safetensors` in `models/text_encoders/`.

> **Patch required on ComfyUI-EdgeTTS.** The node decodes Edge TTS's mp3 with `torchaudio.load()`,
> which has no mp3 backend from torchaudio 2.7 on (it needs `torchcodec`, which in turn wants a
> newer torch). Without a fix the node silently returns **one second of silence** instead of
> failing. The local install was patched to decode via ffmpeg — see `_load_tts_audio` in
> `ailab_edgeTTS.py`. After a node update, re-apply it or install a matching `torchcodec`.

## Regenerating with ComfyUI

```bash
# 1. Numbers, colors and directions (German + English) -> ComfyUI's output folder
python generate_speech.py --speed 1.1
#    other voices: --de-voice "[German] de-DE Killian" --en-voice "[English] en-US Christopher"
#    listen first:  python generate_speech.py --samples

# 2. Signal sounds, variant A: synthesized locally (crisp, tiny, deterministic)
python synth_signals.py signals_synth

# 3. Signal sounds, variant B: Stable Audio in ComfyUI, two seeds each
python generate_signals_sa.py

# 4. Trim, level-match and encode into public/sounds/
#    jobs.json is a list of [source, destination] pairs.
python process_audio.py --jobs jobs.json --rate 24000 --bitrate 32k          # speech
python process_audio.py --jobs jobs.json --rate 32000 --bitrate 48k --tail=-38dB  # signals
```

`process_audio.py` trims silence from the head and tail only — never from inside a clip, so the gap
in a double beep survives — then gain-matches every clip to the same RMS with a limiter and encodes
mono mp3. The app evens out loudness again at playback (`core/audio/loudness.ts`), so files don't
need to match exactly. Speech lands around 2–4 kB per word.

## What is currently shipped

- **Voices:** numbers, colors and directions are German `de-DE-ConradNeural` and English
  `en-US-GuyNeural`, both at 1.1× speed; all other words are the Piper voices
  `de_DE-thorsten-high` and `en_US-bryce-medium`.
- **Signals:** synthesized, except `signals/beep`, `bells/round-start` and `bells/round-end`, which
  are Stable Audio takes (seeds 22, 22 and 11).
- **Total:** 496 files, ~2.0 MB.
