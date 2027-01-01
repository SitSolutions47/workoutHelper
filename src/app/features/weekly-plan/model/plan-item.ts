import { asNumber, asRecord, asText } from '../../../core/storage/parse';

export const PLAN_LIMITS = { items: 50, title: 60 } as const;

export const DAYS_PER_WEEK = 7;

/** What is planned: one of the user's workouts or favorites, or something without a timer. */
export type PlanKind = 'workout' | 'timer' | 'other';

/** A training that is planned for every week. */
export interface PlanItem {
  readonly id: string;
  /** 0 is Monday. */
  readonly day: number;
  readonly kind: PlanKind;
  /** The workout or favorite. */
  readonly targetId?: string;
  /** The name; for a workout or favorite the one it had when it was planned. */
  readonly title: string;
  /** Local time as `hh:mm`; empty when it isn't set. */
  readonly time: string;
}

/** 0 is Monday, unlike `Date.getDay()`. */
export function weekdayOf(date: Date): number {
  return (date.getDay() + 6) % DAYS_PER_WEEK;
}

/** A day's items by time. Ones without a time keep their order at the end. */
export function itemsOn(items: readonly PlanItem[], day: number): PlanItem[] {
  const key = ({ time }: PlanItem) => time || '99';
  return items.filter((item) => item.day === day).sort((a, b) => key(a).localeCompare(key(b)));
}

export function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function parsePlanItem(value: unknown): PlanItem | undefined {
  const record = asRecord(value);
  const day = asNumber(record?.['day'], 0, DAYS_PER_WEEK - 1);
  const kind = record?.['kind'];
  if (
    !record ||
    typeof record['id'] !== 'string' ||
    day === undefined ||
    (kind !== 'workout' && kind !== 'timer' && kind !== 'other')
  ) {
    return undefined;
  }
  const time = asText(record['time'], 5);
  return {
    id: record['id'],
    day: Math.round(day),
    kind,
    ...(typeof record['targetId'] === 'string' && { targetId: record['targetId'] }),
    title: asText(record['title'], PLAN_LIMITS.title),
    time: isTime(time) ? time : '',
  };
}
