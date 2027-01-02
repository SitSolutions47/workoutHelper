import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { LoggedExercise, parseLoggedExercise } from '../../workout-log/model/logged-exercise';
import { RoundPunches, parseRoundPunches } from '../../punch-counter/model/punches';

export const LOG_LIMITS = {
  title: 60,
  note: 2000,
  detailLabel: 30,
  detailValue: 60,
  details: 12,
  /** Trainings longer than this are almost certainly a typo. */
  minutes: { min: 1, max: 600, step: 5 },
  rounds: { min: 0, max: 200, step: 1 },
} as const;

/** How hard a training felt, from easy to all-out. */
export const EFFORTS = [1, 2, 3, 4, 5] as const;
export type Effort = (typeof EFFORTS)[number];

const SOURCES = ['timer', 'workout', 'listener', 'manual'] as const;

/** Something the user keeps track of, e.g. "Weight" with "72 kg". */
export interface LogDetail {
  label: string;
  value: string;
}

export interface LogEntry {
  readonly id: string;
  /** When the training started, in epoch milliseconds. */
  readonly startedAt: number;
  readonly source: (typeof SOURCES)[number];
  readonly title: string;
  /** Time actually spent, without pauses and skipped parts. */
  readonly seconds: number;
  /** Rounds done. */
  readonly rounds: number;
  /** Rounds the timer had; 0 when unknown. */
  readonly plannedRounds: number;
  readonly note: string;
  /** Undefined when the user didn't rate it. */
  readonly effort?: Effort;
  readonly details: readonly LogDetail[];
  /** Hits in each round, if they were counted. */
  readonly punches?: readonly RoundPunches[];
  /** What was done in detail, if it was logged with the Active Listener. */
  readonly exercises?: readonly LoggedExercise[];
}

export interface LogTotals {
  readonly trainings: number;
  readonly seconds: number;
  readonly rounds: number;
}

export interface LogDay {
  /** Midnight, local time. */
  readonly date: Date;
  readonly trained: boolean;
  readonly isToday: boolean;
}

export function sumEntries(entries: readonly LogEntry[]): LogTotals {
  return {
    trainings: entries.length,
    seconds: entries.reduce((sum, entry) => sum + entry.seconds, 0),
    rounds: entries.reduce((sum, entry) => sum + entry.rounds, 0),
  };
}

/** Monday 0:00 of the week `date` is in. */
export function startOfWeek(date: Date): Date {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday);
}

/** The seven days of the week that starts at `monday`. */
export function weekDays(entries: readonly LogEntry[], monday: Date, now: Date): LogDay[] {
  const trainedDays = new Set(entries.map((entry) => new Date(entry.startedAt).toDateString()));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = date.toDateString();
    return { date, trained: trainedDays.has(key), isToday: key === now.toDateString() };
  });
}

/** Newest first, grouped by calendar month. */
export function groupByMonth(
  entries: readonly LogEntry[],
): { readonly month: Date; readonly entries: LogEntry[] }[] {
  const months = new Map<string, { month: Date; entries: LogEntry[] }>();
  for (const entry of [...entries].sort((a, b) => b.startedAt - a.startedAt)) {
    const date = new Date(entry.startedAt);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const group = months.get(key);
    if (group) {
      group.entries.push(entry);
    } else {
      const month = new Date(date.getFullYear(), date.getMonth(), 1);
      months.set(key, { month, entries: [entry] });
    }
  }
  return [...months.values()];
}

export function parseLogEntry(value: unknown): LogEntry | undefined {
  const record = asRecord(value);
  const startedAt = asNumber(record?.['startedAt'], 0, 8.64e15);
  if (!record || typeof record['id'] !== 'string' || startedAt === undefined) {
    return undefined;
  }
  const source = record['source'];
  return {
    id: record['id'],
    startedAt,
    source: SOURCES.find((known) => known === source) ?? 'manual',
    title: asText(record['title'], LOG_LIMITS.title),
    seconds: asNumber(record['seconds'], 0, 86_400) ?? 0,
    rounds: asNumber(record['rounds'], 0, 9999) ?? 0,
    plannedRounds: asNumber(record['plannedRounds'], 0, 9999) ?? 0,
    note: asText(record['note'], LOG_LIMITS.note),
    effort: EFFORTS.find((effort) => effort === record['effort']),
    details: parseList(record['details'], parseDetail).slice(0, LOG_LIMITS.details),
    ...(record['exercises']
      ? { exercises: parseList(record['exercises'], parseLoggedExercise) }
      : {}),
    ...(record['punches'] ? { punches: parseList(record['punches'], parseRoundPunches) } : {}),
  };
}

function parseDetail(value: unknown): LogDetail | undefined {
  const record = asRecord(value);
  return (
    record && {
      label: asText(record['label'], LOG_LIMITS.detailLabel),
      value: asText(record['value'], LOG_LIMITS.detailValue),
    }
  );
}
