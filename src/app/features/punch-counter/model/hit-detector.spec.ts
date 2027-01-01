import { HitDetector, LevelFrame, calibrate, hitThreshold } from './hit-detector';

const FRAME_SECONDS = 256 / 48_000;

/** A quiet room in which something thuds at the given times, each fading within 100 ms. */
function room(
  seconds: number,
  sounds: readonly { readonly at: number; readonly peak: number; readonly bass?: number }[],
  background = -50,
): LevelFrame[] {
  return Array.from({ length: Math.round(seconds / FRAME_SECONDS) }, (_, i) => {
    const at = i * FRAME_SECONDS;
    const level = (peak: number, start: number) =>
      at >= start && at < start + 0.15 ? peak - 300 * (at - start) : -Infinity;
    return {
      at,
      full: Math.max(background, ...sounds.map((sound) => level(sound.peak, sound.at))),
      bass: Math.max(
        background - 10,
        ...sounds.map((sound) => level(sound.bass ?? sound.peak - 5, sound.at)),
      ),
    };
  });
}

function count(frames: readonly LevelFrame[], sensitivity = 10, isMasked = false): number {
  const detector = new HitDetector();
  return frames.filter((frame) => detector.process(frame, sensitivity, isMasked)).length;
}

describe('HitDetector', () => {
  it('tells the hits of a fast combination apart', () => {
    const hits = [1, 1.15, 1.32, 1.6, 2.5].map((at) => ({ at, peak: -10 }));
    expect(count(room(3, hits))).toBe(5);
  });

  it('ignores what is too quiet for the sensitivity', () => {
    const hits = [1, 2].map((at) => ({ at, peak: -30 }));
    expect(count(room(3, hits))).toBe(0);
    expect(count(room(3, hits), 15)).toBe(2);
  });

  it('ignores noise that stays loud', () => {
    expect(count(room(3, [], -12), 20)).toBe(0);
  });

  it('ignores the echo of a hit', () => {
    const frames = room(3, [
      { at: 1, peak: -6 },
      { at: 1.13, peak: -24 },
    ]);
    expect(count(frames)).toBe(1);
  });

  it("only hears what has bass while the app's own sounds play", () => {
    const bell = { at: 1, peak: -5, bass: -45 };
    const hit = { at: 1.3, peak: -8 };
    expect(count(room(2, [bell, hit]))).toBe(2);
    expect(count(room(2, [bell, hit]), 10, true)).toBe(1);
  });
});

describe('calibrate', () => {
  const music = [0.5, 1, 1.5, 2].map((at) => ({ at, peak: -26 }));
  const hits = [0.7, 1.2, 1.8, 2.4].map((at, i) => ({ at, peak: -8 - i }));

  it('finds a threshold between the surroundings and the hits', () => {
    const sensitivity = calibrate(room(3, music), room(3, [...music, ...hits]));
    expect(hitThreshold(sensitivity ?? 0)).toBeGreaterThan(-26);
    expect(hitThreshold(sensitivity ?? 0)).toBeLessThan(-11);
    expect(count(room(3, [...music, ...hits]), sensitivity)).toBe(4);
  });

  it('gives up when hits are missing or as loud as everything else', () => {
    expect(calibrate(room(3, music), room(3, music))).toBeUndefined();
    const soft = hits.map(({ at }) => ({ at, peak: -24 }));
    expect(calibrate(room(3, music), room(3, soft))).toBeUndefined();
  });
});
