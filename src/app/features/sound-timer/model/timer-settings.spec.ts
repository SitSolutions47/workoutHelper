import { form } from '@angular/forms/signals';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { roundLengths } from './round-layout';
import {
  DEFAULT_SIGNALS,
  DEFAULT_TIMER_SETTINGS,
  TIMER_LIMITS,
  TimerSettings,
  copyTimerSettings,
  focusedSounds,
  intervalFits,
  intervalOptions,
  parseTimerSettings,
  playsCallouts,
  sameTimerSettings,
  timerSettingsSchema,
  usedSoundIds,
  withPattern,
  withoutSound,
  workoutDuration,
} from './timer-settings';

describe('workoutDuration', () => {
  it('counts prep, every round and the breaks between them', () => {
    expect(workoutDuration(DEFAULT_TIMER_SETTINGS)).toBe(10 + 3 * 180 + 2 * 60);
  });

  it('has no trailing break after the last round', () => {
    const single: TimerSettings = { ...DEFAULT_TIMER_SETTINGS, rounds: 1, prepSeconds: 0 };
    expect(workoutDuration(single)).toBe(180);
  });
});

describe('sameTimerSettings', () => {
  it('compares values, selected sounds and signals', () => {
    const copy = copyTimerSettings(DEFAULT_TIMER_SETTINGS);
    expect(sameTimerSettings(DEFAULT_TIMER_SETTINGS, copy)).toBe(true);
    expect(sameTimerSettings(DEFAULT_TIMER_SETTINGS, { ...copy, rounds: 5 })).toBe(false);
    expect(sameTimerSettings(DEFAULT_TIMER_SETTINGS, { ...copy, soundIds: ['numbers.1'] })).toBe(
      false,
    );
    expect(sameTimerSettings(DEFAULT_TIMER_SETTINGS, { ...copy, intervalSeconds: 60 })).toBe(false);
    expect(sameTimerSettings(DEFAULT_TIMER_SETTINGS, { ...copy, calloutsEnabled: true })).toBe(
      false,
    );
    expect(
      sameTimerSettings(DEFAULT_TIMER_SETTINGS, {
        ...copy,
        signals: { ...copy.signals, finish: 'signals.whistle' },
      }),
    ).toBe(false);
  });
});

describe('intervals', () => {
  it('only fit when they split the round into whole parts', () => {
    expect(intervalFits(0, [180])).toBe(true);
    expect(intervalFits(30, [180])).toBe(true);
    expect(intervalFits(40, [180])).toBe(false);
    expect(intervalFits(180, [180])).toBe(false);
    expect(intervalFits(3, [180])).toBe(false);
  });

  it('offers every fitting interval from the minimum up to half the round', () => {
    expect(intervalOptions([60])).toEqual([5, 6, 10, 12, 15, 20, 30]);
    expect(intervalOptions([5])).toEqual([]);
  });
});

describe('timerSettingsSchema', () => {
  function validate(settings: TimerSettings) {
    return TestBed.runInInjectionContext(() => form(signal(settings), timerSettingsSchema));
  }

  it('rejects an interval that does not fit the round', () => {
    const settingsForm = validate({ ...DEFAULT_TIMER_SETTINGS, intervalSeconds: 40 });

    expect(settingsForm.intervalSeconds().invalid()).toBe(true);
  });

  it('accepts callouts without sounds, which just stay silent', () => {
    const settings = { ...DEFAULT_TIMER_SETTINGS, calloutsEnabled: true, soundIds: [] };

    expect(validate(settings)().valid()).toBe(true);
    expect(playsCallouts(settings)).toBe(false);
    expect(playsCallouts({ ...settings, soundIds: ['numbers.1'] })).toBe(true);
  });
});

describe('callouts', () => {
  it('are off and have no sounds selected by default', () => {
    expect(DEFAULT_TIMER_SETTINGS.calloutsEnabled).toBe(false);
    expect(DEFAULT_TIMER_SETTINGS.soundIds).toEqual([]);
  });
});

