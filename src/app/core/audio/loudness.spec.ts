import { loudnessGain } from './loudness';

const RATE = 8000;

function tone(level: number, seconds: number): Float32Array {
  return Float32Array.from({ length: RATE * seconds }, (_, i) => (i % 2 ? level : -level));
}

describe('loudnessGain', () => {
  it('brings quiet and loud sounds to the same level', () => {
    expect(loudnessGain(tone(0.1, 0.5), RATE) * 0.1).toBeCloseTo(0.32);
    expect(loudnessGain(tone(0.8, 0.5), RATE) * 0.8).toBeCloseTo(0.32);
  });

  it('ignores silence around a sound', () => {
    const padded = new Float32Array(RATE * 2);
    padded.set(tone(0.2, 0.2), RATE);
    expect(loudnessGain(padded, RATE) * 0.2).toBeCloseTo(0.32);
  });

  it('limits the boost and leaves silence alone', () => {
    expect(loudnessGain(tone(0.001, 0.5), RATE)).toBe(8);
    expect(loudnessGain(new Float32Array(RATE), RATE)).toBe(1);
  });
});
