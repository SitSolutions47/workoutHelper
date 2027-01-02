import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';

export const SET_KINDS = ['warmup', 'work', 'drop'] as const;
export type SetKind = (typeof SET_KINDS)[number];

export const WEIGHT_UNITS = ['kg', 'lb'] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

const KG_PER_LB = 0.45359237;

export const SET_LIMITS = {
  reps: { min: 1, max: 999 },
  weight: { min: 0, max: 999 },
  seconds: { min: 1, max: 86_400 },
  meters: { min: 1, max: 1_000_000 },
  calories: { min: 1, max: 9999 },
  rir: { min: 0, max: 20 },
  rpe: { min: 1, max: 10 },
  note: 200,
  exerciseName: 60,
} as const;

/** The numbers of a set that have limits. */
export type SetNumber = Exclude<keyof typeof SET_LIMITS, 'note' | 'exerciseName'>;
const SET_NUMBERS = ['reps', 'weight', 'seconds', 'meters', 'calories', 'rir', 'rpe'] as const;

/** What was done in a set. Exercises are counted in different ways, so everything is optional. */
export interface SetValues {
  readonly reps?: number;
  readonly weight?: number;
  readonly unit?: WeightUnit;
  /** For exercises that are done for a time. How long the set took is measured apart from it. */
  readonly seconds?: number;
  readonly meters?: number;
  readonly calories?: number;
  /** Repetitions in reserve. */
  readonly rir?: number;
  /** Rate of perceived exertion. */
  readonly rpe?: number;
  readonly note?: string;
}

export interface LoggedSet extends SetValues {
  readonly kind: SetKind;
  /** When it started and ended, in seconds since the workout started. Unknown if added by hand. */
  readonly from?: number;
  /** Missing while the set is going on. */
  readonly to?: number;
}

export interface LoggedExercise {
  /** Empty if none was said. */
  readonly name: string;
  readonly note: string;
  readonly sets: readonly LoggedSet[];
}

/** Measured times of a set. */
export interface SetTiming {
  readonly seconds?: number;
  /** Pause until the next set, which may belong to another exercise. */
  readonly restSeconds?: number;
}

export interface ExerciseTotals {
  readonly exercises: number;
  readonly sets: number;
  /** Repetitions times weight, without warm-up sets; in the unit that was used the most. */
  readonly volume: number;
  readonly unit: WeightUnit;
  /** Average pause; undefined if there was none. */
  readonly restSeconds?: number;
}

/** Whether the set says how much was done. */
export function hasAmount({ reps, seconds, meters, calories }: SetValues): boolean {
  return [reps, seconds, meters, calories].some((value) => value !== undefined);
}

export function isEmptySet(set: SetValues): boolean {
  return SET_NUMBERS.every((key) => set[key] === undefined) && !set.note;
}

/** The measured times of every set. Pauses follow from the order in which the sets were done. */
export function timeSets(exercises: readonly LoggedExercise[]): ReadonlyMap<LoggedSet, SetTiming> {
  const timed = exercises
    .flatMap(({ sets }) => sets)
    .filter((set) => set.from !== undefined)
    .sort((a, b) => a.from! - b.from!);
  return new Map(
    timed.map((set, index) => {
      const next = timed.at(index + 1);
      const between = (start?: number, end?: number) =>
        start !== undefined && end !== undefined && end > start ? end - start : undefined;
      return [
        set,
        { seconds: between(set.from, set.to), restSeconds: between(set.to, next?.from) },
      ];
    }),
  );
}

export function sumExercises(exercises: readonly LoggedExercise[]): ExerciseTotals {
  const sets = exercises.flatMap((exercise) => exercise.sets);
  const pounds = sets.filter(({ unit }) => unit === 'lb').length;
  const unit = pounds > sets.filter((set) => set.unit === 'kg').length ? 'lb' : 'kg';
  const volume = sets
    .filter(({ kind }) => kind !== 'warmup')
    .reduce((sum, set) => sum + (set.reps ?? 0) * toKilograms(set), 0);
  const rests = [...timeSets(exercises).values()].flatMap(({ restSeconds }) => restSeconds ?? []);
  return {
    exercises: exercises.length,
    sets: sets.length,
    volume: Math.round(unit === 'lb' ? volume / KG_PER_LB : volume),
    unit,
    ...(rests.length > 0
      ? { restSeconds: Math.round(rests.reduce((sum, rest) => sum + rest, 0) / rests.length) }
      : {}),
  };
}

/** Number of a set among the ones of its kind, starting at 1. */
export function setNumber(sets: readonly LoggedSet[], index: number): number {
  return sets.slice(0, index + 1).filter(({ kind }) => kind === sets[index].kind).length;
}

function toKilograms({ weight = 0, unit }: SetValues): number {
  return unit === 'lb' ? weight * KG_PER_LB : weight;
}

/** The value if it's possible, or undefined. */
export function validNumber(key: SetNumber, value: number | undefined): number | undefined {
  const { min, max } = SET_LIMITS[key];
  const isValid =
    value !== undefined && value >= min && value <= max && (key !== 'reps' || value % 1 === 0);
  return isValid ? value : undefined;
}

export function parseLoggedExercise(value: unknown): LoggedExercise | undefined {
  const record = asRecord(value);
  return (
    record && {
      name: asText(record['name'], SET_LIMITS.exerciseName),
      note: asText(record['note'], SET_LIMITS.note),
      sets: parseList(record['sets'], parseLoggedSet),
    }
  );
}

function parseLoggedSet(value: unknown): LoggedSet | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const numbers = Object.fromEntries(
    SET_NUMBERS.flatMap((key) => {
      const { min, max } = SET_LIMITS[key];
      const number = asNumber(record[key], min, max);
      return number === undefined ? [] : [[key, number] as const];
    }),
  );
  const note = asText(record['note'], SET_LIMITS.note);
  const from = asNumber(record['from'], 0, Number.MAX_SAFE_INTEGER);
  const to = asNumber(record['to'], from ?? 0, Number.MAX_SAFE_INTEGER);
  const unit = WEIGHT_UNITS.find((known) => known === record['unit']);
  return {
    kind: SET_KINDS.find((known) => known === record['kind']) ?? 'work',
    ...numbers,
    ...('weight' in numbers ? { unit: unit ?? 'kg' } : {}),
    ...(note ? { note } : {}),
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
  };
}