describe('withoutSound', () => {
  it('removes a deleted sound from the callouts and signals', () => {
    const settings: TimerSettings = {
      ...DEFAULT_TIMER_SETTINGS,
      calloutsEnabled: true,
      soundIds: ['numbers.1', 'own.a'],
      signals: { ...DEFAULT_SIGNALS, finish: 'own.a' },
    };

    const result = withoutSound(settings, 'own.a');

    expect(result.soundIds).toEqual(['numbers.1']);
    expect(result.signals.finish).not.toBe('own.a');
    expect(usedSoundIds(result)).not.toContain('own.a');
  });
});

describe('parseTimerSettings', () => {
  it('accepts stored settings and orders sounds like the catalog', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      soundIds: ['colors.red', 'numbers.2', 'numbers.1'],
    });

    expect(parsed?.soundIds).toEqual(['numbers.1', 'numbers.2', 'colors.red']);
  });

  it('rejects values that are not settings', () => {
    expect(parseTimerSettings(undefined)).toBeUndefined();
    expect(parseTimerSettings('3 rounds')).toBeUndefined();
    expect(parseTimerSettings({ rounds: 3 })).toBeUndefined();
    expect(parseTimerSettings({ ...DEFAULT_TIMER_SETTINGS, workSeconds: 'long' })).toBeUndefined();
    expect(
      parseTimerSettings({ ...DEFAULT_TIMER_SETTINGS, soundIds: 'numbers.1' }),
    ).toBeUndefined();
  });

  it('clamps values into the supported range', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      rounds: 999,
      workSeconds: -5,
      prepSeconds: Number.MAX_SAFE_INTEGER,
    });

    expect(parsed?.rounds).toBe(TIMER_LIMITS.rounds.max);
    expect(parsed?.workSeconds).toBe(TIMER_LIMITS.workSeconds.min);
    expect(parsed?.prepSeconds).toBe(TIMER_LIMITS.prepSeconds.max);
  });

  it('repairs an inverted gap range', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      minGapSeconds: 12,
      maxGapSeconds: 4,
    });

    expect(parsed?.minGapSeconds).toBe(4);
    expect(parsed?.maxGapSeconds).toBe(12);
  });

  it('gives settings saved before intervals, countdowns and signals existed their old behavior', () => {
    const legacy = {
      prepSeconds: 10,
      rounds: 3,
      workSeconds: 180,
      breakSeconds: 60,
      minGapSeconds: 5,
      maxGapSeconds: 10,
      soundIds: ['numbers.1'],
    };

    expect(parseTimerSettings(legacy)).toEqual({
      ...DEFAULT_TIMER_SETTINGS,
      ...legacy,
      intervalSeconds: 0,
      countdownSeconds: 0,
      calloutsEnabled: true,
      focusIds: [],
      fasterRounds: false,
      finalSprint: false,
      announceRounds: false,
      announceHalfway: false,
      signals: DEFAULT_SIGNALS,
    });
  });

  it('only keeps focused callouts that are selected', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      soundIds: ['numbers.1', 'numbers.2'],
      focusIds: ['numbers.2', 'numbers.3', 7],
      fasterRounds: true,
      finalSprint: 'yes',
    });

    expect(parsed?.focusIds).toEqual(['numbers.2']);
    expect(parsed?.fasterRounds).toBe(true);
    expect(parsed?.finalSprint).toBe(false);
  });

  it('drops an interval that no longer fits and unknown signal sounds', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      intervalSeconds: 40,
      signals: { ...DEFAULT_SIGNALS, roundStart: 'signals.unknown', countdown: 'spoken' },
    });

    expect(parsed?.intervalSeconds).toBe(0);
    expect(parsed?.signals.roundStart).toBe(DEFAULT_SIGNALS.roundStart);
    expect(parsed?.signals.countdown).toBe('spoken');
  });

  it('drops sound ids that no longer exist in the catalog', () => {
    const parsed = parseTimerSettings({
      ...DEFAULT_TIMER_SETTINGS,
      soundIds: ['numbers.1', 'colors.turquoise', 'numbers.99', 42],
    });

    expect(parsed?.soundIds).toEqual(['numbers.1']);
  });
});

