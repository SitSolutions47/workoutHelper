"""Synthesizes the signal sounds as 24 kHz mono WAV, matching the in-app fallback tones."""

import os
import struct
import sys
import wave

import numpy as np

RATE = 24000
OUT = sys.argv[1] if len(sys.argv) > 1 else "signals_synth"


def envelope(length, attack=0.005, decay=None):
    """Exponential decay with a short attack, so nothing clicks."""
    samples = np.arange(length) / RATE
    attack_samples = max(1, int(attack * RATE))
    env = np.exp(-samples / (decay if decay else 0.15))
    ramp = np.minimum(1.0, np.arange(length) / attack_samples)
    return env * ramp


def square(frequency, duration, decay=None):
    t = np.arange(int(duration * RATE)) / RATE
    wave_data = np.sign(np.sin(2 * np.pi * frequency * t))
    # Soften the square edges a little so it carries without being harsh.
    wave_data = 0.7 * wave_data + 0.3 * np.sin(2 * np.pi * frequency * t)
    return wave_data * envelope(len(t), decay=decay or duration * 0.6)


def silence(duration):
    return np.zeros(int(duration * RATE))


def whistle(duration=0.45):
    t = np.arange(int(duration * RATE)) / RATE
    vibrato = 120 * np.sin(2 * np.pi * 30 * t)
    phase = 2 * np.pi * np.cumsum(2600 + vibrato) / RATE
    body = np.sin(phase) + 0.25 * np.sin(2 * phase)
    return body * envelope(len(t), attack=0.02, decay=duration * 0.9)


def clap(duration=0.12):
    length = int(duration * RATE)
    noise = np.random.default_rng(7).normal(0, 1, length)
    # Crude band-pass around 1.2 kHz: difference of two one-pole smoothings.
    def one_pole(signal, cutoff):
        alpha = np.exp(-2 * np.pi * cutoff / RATE)
        out = np.zeros_like(signal)
        previous = 0.0
        for i, value in enumerate(signal):
            previous = alpha * previous + (1 - alpha) * value
            out[i] = previous
        return out

    band = one_pole(noise, 2600) - one_pole(noise, 600)
    return band * envelope(length, attack=0.001, decay=0.035)


def bell(strikes=1, spacing=0.35, duration=1.3):
    """Inharmonic partials give the metallic ring of a boxing bell."""
    total = int((duration + spacing * (strikes - 1)) * RATE)
    out = np.zeros(total)
    partials = [(1.0, 0.55, 1.15), (2.76, 0.30, 0.75), (5.40, 0.14, 0.45), (8.93, 0.06, 0.25)]
    fundamental = 780.0
    for strike in range(strikes):
        offset = int(strike * spacing * RATE)
        length = min(int(duration * RATE), total - offset)
        t = np.arange(length) / RATE
        strike_wave = np.zeros(length)
        for ratio, level, decay in partials:
            strike_wave += level * np.sin(2 * np.pi * fundamental * ratio * t) * np.exp(-t / decay)
        # Strike transient.
        strike_wave[: int(0.004 * RATE)] += 0.4 * np.random.default_rng(3).normal(
            0, 1, int(0.004 * RATE)
        )
        strike_wave *= np.minimum(1.0, np.arange(length) / max(1, int(0.002 * RATE)))
        out[offset : offset + length] += strike_wave
    return out


def time_axis(duration):
    return np.arange(int(duration * RATE)) / RATE


def saw(phase, harmonics):
    """Band-limited sawtooth from a phase in cycles, so high partials don't alias."""
    return sum(np.sin(2 * np.pi * n * phase) / n for n in range(1, harmonics + 1))


def hold(length, attack=0.01, release=0.05):
    """Flat envelope for sustained sounds."""
    edge = np.arange(length) / RATE
    return np.minimum(1.0, edge / attack) * np.minimum(1.0, edge[::-1] / release)


