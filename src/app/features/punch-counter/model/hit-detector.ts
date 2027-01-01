/** How loud the microphone was for about 5 milliseconds, in decibels below the maximum. */
export interface LevelFrame {
  /** Seconds, on the clock of the audio context. */
  readonly at: number;
  readonly full: number;
  readonly bass: number;
}

/** From only very loud hits right beside the phone to quiet ones further away. */
export const SENSITIVITY_LIMITS = { min: 1, max: 20, step: 1 } as const;
export const DEFAULT_SENSITIVITY = 10;

/** A hit is a sudden sound: it gets this much louder within {@link RISE_FRAMES}. */
const RISE_DECIBELS = 10;
const RISE_FRAMES = 6;
/** How much louder than everything around a hit has to be. */
const ABOVE_BACKGROUND_DECIBELS = 12;
/** The echo of a hit is this much quieter than the hit, and fades by so much per second. */
const ECHO_DECIBELS = 6;
const ECHO_FADE_DECIBELS = 40;
/** Even fast combinations leave more time between two hits; less is still the first one. */
const MIN_GAP_SECONDS = 0.1;
/** A bag mostly thuds, while the speaker of a phone has no bass at all. */
const BASS_DECIBELS = -8;
/** How fast the background level follows when it gets louder or quieter, per frame. */
const BACKGROUND_UP = 0.003;
const BACKGROUND_DOWN = 0.05;
const SILENCE_DECIBELS = -100;

/** How loud a hit has to be at least, in decibels below the maximum. */
export function hitThreshold(sensitivity: number): number {
  return -2 * sensitivity - 4;
}

/** Finds hits on a bag or on pads in the sound of a microphone. */
export class HitDetector {
  private readonly recent: LevelFrame[] = [];
  private background: number | undefined;
  private lastHitAt = -Infinity;
  /** How loud the last hit was. */
  private lastPeak = SILENCE_DECIBELS;

  /**
   * Returns whether a hit starts with this frame. While the app itself makes a sound, `isMasked`,
   * only the bass counts, as that isn't part of it.
   */
  process(frame: LevelFrame, sensitivity: number, isMasked: boolean): boolean {
    const background = this.background ?? frame.full;
    const rate = frame.full < background ? BACKGROUND_DOWN : BACKGROUND_UP;
    this.background = background + (frame.full - background) * rate;

    const band = isMasked ? 'bass' : 'full';
    const quietest = Math.min(...this.recent.map((previous) => previous[band]));
    this.recent.push(frame);
    if (this.recent.length > RISE_FRAMES) {
      this.recent.shift();
    }
    const threshold = hitThreshold(sensitivity) + (isMasked ? BASS_DECIBELS : 0);
    const sinceHit = frame.at - this.lastHitAt;
    const echo = this.lastPeak - ECHO_DECIBELS - ECHO_FADE_DECIBELS * sinceHit;
    if (sinceHit < MIN_GAP_SECONDS) {
      this.lastPeak = Math.max(this.lastPeak, frame.full);
    }
    const isHit =
      frame[band] >= threshold &&
      frame.full >= echo &&
      frame[band] - Math.max(quietest, SILENCE_DECIBELS) >= RISE_DECIBELS &&
      frame.full - background >= ABOVE_BACKGROUND_DECIBELS &&
      sinceHit >= MIN_GAP_SECONDS;
    if (isHit) {
      this.lastHitAt = frame.at;
      this.lastPeak = frame.full;
    }
    return isHit;
  }
}

/** How long the peak of a hit takes at most, in seconds. */
const PEAK_SECONDS = 0.05;
/** How many hits are needed to tell how loud they are. */
const CALIBRATION_HITS = 3;
/** Hits that aren't this much louder than everything else can't be told apart from it. */
const MIN_DISTANCE_DECIBELS = 5;

/**
 * Finds the sensitivity for a place: halfway between the loudest sound heard while nobody hit the
 * bag and the softer ones of some hits. Undefined when the two are too similar.
 */
export function calibrate(
  surroundings: readonly LevelFrame[],
  hits: readonly LevelFrame[],
): number | undefined {
  const levels = surroundings.map((frame) => frame.full).sort((a, b) => a - b);
  const usual = levels[Math.floor(levels.length / 2)] ?? SILENCE_DECIBELS;
  const loudest = Math.max(usual + ABOVE_BACKGROUND_DECIBELS, ...onsetPeaks(surroundings));
  const peaks = onsetPeaks(hits)
    .filter((peak) => peak > loudest)
    .sort((a, b) => a - b);
  const soft = peaks[Math.floor(peaks.length / 4)];
  if (peaks.length < CALIBRATION_HITS || soft - loudest < MIN_DISTANCE_DECIBELS) {
    return undefined;
  }
  const { min, max } = SENSITIVITY_LIMITS;
  const threshold = (loudest + soft) / 2;
  return Math.min(max, Math.max(min, Math.round((hitThreshold(0) - threshold) / 2)));
}

/** How loud each sudden sound got. */
function onsetPeaks(frames: readonly LevelFrame[]): number[] {
  const detector = new HitDetector();
  return frames
    .filter((frame) => detector.process(frame, SENSITIVITY_LIMITS.max, false))
    .map(({ at }) =>
      Math.max(
        ...frames
          .filter((frame) => frame.at >= at && frame.at < at + PEAK_SECONDS)
          .map((frame) => frame.full),
      ),
    );
}
