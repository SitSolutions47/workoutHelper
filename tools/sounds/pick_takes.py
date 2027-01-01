"""Re-records spoken callouts that are hard to understand and keeps the clearest take.

Every word is checked with Whisper speech recognition. For words it mishears, several takes with
different speed, emphasis and variation are generated, and the best understood one replaces the
recording. Run it after `generate_speech_piper.py`, on the same --out folder.

Also needs the recognizer, unpacked next to the voices:
https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models (sherpa-onnx-whisper-small.tar.bz2)

    python pick_takes.py --voices <folder> --out <folder> --language de [--part 1/3]
"""

import argparse
import difflib
import itertools
import json
import os
import re
import wave

import numpy as np
import sherpa_onnx

from generate_speech_piper import EMPHASIZED, VOICES, WORDS, load_voice, spoken_text, write_wav

GOOD = 0.8
SPEEDS = (0.92, 0.85, 1.0)
NOISE = ((0.667, 0.8), (0.3, 0.3), (0.5, 0.6))
# How the recognizer may spell words that are pronounced correctly.
SPELLINGS = {"jab": ("jeb", "jepp", "jap", "chab"), "burpees": ("burpies", "börpies", "böpies")}


def normalize(text):
    return re.sub(r"[^a-zäöüß0-9]", "", text.lower())


def similarity(wanted, heard):
    wanted = normalize(wanted)
    options = [wanted]
    for word, spellings in SPELLINGS.items():
        options += [wanted.replace(word, spelling) for spelling in spellings]
    return max(difflib.SequenceMatcher(None, option, normalize(heard)).ratio() for option in options)


def load_recognizer(folder, language):
    model = os.path.join(folder, "sherpa-onnx-whisper-small", "small")
    return sherpa_onnx.OfflineRecognizer.from_whisper(
        encoder=f"{model}-encoder.int8.onnx", decoder=f"{model}-decoder.int8.onnx",
        tokens=f"{model}-tokens.txt", language=language, num_threads=1,
    )


def recognize(recognizer, samples, rate):
    padded = np.concatenate([np.zeros(rate // 2), samples, np.zeros(rate)]).astype("float32")
    stream = recognizer.create_stream()
    stream.accept_waveform(rate, padded)
    recognizer.decode_stream(stream)
    return stream.result.text.strip()


def read_wav(path):
    with wave.open(path) as handle:
        data = np.frombuffer(handle.readframes(handle.getnframes()), dtype="<i2")
        return data / 32768, handle.getframerate()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--voices", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--language", choices=VOICES, required=True)
    parser.add_argument("--part", default="1/1", help="splits the work, e.g. 2/3")
    args = parser.parse_args()
    part, parts = map(int, args.part.split("/"))
    language = args.language

    recognizer = load_recognizer(args.voices, language)
    words = json.load(open(WORDS, encoding="utf-8"))
    entries = [(c, n, de if language == "de" else en) for c, e in words.items() for n, de, en in e]
    weak = []
    for category, name, label in entries[part - 1 :: parts]:
        if re.fullmatch(r"[\d-]+", label):
            continue
        path = os.path.join(args.out, language, category, f"{name}.wav")
        heard = recognize(recognizer, *read_wav(path))
        score = similarity(label, heard)
        if score < GOOD:
            weak.append([score, heard, category, name, label, path])

    for noise in NOISE:
        pending = [entry for entry in weak if entry[0] < GOOD]
        if not pending:
            break
        voice = load_voice(args.voices, VOICES[language], *noise)
        for entry in pending:
            _, _, category, name, label, path = entry
            texts = {spoken_text(label, language, emphasized) for emphasized in (True, False)}
            for text, speed in itertools.product(sorted(texts), SPEEDS):
                audio = voice.generate(text, sid=0, speed=speed)
                heard = recognize(recognizer, np.asarray(audio.samples), audio.sample_rate)
                score = similarity(label, heard)
                if score > entry[0]:
                    entry[:2] = score, heard
                    write_wav(path, audio.samples, audio.sample_rate)
                if score >= 0.95:
                    break
    for score, heard, category, name, label, _ in weak:
        print(f"{score:.2f} {category}.{name} | {label} | {heard}", flush=True)


if __name__ == "__main__":
    main()
