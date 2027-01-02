import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { isSameExercise } from './exercise-names';
import {
  LoggedExercise,
  LoggedSet,
  SET_LIMITS,
  SetKind,
  SetValues,
  hasAmount,
  isEmptySet,
  parseLoggedExercise,
} from './logged-exercise';

/** Title length of the training log. */
const MAX_TITLE = 60;
/** Without anything happening for this long, somebody forgot to end the workout. */
const ABANDONED_SECONDS = 2 * 3600;

/** How long a set or pause should take. */
export interface Goal {
  /** In seconds since the workout started. */
  readonly from: number;
  readonly seconds: number;
}

/** A workout that is being logged. All times are seconds since it started. */
export interface ActiveWorkout {
  /** Epoch milliseconds. */
  readonly startedAt: number;
  /** Empty if none was said. */
  readonly title: string;
  readonly exercises: readonly LoggedExercise[];
  /** Index of the exercise the next set belongs to; -1 before the first one. */
  readonly current: number;
  /** When something last happened. */
  readonly changedAt: number;
  readonly goal?: Goal;
  /** Entry in the training log, if the workout was ended before and went on. */
  readonly entryId?: string;
}

export type WorkoutPhase = 'ready' | 'set' | 'rest';

/** A set with its place in the workout. */
export interface PlacedSet {
  readonly exercise: number;
  readonly index: number;
  readonly set: LoggedSet;
}

export function createWorkout(startedAt: number, title = ''): ActiveWorkout {
  const exercises: readonly LoggedExercise[] = [];
  return { startedAt, title: title.slice(0, MAX_TITLE), exercises, current: -1, changedAt: 0 };
}

/** The set that was started last. */
export function lastSet({ exercises }: Pick<ActiveWorkout, 'exercises'>): PlacedSet | undefined {
  let last: PlacedSet | undefined;
  exercises.forEach(({ sets }, exercise) =>
    sets.forEach((set, index) => {
      if (set.from !== undefined && set.from >= (last?.set.from ?? 0)) {
        last = { exercise, index, set };
      }
    }),
  );
  return last;
}

export function phaseOf(workout: ActiveWorkout): WorkoutPhase {
  const last = lastSet(workout);
  return !last ? 'ready' : last.set.to === undefined ? 'set' : 'rest';
}

/** When the set or pause started. */
export function phaseStart(workout: ActiveWorkout): number {
  const set = lastSet(workout)?.set;
  return set?.to ?? set?.from ?? 0;
}

/** Goes on with an exercise, or adds it if it's new. */
export function beginExercise(workout: ActiveWorkout, name: string, now: number): ActiveWorkout {
  const ended = endSet(workout, now);
  const known = name
    ? ended.exercises.findIndex((exercise) => isSameExercise(exercise.name, name))
    : -1;
  const exercise = { name, note: '', sets: [] };
  const current = ended.exercises.at(ended.current);
  const isUnused = ended.current >= 0 && current?.sets.length === 0 && !current.note;
  if (isUnused && known !== ended.current) {
    // Nothing was done yet, so the name was misheard and said again.
    const without = ended.exercises.filter((_, index) => index !== ended.current);
    return known < 0
      ? { ...ended, exercises: [...without, exercise], current: without.length }
      : { ...ended, exercises: without, current: known > ended.current ? known - 1 : known };
  }
  return known >= 0
    ? { ...ended, current: known }
    : { ...ended, exercises: [...ended.exercises, exercise], current: ended.exercises.length };
}

/** Starts a set. One that is going on ends, or gets the values if it has none yet. */
export function beginSet(
  workout: ActiveWorkout,
  { kind, values }: { readonly kind?: SetKind; readonly values: SetValues },
  now: number,
): ActiveWorkout {
  const withExercise = workout.current < 0 ? beginExercise(workout, '', now) : workout;
  const last = lastSet(withExercise);
  const known = withUnit(withExercise, values);
  const goal = values.seconds === undefined ? undefined : { from: now, seconds: values.seconds };
  if (last && last.set.to === undefined && isEmptySet(last.set)) {
    const set = { ...last.set, kind: kind ?? last.set.kind, ...known };
    return { ...replaceSet(withExercise, last, set), changedAt: now, goal };
  }
  const ended = endSet(withExercise, now);
  const set: LoggedSet = { kind: kind ?? 'work', ...known, from: now };
  return {
    ...changeExercise(ended, ended.current, (exercise) => ({
      ...exercise,
      sets: [...exercise.sets, set],
    })),
    changedAt: now,
    goal,
  };
}

/** Ends the set that is going on, if there is one. */
export function endSet(workout: ActiveWorkout, now: number): ActiveWorkout {
  const last = lastSet(workout);
  return last && last.set.to === undefined
    ? { ...replaceSet(workout, last, { ...last.set, to: now }), changedAt: now, goal: undefined }
    : { ...workout, changedAt: now };
}

/** Adds values to the last set, or changes them. */
export function changeLastSet(
  workout: ActiveWorkout,
  values: SetValues,
  now: number,
): ActiveWorkout {
  const last = lastSet(workout);
  return last
    ? {
        ...replaceSet(workout, last, { ...last.set, ...withUnit(workout, values) }),
        changedAt: now,
      }
    : workout;
}