describe('focusedSounds', () => {
  const settings = (soundIds: string[], focusIds: string[]) => ({
    ...DEFAULT_TIMER_SETTINGS,
    soundIds,
    focusIds,
  });

  it('ignores a focus on everything or on sounds that are no longer selected', () => {
    expect(focusedSounds(settings(['a', 'b', 'c'], ['c', 'a', 'x']))).toEqual(['a', 'c']);
    expect(focusedSounds(settings(['a', 'b'], ['a', 'b']))).toEqual([]);
    expect(focusedSounds(settings([], ['a']))).toEqual([]);
  });

  it('decides whether two timers are the same', () => {
    const plain = settings(['a', 'b'], []);
    expect(sameTimerSettings(plain, settings(['a', 'b'], ['x']))).toBe(true);
    expect(sameTimerSettings(plain, settings(['a', 'b'], ['a']))).toBe(false);
    expect(sameTimerSettings(plain, { ...plain, announceRounds: true })).toBe(false);
  });
});

describe('round patterns', () => {
  const CIRCUIT: TimerSettings = {
    ...DEFAULT_TIMER_SETTINGS,
    pattern: 'circuit',
    stations: ['Squats', 'Plank'],
    laps: 3,
    workSeconds: 40,
    breakSeconds: 20,
    lapBreakSeconds: 60,
  };
  const PYRAMID: TimerSettings = {
    ...DEFAULT_TIMER_SETTINGS,
    pattern: 'pyramid',
    workSeconds: 60,
    peakSeconds: 180,
    stepSeconds: 60,
    breakSeconds: 30,
  };

  it('count with their own lengths and breaks', () => {
    expect(workoutDuration(PYRAMID)).toBe(10 + 9 * 60 + 4 * 30);
    expect(workoutDuration(CIRCUIT)).toBe(10 + 6 * 40 + 3 * 20 + 2 * 60);
  });

  it('survive being stored', () => {
    for (const settings of [CIRCUIT, PYRAMID, { ...PYRAMID, partnerMode: 'round' as const }]) {
      expect(parseTimerSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
    }
  });

  it('become equal rounds when stored values make no sense', () => {
    expect(parseTimerSettings({ ...CIRCUIT, stations: ['One'] })?.pattern).toBe('equal');
    expect(parseTimerSettings({ ...PYRAMID, peakSeconds: 30 })?.pattern).toBe('equal');
    expect(parseTimerSettings({ ...PYRAMID, peakSeconds: 3600, stepSeconds: 5 })?.pattern).toBe(
      'equal',
    );
    expect(parseTimerSettings({ ...PYRAMID, pattern: 'spiral' })?.pattern).toBe('equal');
  });

  it('only accept intervals that fit every round', () => {
    expect(intervalOptions([60, 90, 120])).toEqual([5, 6, 10, 15, 30]);
    expect(intervalFits(60, [60, 120])).toBe(true);
    expect(intervalFits(40, [60, 120])).toBe(false);
  });

  it('differ when something visible differs', () => {
    expect(sameTimerSettings(CIRCUIT, { ...CIRCUIT, stations: ['Squats', 'Lunges'] })).toBe(false);
    expect(sameTimerSettings(CIRCUIT, { ...CIRCUIT, lapBreakSeconds: 90 })).toBe(false);
    // The number of equal rounds isn't shown for a circuit.
    expect(sameTimerSettings(CIRCUIT, { ...CIRCUIT, rounds: 9 })).toBe(true);
  });

  it('start with sensible lengths when switching', () => {
    const pyramid = withPattern(DEFAULT_TIMER_SETTINGS, 'pyramid', []);
    expect(roundLengths(pyramid)).toEqual([60, 120, 180, 120, 60]);
    expect(withPattern(pyramid, 'equal', []).workSeconds).toBe(180);

    const circuit = withPattern(DEFAULT_TIMER_SETTINGS, 'circuit', ['Squats', 'Plank']);
    expect(circuit.stations).toEqual(['Squats', 'Plank']);
    expect(circuit.workSeconds).toBeLessThan(60);
    expect(roundLengths(withPattern(circuit, 'pyramid', []))).toEqual(roundLengths(pyramid));
  });
});
