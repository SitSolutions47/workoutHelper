import { pace, slowdown, totalPunches } from './punches';

describe('punches', () => {
  const rounds = [
    { count: 120, seconds: 180 },
    { count: 100, seconds: 180 },
    { count: 90, seconds: 180 },
  ];

  it('sums up a training', () => {
    expect(totalPunches(rounds)).toBe(310);
    expect(pace(rounds)).toBe(34);
    expect(pace([])).toBe(0);
  });

  it('compares the last round with the first', () => {
    expect(slowdown(rounds)).toBe(25);
    expect(slowdown([...rounds].reverse())).toBe(-33);
    expect(slowdown(rounds.slice(0, 1))).toBeUndefined();
    // Stopped right after it began.
    expect(slowdown([...rounds, { count: 1, seconds: 3 }])).toBe(25);
  });
});
