import { asNumber, asRecord, parseList } from '../../../core/storage/parse';

/** How to react: tap the screen, or hit the bag, which the microphone hears. */
export const REACTION_MODES = ['tap', 'hit'] as const;
export type ReactionMode = (typeof REACTION_MODES)[number];

export const ATTEMPTS = 5;
/** Faster than any human: the reaction was to something else. */
export const MIN_REACTION_MS = 100;
const MAX_REACTION_MS = 10_000;

/** A finished test. */
export interface ReactionSession {
  /** When it was, in epoch milliseconds. */
  readonly at: number;
  readonly mode: ReactionMode;
  /** In milliseconds. */
  readonly times: readonly number[];
}

export function averageTime({ times }: Pick<ReactionSession, 'times'>): number {
  return Math.round(times.reduce((sum, time) => sum + time, 0) / times.length);
}

export function bestTime({ times }: Pick<ReactionSession, 'times'>): number {
  return Math.round(Math.min(...times));
}

export function parseReactionSession(value: unknown): ReactionSession | undefined {
  const record = asRecord(value);
  const at = asNumber(record?.['at'], 0, 8.64e15);
  const times = parseList(record?.['times'], (time) =>
    asNumber(time, MIN_REACTION_MS, MAX_REACTION_MS),
  );
  return at !== undefined && times.length > 0
    ? { at, mode: record?.['mode'] === 'hit' ? 'hit' : 'tap', times }
    : undefined;
}
