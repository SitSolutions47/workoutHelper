import { TimerSettings } from './timer-settings';

/**
 * How the rounds of a timer follow each other: all alike, getting longer and/or shorter, or as a
 * circuit in which every round is a station.
 */
export const ROUND_PATTERNS = ['equal', 'pyramid', 'ascending', 'descending', 'circuit'] as const;

export type RoundPattern = (typeof ROUND_PATTERNS)[number];

/** Patterns with rounds of different lengths. */
export type LadderPattern = 'pyramid' | 'ascending' | 'descending';

/** The settings that decide how many rounds there are, and how long they last. */
export type RoundSettings = Pick<
  TimerSettings,
  | 'pattern'
  | 'rounds'
  | 'workSeconds'
  | 'breakSeconds'
  | 'peakSeconds'
  | 'stepSeconds'
  | 'stations'
  | 'laps'
  | 'lapBreakSeconds'
>;

/** Where a round is in a circuit. Numbers start at 1. */
export interface StationPosition {
  readonly name: string;
  readonly station: number;
  readonly stations: number;
  readonly lap: number;
  readonly laps: number;
}

export interface RoundLayout {
  readonly workSeconds: number;
  /** Time until the next round; 0 after the last one. */
  readonly breakSeconds: number;
  readonly station?: StationPosition;
}

/** Whether rounds differ in length, from `workSeconds` up to `peakSeconds`. */
export function isLadder(pattern: RoundPattern): pattern is LadderPattern {
  return pattern === 'pyramid' || pattern === 'ascending' || pattern === 'descending';
}

/** Every round of the timer, in order. */
export function roundLayouts(settings: RoundSettings): RoundLayout[] {
  const { breakSeconds } = settings;
  if (settings.pattern === 'circuit') {
    const { stations, laps, workSeconds } = settings;
    return Array.from({ length: stations.length * laps }, (_, index) => {
      const station = index % stations.length;
      const isLast = index === stations.length * laps - 1;
      const endsLap = station === stations.length - 1;
      return {
        workSeconds,
        breakSeconds: isLast ? 0 : endsLap ? settings.lapBreakSeconds : breakSeconds,
        station: {
          name: stations[station],
          station: station + 1,
          stations: stations.length,
          lap: Math.floor(index / stations.length) + 1,
          laps,
        },
      };
    });
  }
  return roundLengths(settings).map((workSeconds, index, { length }) => ({
    workSeconds,
    breakSeconds: index === length - 1 ? 0 : breakSeconds,
  }));
}

/** The length of every round in seconds. */
export function roundLengths(settings: RoundSettings): number[] {
  const { pattern, rounds, workSeconds, stations, laps } = settings;
  switch (pattern) {
    case 'equal':
      return Array.from({ length: rounds }, () => workSeconds);
    case 'circuit':
      return Array.from({ length: stations.length * laps }, () => workSeconds);
    case 'ascending':
      return rungs(settings);
    case 'descending':
      return rungs(settings).reverse();
    case 'pyramid': {
      const up = rungs(settings);
      return [...up, ...up.slice(0, -1).reverse()];
    }
  }
}

export function roundCount(settings: RoundSettings): number {
  return roundLengths(settings).length;
}

/** From the shortest to the longest round. The last step is smaller if it doesn't come out even. */
function rungs({ workSeconds, peakSeconds, stepSeconds }: RoundSettings): number[] {
  const lengths: number[] = [];
  for (let seconds = workSeconds; seconds < peakSeconds; seconds += Math.max(1, stepSeconds)) {
    lengths.push(seconds);
  }
  return [...lengths, peakSeconds];
}
