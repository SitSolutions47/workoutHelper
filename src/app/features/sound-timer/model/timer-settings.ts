import { max, min, schema, validate } from '@angular/forms/signals';
import {
  ROUND_END_SOUND,
  ROUND_START_SOUND,
  SPOKEN_COUNTDOWN,
  isSignalId,
  sortCalloutIds,
} from '../sounds/sound-catalog';
import { asText } from '../../../core/storage/parse';
import {
  ROUND_PATTERNS,
  RoundPattern,
  RoundSettings,
  isLadder,
  roundCount,
  roundLayouts,
  roundLengths,
} from './round-layout';

export const SIGNAL_EVENTS = ['roundStart', 'interval', 'countdown', 'roundEnd', 'finish'] as const;

export type SignalEvent = (typeof SIGNAL_EVENTS)[number];

/** Sound id per timer event, or `NO_SOUND`. The countdown may also be {@link SPOKEN_COUNTDOWN}. */
export type SignalSounds = Record<SignalEvent, string>;

/**
 * For two people who take turns: one works, the other one holds or defends. They switch with every
 * round, or with every interval within the rounds.
 */
export const PARTNER_MODES = ['off', 'round', 'interval'] as const;

export type PartnerMode = (typeof PARTNER_MODES)[number];

/** What the one whose turn it is does: attack while the other defends, hit pads, or just work. */
export const PARTNER_ROLES = ['attack', 'pads', 'work'] as const;

export type PartnerRole = (typeof PARTNER_ROLES)[number];

export interface TimerSettings {
  prepSeconds: number;
  /** How rounds follow each other. It decides which of the following settings matter. */
  pattern: RoundPattern;
  /** Number of equal rounds; other patterns have their own way to count, see `roundCount`. */
  rounds: number;
  /** Length of a round, or of the shortest one. */
  workSeconds: number;
  /** Break between two rounds, or the change between two stations of a circuit. */
  breakSeconds: number;
  /** Length of the longest round when they differ. */
  peakSeconds: number;
  /** How much longer or shorter each round is than the one before it. */
  stepSeconds: number;
  /** Names of the stations of a circuit; empty ones are only numbered. */
  stations: string[];
  /** How often all stations of a circuit are done. */
  laps: number;
  lapBreakSeconds: number;
  partnerMode: PartnerMode;
  partnerRole: PartnerRole;
  /** Splits every round into equal parts with a signal between them; 0 is off. */
  intervalSeconds: number;
  /** Counts down the last seconds of every round, break and the preparation; 0 is off. */
  countdownSeconds: number;
  /** Whether random callouts play during rounds. */
  calloutsEnabled: boolean;
  /** Random time between the starts of two callouts is drawn from this range. */
  minGapSeconds: number;
  maxGapSeconds: number;
  /** Callout sound ids, in catalog order. */
  soundIds: string[];
  /** Callouts for the second partner's turns; the same as for the first one if empty. */
  partnerSoundIds: string[];
  /** Callouts that come up more often. May name sounds that aren't selected (anymore). */
  focusIds: string[];
  /** Callouts get closer together from round to round. */
  fasterRounds: boolean;
  /** Callouts get closer together at the end of every round. */
  finalSprint: boolean;
  /** Whether every round begins with "Round 3 of 6" or "Last round". */
  announceRounds: boolean;
  /** Whether the middle of every round is announced. */
  announceHalfway: boolean;
  signals: SignalSounds;
}