def air_horn(duration=0.8):
    t = time_axis(duration)
    # Three slightly detuned horns; the pitch rises briefly as the air pressure builds.
    bend = t - 0.012 * np.exp(-t / 0.03)
    chord = sum(saw(f * bend, 14) for f in (466, 554, 698))
    return np.tanh(0.8 * chord) * hold(len(t), 0.015, 0.08)


def buzzer(duration=0.6):
    t = time_axis(duration)
    return np.tanh(1.5 * (saw(155 * t, 30) + saw(196 * t, 24))) * hold(len(t), 0.005, 0.03)


def siren(duration=1.2):
    t = time_axis(duration)
    frequency = 950 - 350 * np.cos(2 * np.pi * t / 0.6)
    return np.tanh(1.2 * saw(np.cumsum(frequency) / RATE, 7)) * hold(len(t), 0.02, 0.06)


def alarm():
    high, low = square(1760, 0.09, decay=0.3), square(1320, 0.09, decay=0.3)
    return np.concatenate([high, low] * 3)


def struck(partials, duration, attack=0.001):
    """Sum of decaying (frequency, level, decay) partials."""
    t = time_axis(duration)
    body = sum(level * np.sin(2 * np.pi * f * t) * np.exp(-t / d) for f, level, d in partials)
    return body * np.minimum(1.0, t / attack) * hold(len(t), attack, 0.05)


def gong():
    # Higher partials keep it audible on phone speakers, which drop the fundamental.
    ratios = [(1, 0.6, 1.2), (1.48, 0.5, 1.0), (2.09, 0.6, 0.9), (2.56, 0.4, 0.8),
              (3.39, 0.4, 0.6), (4.25, 0.3, 0.5), (5.8, 0.2, 0.3)]
    return struck([(196 * r, level, d) for r, level, d in ratios], 2.0, attack=0.006)


def chime():
    out = np.zeros(int(1.2 * RATE))
    for index, frequency in enumerate((1047, 1319, 1568)):
        note = struck([(frequency, 1, 0.35), (frequency * 2.76, 0.3, 0.12)], 0.9)
        start = int(index * 0.12 * RATE)
        out[start : start + len(note)] += note
    return out


def cowbell():
    t = time_axis(0.4)
    body = np.tanh(2 * (np.sin(2 * np.pi * 587 * t) + np.sin(2 * np.pi * 845 * t)))
    return body * np.exp(-t / 0.1) * hold(len(t), 0.001, 0.05)


def wood_block():
    return struck([(1050, 1, 0.035), (1690, 0.6, 0.02), (2600, 0.3, 0.01)], 0.18)


def normalize(signal, peak=0.89):  # about -1 dBFS
    signal = np.asarray(signal, dtype=np.float64)
    tail = np.concatenate([signal, np.zeros(int(0.02 * RATE))])
    highest = np.max(np.abs(tail))
    return tail * (peak / highest) if highest > 0 else tail


def write_wav(path, signal):
    data = (normalize(signal) * 32767).astype(np.int16)
    with wave.open(path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(struct.pack(f"<{len(data)}h", *data))
    print(f"  {os.path.basename(path)}: {len(data) / RATE:.2f}s")


SOUNDS = {
    "signals/beep": lambda: square(880, 0.15),
    "signals/beep-high": lambda: square(1320, 0.15),
    "signals/beep-low": lambda: square(440, 0.25),
    "signals/double-beep": lambda: np.concatenate(
        [square(880, 0.1), silence(0.08), square(880, 0.1)]
    ),
    "signals/whistle": whistle,
    "signals/clap": clap,
    "signals/air-horn": air_horn,
    "signals/buzzer": buzzer,
    "signals/siren": siren,
    "signals/alarm": alarm,
    "signals/gong": gong,
    "signals/chime": chime,
    "signals/cowbell": cowbell,
    "signals/wood-block": wood_block,
    "bells/round-start": lambda: bell(strikes=1),
    "bells/round-end": lambda: bell(strikes=3),
}

for name, make in SOUNDS.items():
    path = os.path.join(OUT, name + ".wav")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    write_wav(path, make())
print(f"Wrote {len(SOUNDS)} signal sounds to {OUT}")
