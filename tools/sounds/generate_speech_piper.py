"""Generates the spoken callouts from `spoken-words.json` offline, with Piper voices.

The round announcements ("Round 3" + "of 6") aren't in that file, since they are only numbers.

Needs `pip install "sherpa-onnx<2" numpy`, ffmpeg, and the two voices unpacked next to each other:
https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models (vits-piper-<voice>.tar.bz2)

    python generate_speech_piper.py --voices <folder> --out <folder> [--only combos.jab-cross]

Writes wav files and a `jobs.json` for `process_audio.py`.
"""

import argparse
import json
import os
import re
import wave

import numpy as np
import sherpa_onnx

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
WORDS = os.path.join(ROOT, "src/app/features/sound-timer/sounds/spoken-words.json")
VOICES = {"de": "de_DE-thorsten-high", "en": "en_US-bryce-medium"}
SPEED = {"de": 0.92, "en": 0.98}
# Called out in the middle of a round, so they get more emphasis.
EMPHASIZED = {"punches", "defense", "footwork", "commands"}

MAX_ROUNDS = 30

DIGITS = {
    "de": ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs"],
    "en": ["zero", "one", "two", "three", "four", "five", "six"],
}
# English boxing terms, spelled so that the German voice pronounces them in English.
GERMAN_SPELLING = [
    ("Doppel-Jab", "Doppelter Dschäb"), ("Jab", "Dschäb"), ("Cross", "Kross"),
    ("Overhand", "Owerhänd"), ("Warm-up", "Worm App"), ("Cool-down", "Kuhl Daun"),
    ("Burpees", "Burpis"), ("Sit-ups", "Sitt Aps"), ("Technik-Teil", "Technikteil"),
    ("Kraft-Teil", "Kraft Teil"), ("Partner A,", "Partner Ah,"),
]


def load_words():
    """All words as {category: [[name, german, english], ...]}."""
    words = json.load(open(WORDS, encoding="utf-8"))
    # The last round has its own announcement, so neither piece needs every number.
    words["rounds"] = [
        *([f"round-{n}", f"Runde {n}", f"Round {n}"] for n in range(1, MAX_ROUNDS)),
        *([f"of-{n}", f"von {n}", f"of {n}"] for n in range(2, MAX_ROUNDS + 1)),
    ]
    return words


def spoken_text(label, language, emphasized):
    if re.fullmatch(r"[\d-]+", label):
        return ", ".join(DIGITS[language][int(digit)] for digit in label.split("-")) + "."
    if re.fullmatch(r"(Runde|Round) \d+", label):
        return label + ","  # The voice stays up, because "of 6" follows.
    if language == "de":
        for word, spelling in GERMAN_SPELLING:
            label = label.replace(word, spelling)
        label = label.replace("1 Minute", "eine Minute")
    return label.rstrip("!") + ("!" if emphasized or label.endswith("!") else ".")


# Less variation than the default: single words come out more clearly.
def load_voice(folder, voice, noise_scale=0.4, noise_scale_w=0.5):
    path = os.path.join(folder, f"vits-piper-{voice}")
    return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                model=os.path.join(path, f"{voice}.onnx"),
                tokens=os.path.join(path, "tokens.txt"),
                data_dir=os.path.join(path, "espeak-ng-data"),
                noise_scale=noise_scale, noise_scale_w=noise_scale_w,
            ),
            num_threads=2,
        ),
    ))


def write_wav(path, samples, rate):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = (np.clip(np.asarray(samples), -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(data.tobytes())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--voices", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--language", choices=VOICES)
    parser.add_argument("--en-voice", default=VOICES["en"])
    parser.add_argument("--only", help="a category, or a word like combos.jab-cross")
    args = parser.parse_args()

    words = load_words()
    jobs = []
    for language in [args.language] if args.language else VOICES:
        voice = args.en_voice if language == "en" else VOICES[language]
        tts = load_voice(args.voices, voice)
        for category, entries in words.items():
            for name, german, english in entries:
                if args.only and args.only not in (category, f"{category}.{name}"):
                    continue
                text = spoken_text(
                    german if language == "de" else english, language, category in EMPHASIZED
                )
                audio = tts.generate(text, sid=0, speed=SPEED[language])
                source = os.path.abspath(os.path.join(args.out, language, category, f"{name}.wav"))
                write_wav(source, audio.samples, audio.sample_rate)
                jobs.append([source, f"public/sounds/{language}/{category}/{name}.mp3"])
    suffix = f"-{args.language}" if args.language else ""
    with open(os.path.join(args.out, f"jobs{suffix}.json"), "w", encoding="utf-8") as handle:
        json.dump(jobs, handle, indent=1)
    print(f"{len(jobs)} recordings in {args.out}")


if __name__ == "__main__":
    main()