interface Limit {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const TIMER_LIMITS = {
  prepSeconds: { min: 0, max: 120, step: 5 },
  rounds: { min: 1, max: 30, step: 1 },
  workSeconds: { min: 5, max: 3600, step: 5 },
  breakSeconds: { min: 0, max: 900, step: 5 },
  gapSeconds: { min: 1, max: 60, step: 0.5 },
  // An interval of at least 5 s leaves room for its signal; the step is unused (a list is offered).
  intervalSeconds: { min: 5, max: 1800, step: 1 },
  countdownSeconds: { min: 0, max: 10, step: 1 },
  stepSeconds: { min: 5, max: 1800, step: 5 },
  laps: { min: 1, max: 10, step: 1 },
  lapBreakSeconds: { min: 0, max: 900, step: 5 },
} as const satisfies Record<string, Limit>;

/** Typical for a circuit; a boxing round would be too long for one exercise. */
const CIRCUIT_WORK_SECONDS = 40;
const CIRCUIT_CHANGE_SECONDS = 20;

export const STATION_LIMITS = { min: 2, max: 20, name: 30 } as const;

export const DEFAULT_SIGNALS: SignalSounds = {
  roundStart: ROUND_START_SOUND.id,
  interval: 'signals.double-beep',
  countdown: 'signals.beep',
  roundEnd: ROUND_END_SOUND.id,
  finish: ROUND_END_SOUND.id,
};

export const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  prepSeconds: 10,
  pattern: 'equal',
  rounds: 3,
  workSeconds: 180,
  breakSeconds: 60,
  peakSeconds: 180,
  stepSeconds: 60,
  stations: [],
  laps: 3,
  lapBreakSeconds: 120,
  partnerMode: 'off',
  partnerRole: 'attack',
  intervalSeconds: 0,
  countdownSeconds: 3,
  calloutsEnabled: false,
  minGapSeconds: 5,
  maxGapSeconds: 10,
  soundIds: [],
  partnerSoundIds: [],
  focusIds: [],
  fasterRounds: false,
  finalSprint: false,
  announceRounds: false,
  announceHalfway: false,
  signals: DEFAULT_SIGNALS,
};

export const timerSettingsSchema = schema<TimerSettings>((path) => {
  min(path.prepSeconds, TIMER_LIMITS.prepSeconds.min);
  max(path.prepSeconds, TIMER_LIMITS.prepSeconds.max);
  min(path.rounds, TIMER_LIMITS.rounds.min);
  max(path.rounds, TIMER_LIMITS.rounds.max);
  min(path.workSeconds, TIMER_LIMITS.workSeconds.min);
  // The shortest round stays shorter than the longest one.
  max(path.workSeconds, ({ valueOf }) =>
    isLadder(valueOf(path.pattern))
      ? valueOf(path.peakSeconds) - TIMER_LIMITS.stepSeconds.min
      : TIMER_LIMITS.workSeconds.max,
  );
  min(path.peakSeconds, ({ valueOf }) =>
    isLadder(valueOf(path.pattern))
      ? valueOf(path.workSeconds) + TIMER_LIMITS.stepSeconds.min
      : TIMER_LIMITS.workSeconds.min,
  );
  max(path.peakSeconds, TIMER_LIMITS.workSeconds.max);
  min(path.stepSeconds, TIMER_LIMITS.stepSeconds.min);
  max(path.stepSeconds, TIMER_LIMITS.stepSeconds.max);
  validate(path.stepSeconds, ({ valueOf }) =>
    roundsFit(valueOf(path)) ? undefined : { kind: 'tooManyRounds' },
  );
  min(path.laps, TIMER_LIMITS.laps.min);
  max(path.laps, TIMER_LIMITS.laps.max);
  min(path.lapBreakSeconds, TIMER_LIMITS.lapBreakSeconds.min);
  max(path.lapBreakSeconds, TIMER_LIMITS.lapBreakSeconds.max);
  min(path.breakSeconds, TIMER_LIMITS.breakSeconds.min);
  max(path.breakSeconds, TIMER_LIMITS.breakSeconds.max);
  min(path.countdownSeconds, TIMER_LIMITS.countdownSeconds.min);
  max(path.countdownSeconds, TIMER_LIMITS.countdownSeconds.max);
  validate(path.intervalSeconds, ({ value, valueOf }) =>
    intervalFits(value(), roundLengths(valueOf(path))) ? undefined : { kind: 'intervalFit' },
  );
  // The gap bounds constrain each other, so the range can never be inverted.
  min(path.minGapSeconds, TIMER_LIMITS.gapSeconds.min);
  max(path.minGapSeconds, ({ valueOf }) => valueOf(path.maxGapSeconds));
  min(path.maxGapSeconds, ({ valueOf }) => valueOf(path.minGapSeconds));
  max(path.maxGapSeconds, TIMER_LIMITS.gapSeconds.max);
});