/**
 * Whether values said without "set" start a new one: the last one has all of them already, or a
 * new exercise was named since.
 */
export function startsNewSet(workout: ActiveWorkout, values: SetValues): boolean {
  const last = lastSet(workout);
  if (!hasAmount(values) || (last && last.set.to === undefined)) {
    return false;
  }
  return (
    !last ||
    last.exercise !== workout.current ||
    (values.weight !== undefined && last.set.weight !== undefined && hasAmount(last.set))
  );
}

/** Values of the last set of the current exercise, to do the same again. */
export function previousValues(workout: ActiveWorkout): LoggedSet | undefined {
  return workout.exercises.at(Math.max(0, workout.current))?.sets.at(-1);
}

/** Adds a note to the last set, or to the exercise if it has none yet. */
export function addNote(workout: ActiveWorkout, text: string, now: number): ActiveWorkout {
  const last = lastSet(workout);
  const join = (note = '') => [note, text].filter(Boolean).join(', ').slice(0, SET_LIMITS.note);
  const changed =
    last && last.exercise === workout.current
      ? replaceSet(workout, last, { ...last.set, note: join(last.set.note) })
      : changeExercise(workout, workout.current, (exercise) => ({
          ...exercise,
          note: join(exercise.note),
        }));
  return { ...changed, changedAt: now };
}

export function renameExercise(workout: ActiveWorkout, name: string): ActiveWorkout {
  return changeExercise(workout, workout.current, (exercise) => ({ ...exercise, name }));
}

export function removeLastSet(workout: ActiveWorkout): ActiveWorkout {
  const last = lastSet(workout);
  return last
    ? {
        ...changeExercise(workout, last.exercise, (exercise) => ({
          ...exercise,
          sets: exercise.sets.filter((_, index) => index !== last.index),
        })),
        goal: undefined,
      }
    : workout;
}

/** Takes over changes made by hand. */
export function withExercises(
  workout: ActiveWorkout,
  exercises: readonly LoggedExercise[],
): ActiveWorkout {
  const name = workout.exercises.at(Math.max(0, workout.current))?.name;
  const isSame = exercises.length === workout.exercises.length;
  const index = exercises.findIndex((exercise) => exercise.name === name);
  const current = isSame ? workout.current : index < 0 ? exercises.length - 1 : index;
  const goal = lastSet({ exercises })?.set.from === lastSet(workout)?.set.from;
  return { ...workout, exercises, current, goal: goal ? workout.goal : undefined };
}

/** Whether the workout was probably over long ago. */
export function isAbandoned(workout: ActiveWorkout, now: number): boolean {
  return now - workout.changedAt > ABANDONED_SECONDS;
}

/** What was done, and how long it took. */
export function finishWorkout(
  workout: ActiveWorkout,
  now: number,
): { readonly exercises: readonly LoggedExercise[]; readonly seconds: number } {
  const end = isAbandoned(workout, now) ? workout.changedAt : now;
  const exercises = endSet(workout, end).exercises.filter(
    ({ sets, note }) => sets.length > 0 || note !== '',
  );
  return { exercises, seconds: end };
}

export function parseActiveWorkout(value: unknown): ActiveWorkout | undefined {
  const record = asRecord(value);
  const startedAt = asNumber(record?.['startedAt'], 0, 8.64e15);
  if (!record || startedAt === undefined) {
    return undefined;
  }
  const exercises = parseList(record['exercises'], parseLoggedExercise);
  const goal = asRecord(record['goal']);
  const from = asNumber(goal?.['from'], 0, Number.MAX_SAFE_INTEGER);
  const seconds = asNumber(goal?.['seconds'], 1, SET_LIMITS.seconds.max);
  const entryId = record['entryId'];
  return {
    startedAt,
    title: asText(record['title'], MAX_TITLE),
    exercises,
    current: asNumber(record['current'], -1, exercises.length - 1) ?? exercises.length - 1,
    changedAt: asNumber(record['changedAt'], 0, Number.MAX_SAFE_INTEGER) ?? 0,
    ...(from !== undefined && seconds !== undefined ? { goal: { from, seconds } } : {}),
    ...(typeof entryId === 'string' ? { entryId } : {}),
  };
}

/** With the unit that was used last, if a weight came without one. */
function withUnit(workout: ActiveWorkout, values: SetValues): SetValues {
  if (values.weight === undefined || values.unit) {
    return values;
  }
  const unit = workout.exercises
    .flatMap(({ sets }) => sets)
    .filter((set) => set.unit)
    .at(-1)?.unit;
  return { ...values, unit: unit ?? 'kg' };
}

function replaceSet(
  workout: ActiveWorkout,
  { exercise, index }: PlacedSet,
  set: LoggedSet,
): ActiveWorkout {
  return changeExercise(workout, exercise, (changed) => ({
    ...changed,
    sets: changed.sets.map((other, position) => (position === index ? set : other)),
  }));
}

function changeExercise(
  workout: ActiveWorkout,
  position: number,
  change: (exercise: LoggedExercise) => LoggedExercise,
): ActiveWorkout {
  return {
    ...workout,
    exercises: workout.exercises.map((exercise, index) =>
      index === position ? change(exercise) : exercise,
    ),
  };
}
