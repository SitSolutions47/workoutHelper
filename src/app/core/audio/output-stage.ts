/** Input range the clipper's curve covers; anything beyond it is held at the ceiling. */
const CLIP_RANGE = 8;
const CURVE_HALF = 4096;
/** Highest output level, with room for overshoot from oversampling. */
const CEILING = 0.92;

/**
 * Where all sounds are mixed: volume, then a soft clipper, so sounds can be boosted well past
 * their recorded level. Peaks are rounded off instead of cut, which avoids harsh distortion.
 * A compressor would sound cleaner, but it evens out most of what the volume adds.
 */
export function createOutputStage(context: BaseAudioContext): GainNode {
  const volume = context.createGain();

  // Wave shapers only accept -1 to 1, so the wider range is scaled into it.
  const scale = context.createGain();
  scale.gain.value = 1 / CLIP_RANGE;
  const clipper = context.createWaveShaper();
  clipper.oversample = '4x';
  clipper.curve = Float32Array.from(
    { length: 2 * CURVE_HALF + 1 },
    (_, i) => CEILING * Math.tanh((i / CURVE_HALF - 1) * CLIP_RANGE),
  );

  volume.connect(scale).connect(clipper).connect(context.destination);
  return volume;
}