/** Whether the steps of a pyramid are large enough to end up with a sensible number of rounds. */
export function roundsFit(settings: RoundSettings): boolean {
  return !isLadder(settings.pattern) || roundCount(settings) <= TIMER_LIMITS.rounds.max;
}

/**
 * Whether rounds of these lengths split into whole intervals of `intervalSeconds` (0 is off). The
 * shortest of them may be a single interval.
 */
export function intervalFits(intervalSeconds: number, lengths: readonly number[]): boolean {
  return (
    intervalSeconds === 0 ||
    (intervalSeconds >= TIMER_LIMITS.intervalSeconds.min &&
      intervalSeconds < Math.max(...lengths) &&
      lengths.every((seconds) => Number.isInteger(seconds / intervalSeconds)))
  );
}

/**
 * The settings with another round pattern, and lengths that make sense for it: switching three
 * rounds of 3:00 to a pyramid gives 1:00, 2:00, 3:00, 2:00, 1:00.
 */
export function withPattern(
  settings: TimerSettings,
  pattern: RoundPattern,
  defaultStations: readonly string[],
): TimerSettings {
  const next = { ...settings, pattern };
  const { step, min: shortest } = TIMER_LIMITS.workSeconds;
  if (settings.pattern === 'circuit' && pattern !== 'circuit') {
    next.workSeconds = DEFAULT_TIMER_SETTINGS.workSeconds;
    next.breakSeconds = DEFAULT_TIMER_SETTINGS.breakSeconds;
  }
  if (isLadder(pattern) && !isLadder(settings.pattern)) {
    const third = Math.max(shortest, Math.round(next.workSeconds / 3 / step) * step);
    next.workSeconds = third;
    next.peakSeconds = Math.min(3 * third, TIMER_LIMITS.workSeconds.max);
    next.stepSeconds = third;
  } else if (!isLadder(pattern) && isLadder(settings.pattern)) {
    next.workSeconds = settings.peakSeconds;
  }
  if (pattern === 'circuit' && settings.pattern !== 'circuit') {
    next.workSeconds = CIRCUIT_WORK_SECONDS;
    next.breakSeconds = CIRCUIT_CHANGE_SECONDS;
    if (settings.stations.length < STATION_LIMITS.min) {
      next.stations = [...defaultStations];
    }
  }
  return intervalFits(next.intervalSeconds, roundLengths(next))
    ? next
    : { ...next, intervalSeconds: 0 };
}

/** Every interval length that splits rounds of these lengths into equal parts. */
export function intervalOptions(lengths: readonly number[]): number[] {
  const options: number[] = [];
  const longest = Math.max(...lengths);
  for (let seconds = TIMER_LIMITS.intervalSeconds.min; seconds <= longest / 2; seconds++) {
    if (intervalFits(seconds, lengths)) {
      options.push(seconds);
    }
  }
  return options;
}

/** Total workout length including preparation, in seconds. */
export function workoutDuration(settings: TimerSettings): number {
  return roundLayouts(settings).reduce(
    (total, round) => total + round.workSeconds + round.breakSeconds,
    settings.prepSeconds,
  );
}

export function sameTimerSettings(a: TimerSettings, b: TimerSettings): boolean {
  return (
    a.prepSeconds === b.prepSeconds &&
    sameRounds(a, b) &&
    a.partnerMode === b.partnerMode &&
    (a.partnerMode === 'off' ||
      (a.partnerRole === b.partnerRole && sameIds(a.partnerSoundIds, b.partnerSoundIds))) &&
    a.intervalSeconds === b.intervalSeconds &&
    a.countdownSeconds === b.countdownSeconds &&
    a.calloutsEnabled === b.calloutsEnabled &&
    a.minGapSeconds === b.minGapSeconds &&
    a.maxGapSeconds === b.maxGapSeconds &&
    a.fasterRounds === b.fasterRounds &&
    a.finalSprint === b.finalSprint &&
    a.announceRounds === b.announceRounds &&
    a.announceHalfway === b.announceHalfway &&
    sameIds(a.soundIds, b.soundIds) &&
    sameIds(focusedSounds(a), focusedSounds(b)) &&
    SIGNAL_EVENTS.every((event) => a.signals[event] === b.signals[event])
  );
}

