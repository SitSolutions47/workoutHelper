/** Loudness every sound is brought to, as RMS (about -10 dBFS); the output stage limits peaks. */
const TARGET_RMS = 0.32;
/** Keeps near-silent files from being amplified into noise. */
const MAX_GAIN = 8;
/** Roughly how long the ear integrates loudness over; short sounds are judged by their loudest part. */
const WINDOW_SECONDS = 0.1;

/** The gain that makes a sound as loud as all others, judged by its loudest moment. */
export function loudnessGain(samples: Float32Array, sampleRate: number): number {
  const size = Math.max(1, Math.round(sampleRate * WINDOW_SECONDS));
  let sum = 0;
  let loudest = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] ** 2;
    if (i >= size) {
      sum -= samples[i - size] ** 2;
    }
    loudest = Math.max(loudest, sum);
  }
  const rms = Math.sqrt(loudest / size);
  return rms > 0 ? Math.min(MAX_GAIN, TARGET_RMS / rms) : 1;
}
