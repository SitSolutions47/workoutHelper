import { formatClock } from '../../../core/format/format-clock';
import {
  LoggedSet,
  SET_LIMITS,
  SetKind,
  SetNumber,
  WeightUnit,
  validNumber,
} from './logged-exercise';

/** A set as it is typed in. Empty fields stand for values the set doesn't have. */
export interface SetForm {
  kind: SetKind;
  reps: string;
  weight: string;
  unit: WeightUnit;
  /** `m:ss`, or just seconds. */
  seconds: string;
  meters: string;
  calories: string;
  rir: string;
  rpe: string;
  note: string;
  /** How long the set really took, like `seconds`. */
  took: string;
}

const CLOCK_KEYS = ['seconds', 'took'] as const;
export type TypedKey = SetNumber | (typeof CLOCK_KEYS)[number];

export function toSetForm(set: LoggedSet, decimalSign: string): SetForm {
  const text = (value: number | undefined) =>
    value === undefined ? '' : String(value).replace('.', decimalSign);
  const clock = (value: number | undefined) => (value === undefined ? '' : formatClock(value));
  const { from, to } = set;
  return {
    kind: set.kind,
    reps: text(set.reps),
    weight: text(set.weight),
    unit: set.unit ?? 'kg',
    seconds: clock(set.seconds),
    meters: text(set.meters),
    calories: text(set.calories),
    rir: text(set.rir),
    rpe: text(set.rpe),
    note: set.note ?? '',
    took: clock(from !== undefined && to !== undefined ? to - from : undefined),
  };
}

/** The number in a field, `undefined` if it's empty, or `null` if it makes no sense. */
export function readField(key: TypedKey, text: string): number | undefined | null {
  const typed = text.trim();
  if (typed === '') {
    return undefined;
  }
  if (key === 'took') {
    const seconds = readClock(typed);
    return seconds !== undefined && seconds <= SET_LIMITS.seconds.max ? seconds : null;
  }
  const value = key === 'seconds' ? readClock(typed) : readNumber(typed);
  return validNumber(key, value) ?? null;
}

/** The set with the values of the form. Its place in time stays, apart from when it ended. */
export function fromSetForm(form: SetForm, set: LoggedSet): LoggedSet {
  const keys = ['reps', 'weight', 'seconds', 'meters', 'calories', 'rir', 'rpe'] as const;
  const numbers = Object.fromEntries(
    keys.flatMap((key) => {
      const value = readField(key, form[key]);
      return value === undefined || value === null ? [] : [[key, value] as const];
    }),
  );
  const note = form.note.trim();
  const took = readField('took', form.took);
  const to = set.from !== undefined && set.to !== undefined && took ? set.from + took : set.to;
  return {
    kind: form.kind,
    ...numbers,
    ...('weight' in numbers ? { unit: form.unit } : {}),
    ...(note ? { note } : {}),
    ...(set.from === undefined ? {} : { from: set.from }),
    ...(to === undefined ? {} : { to }),
  };
}

function readNumber(text: string): number | undefined {
  return /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : undefined;
}

/** "90", "1:30" or "1:02:03". */
function readClock(text: string): number | undefined {
  return /^\d+(:[0-5]?\d){0,2}$/.test(text)
    ? text.split(':').reduce((total, part) => total * 60 + Number(part), 0)
    : undefined;
}
