import { asNumber, asRecord } from '../../../core/storage/parse';

/** The hits of one round. */
export interface RoundPunches {
  readonly count: number;
  /** How long the round was, as far as it was done. */
  readonly seconds: number;
}

/** Rounds shorter than this say nothing about getting slower. */
const MIN_COMPARED_SECONDS = 20;

export function totalPunches(rounds: readonly RoundPunches[]): number {
  return rounds.reduce((total, { count }) => total + count, 0);
}

/** Hits per minute. */
export function pace(rounds: readonly RoundPunches[]): number {
  const seconds = rounds.reduce((total, round) => total + round.seconds, 0);
  return seconds > 0 ? Math.round((totalPunches(rounds) / seconds) * 60) : 0;
}

/**
 * How much slower the last round was than the first, in percent; negative if it was faster.
 * Undefined when there is nothing to compare.
 */
export function slowdown(rounds: readonly RoundPunches[]): number | undefined {
  const compared = rounds.filter(({ seconds }) => seconds >= MIN_COMPARED_SECONDS);
  const first = pace(compared.slice(0, 1));
  return compared.length > 1 && first > 0
    ? Math.round((1 - pace(compared.slice(-1)) / first) * 100)
    : undefined;
}

export function parseRoundPunches(value: unknown): RoundPunches | undefined {
  const record = asRecord(value);
  const count = asNumber(record?.['count'], 0, 9999);
  const seconds = asNumber(record?.['seconds'], 0, 86_400);
  return count !== undefined && seconds !== undefined ? { count, seconds } : undefined;
}
