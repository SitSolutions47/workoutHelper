import { roundCount, roundLayouts, roundLengths } from './round-layout';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from './timer-settings';

const settings = (changes: Partial<TimerSettings>): TimerSettings => ({
  ...DEFAULT_TIMER_SETTINGS,
  ...changes,
});

describe('roundLengths', () => {
  const ladder = { workSeconds: 60, peakSeconds: 180, stepSeconds: 60 };

  it('rise and fall in a pyramid, with the longest round once', () => {
    expect(roundLengths(settings({ ...ladder, pattern: 'pyramid' }))).toEqual([
      60, 120, 180, 120, 60,
    ]);
  });

  it('only rise or only fall', () => {
    expect(roundLengths(settings({ ...ladder, pattern: 'ascending' }))).toEqual([60, 120, 180]);
    expect(roundLengths(settings({ ...ladder, pattern: 'descending' }))).toEqual([180, 120, 60]);
  });

  it('always reach the longest round, even if the steps do not come out even', () => {
    expect(roundLengths(settings({ ...ladder, pattern: 'ascending', peakSeconds: 150 }))).toEqual([
      60, 120, 150,
    ]);
  });
});

describe('roundLayouts', () => {
  it('leaves out the break after the last round', () => {
    const rounds = roundLayouts(settings({ rounds: 3, workSeconds: 180, breakSeconds: 60 }));
    expect(rounds.map((round) => round.breakSeconds)).toEqual([60, 60, 0]);
  });

  it('goes through all stations in every lap of a circuit', () => {
    const circuit = settings({
      pattern: 'circuit',
      stations: ['Squats', 'Plank'],
      laps: 2,
      workSeconds: 40,
      breakSeconds: 20,
      lapBreakSeconds: 90,
    });
    const rounds = roundLayouts(circuit);

    expect(roundCount(circuit)).toBe(4);
    expect(rounds.map(({ station }) => [station?.name, station?.lap])).toEqual([
      ['Squats', 1],
      ['Plank', 1],
      ['Squats', 2],
      ['Plank', 2],
    ]);
    expect(rounds.map((round) => round.breakSeconds)).toEqual([20, 90, 20, 0]);
  });
});