/** Only compares what matters for the pattern, as the rest can't be seen in the form. */
function sameRounds(a: RoundSettings, b: RoundSettings): boolean {
  const [first, second] = [roundLayouts(a), roundLayouts(b)];
  return (
    a.pattern === b.pattern &&
    first.length === second.length &&
    // A single round has no break, but the form still shows one.
    a.breakSeconds === b.breakSeconds &&
    first.every(
      (round, index) =>
        round.workSeconds === second[index].workSeconds &&
        round.breakSeconds === second[index].breakSeconds &&
        round.station?.name === second[index].station?.name &&
        round.station?.lap === second[index].station?.lap,
    )
  );
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Deep copy, so editing the copy never changes a stored preset. */
export function copyTimerSettings(settings: TimerSettings): TimerSettings {
  return {
    ...settings,
    stations: [...settings.stations],
    soundIds: [...settings.soundIds],
    partnerSoundIds: [...settings.partnerSoundIds],
    focusIds: [...settings.focusIds],
    signals: { ...settings.signals },
  };
}

/** The selected callouts that come up more often. None when that would be all of them. */
export function focusedSounds({ soundIds, focusIds }: TimerSettings): string[] {
  const focused = soundIds.filter((id) => focusIds.includes(id));
  return focused.length < soundIds.length ? focused : [];
}

/** Whether callouts will be heard: switching them on alone does nothing until sounds are picked. */
export function playsCallouts(settings: TimerSettings): boolean {
  return settings.calloutsEnabled && settings.soundIds.length > 0;
}

/** Every sound the settings refer to, including special choices such as `NO_SOUND`. */
export function usedSoundIds(settings: TimerSettings): string[] {
  return [
    ...settings.soundIds,
    ...settings.partnerSoundIds,
    ...SIGNAL_EVENTS.map((event) => settings.signals[event]),
  ];
}

/** The settings without a sound that was deleted; its signals fall back to the default ones. */
export function withoutSound(settings: TimerSettings, soundId: string): TimerSettings {
  if (!usedSoundIds(settings).includes(soundId)) {
    return settings;
  }
  const signals = { ...settings.signals };
  for (const event of SIGNAL_EVENTS) {
    if (signals[event] === soundId) {
      signals[event] = DEFAULT_SIGNALS[event];
    }
  }
  return {
    ...settings,
    soundIds: settings.soundIds.filter((id) => id !== soundId),
    partnerSoundIds: settings.partnerSoundIds.filter((id) => id !== soundId),
    focusIds: settings.focusIds.filter((id) => id !== soundId),
    signals,
  };
}

/**
 * Settings saved before a field existed get the value that matches how the timer behaved back
 * then, e.g. no countdown, rather than today's defaults.
 */
const LEGACY_SETTINGS = {
  intervalSeconds: 0,
  countdownSeconds: 0,
  calloutsEnabled: true,
  fasterRounds: false,
  finalSprint: false,
  announceRounds: false,
  announceHalfway: false,
  signals: DEFAULT_SIGNALS,
} as const;

/**
 * Validates settings read from storage. Values are clamped into the current limits and unknown
 * sound ids are dropped, so data saved by older app versions stays usable.
 */
export function parseTimerSettings(value: unknown): TimerSettings | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const number = (key: keyof TimerSettings, limit: Limit) => {
    const raw = record[key];
    return typeof raw === 'number' && Number.isFinite(raw)
      ? Math.min(limit.max, Math.max(limit.min, raw))
      : undefined;
  };

  const prepSeconds = number('prepSeconds', TIMER_LIMITS.prepSeconds);
  const rounds = number('rounds', TIMER_LIMITS.rounds);
  const workSeconds = number('workSeconds', TIMER_LIMITS.workSeconds);
  const breakSeconds = number('breakSeconds', TIMER_LIMITS.breakSeconds);
  const minGapSeconds = number('minGapSeconds', TIMER_LIMITS.gapSeconds);
  const maxGapSeconds = number('maxGapSeconds', TIMER_LIMITS.gapSeconds);
  const rawSoundIds = record['soundIds'];
  if (
    prepSeconds === undefined ||
    rounds === undefined ||
    workSeconds === undefined ||
    breakSeconds === undefined ||
    minGapSeconds === undefined ||
    maxGapSeconds === undefined ||
    !Array.isArray(rawSoundIds)
  ) {
    return undefined;
  }

  const choice = <T extends string>(
    key: keyof TimerSettings,
    options: readonly T[],
    fallback: T,
  ): T => options.find((option) => option === record[key]) ?? fallback;
  const whole = (key: 'laps' | 'lapBreakSeconds' | 'stepSeconds' | 'peakSeconds', limit: Limit) =>
    Math.round(number(key, limit) ?? DEFAULT_TIMER_SETTINGS[key]);
  const stations = parseStations(record['stations']);
  const layout: RoundSettings = {
    pattern: choice('pattern', ROUND_PATTERNS, 'equal'),
    rounds: Math.round(rounds),
    workSeconds,
    breakSeconds,
    peakSeconds: whole('peakSeconds', TIMER_LIMITS.workSeconds),
    stepSeconds: whole('stepSeconds', TIMER_LIMITS.stepSeconds),
    stations,
    laps: whole('laps', TIMER_LIMITS.laps),
    lapBreakSeconds: whole('lapBreakSeconds', TIMER_LIMITS.lapBreakSeconds),
  };
  const isPossible =
    layout.pattern === 'circuit'
      ? stations.length >= STATION_LIMITS.min
      : !isLadder(layout.pattern) || (layout.peakSeconds > workSeconds && roundsFit(layout));
  const roundSettings: RoundSettings = isPossible ? layout : { ...layout, pattern: 'equal' };

  const rawInterval = record['intervalSeconds'];
  const intervalSeconds = typeof rawInterval === 'number' ? Math.round(rawInterval) : NaN;
  const countdownSeconds = number('countdownSeconds', TIMER_LIMITS.countdownSeconds);
  const flag = (
    key: 'calloutsEnabled' | 'fasterRounds' | 'finalSprint' | 'announceRounds' | 'announceHalfway',
  ) => {
    const raw = record[key];
    return typeof raw === 'boolean' ? raw : LEGACY_SETTINGS[key];
  };
  const soundIds = parseCalloutIds(rawSoundIds);

  return {
    prepSeconds,
    ...roundSettings,
    partnerMode: choice('partnerMode', PARTNER_MODES, 'off'),
    partnerRole: choice('partnerRole', PARTNER_ROLES, 'attack'),
    partnerSoundIds: parseCalloutIds(record['partnerSoundIds']),
    intervalSeconds: intervalFits(intervalSeconds, roundLengths(roundSettings))
      ? intervalSeconds
      : LEGACY_SETTINGS.intervalSeconds,
    countdownSeconds:
      countdownSeconds === undefined
        ? LEGACY_SETTINGS.countdownSeconds
        : Math.round(countdownSeconds),
    calloutsEnabled: flag('calloutsEnabled'),
    minGapSeconds: Math.min(minGapSeconds, maxGapSeconds),
    maxGapSeconds: Math.max(minGapSeconds, maxGapSeconds),
    soundIds,
    focusIds: parseCalloutIds(record['focusIds']).filter((id) => soundIds.includes(id)),
    fasterRounds: flag('fasterRounds'),
    finalSprint: flag('finalSprint'),
    announceRounds: flag('announceRounds'),
    announceHalfway: flag('announceHalfway'),
    signals: parseSignals(record['signals']),
  };
}

function parseStations(value: unknown): string[] {
  return Array.isArray(value)
    ? value.slice(0, STATION_LIMITS.max).map((name) => asText(name, STATION_LIMITS.name))
    : [];
}

function parseCalloutIds(value: unknown): string[] {
  return Array.isArray(value)
    ? sortCalloutIds(value.filter((id): id is string => typeof id === 'string'))
    : [];
}

function parseSignals(value: unknown): SignalSounds {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const signals = { ...LEGACY_SETTINGS.signals };
  for (const event of SIGNAL_EVENTS) {
    const id = record[event];
    if (
      typeof id === 'string' &&
      (isSignalId(id) || (event === 'countdown' && id === SPOKEN_COUNTDOWN))
    ) {
      signals[event] = id;
    }
  }
  return signals;
}
