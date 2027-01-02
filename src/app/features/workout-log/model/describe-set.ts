import { formatClock } from '../../../core/format/format-clock';
import { Translations } from '../../../core/i18n/de';
import {
  LoggedExercise,
  LoggedSet,
  SetKind,
  SetValues,
  setNumber,
  sumExercises,
} from './logged-exercise';

/** E.g. "5 × 55 kg · 2 RIR", "0:45", "400 m · 1:30"; empty without values. */
export function describeValues(values: SetValues, t: Translations): string {
  const { number, reps: formatReps, rir } = t.workoutLog;
  const { reps, weight, unit = 'kg', seconds, meters, calories, rpe } = values;
  const load = weight === undefined ? undefined : `${number(weight)}\u00a0${unit}`;
  const [amount, ...others] = [
    meters === undefined ? undefined : formatDistance(meters, number),
    calories === undefined ? undefined : `${number(calories)}\u00a0kcal`,
    seconds === undefined ? undefined : formatClock(seconds),
    load,
  ].filter((part) => part !== undefined);
  const main = reps === undefined ? amount : amount ? `${reps} × ${amount}` : formatReps(reps);
  return [
    main,
    ...others,
    values.rir === undefined ? undefined : rir(number(values.rir)),
    rpe === undefined ? undefined : `RPE ${number(rpe)}`,
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

/** E.g. "Satz 2" or "Aufwärmsatz 1". */
export function setLabel(sets: readonly LoggedSet[], index: number, t: Translations): string {
  return `${t.workoutLog.setKinds[sets[index].kind]} ${setNumber(sets, index)}`;
}

/** Label a set would have if it was added now. */
export function nextSetLabel(sets: readonly LoggedSet[], kind: SetKind, t: Translations): string {
  return setLabel([...sets, { kind }], sets.length, t);
}

export function exerciseLabel({ name }: LoggedExercise, index: number, t: Translations): string {
  return name || t.workoutLog.unnamed(index + 1);
}

/** E.g. "3 Übungen · 12 Sätze · 4.350 kg bewegt · Ø Pause 2:05". */
export function describeTotals(
  exercises: readonly LoggedExercise[],
  t: Translations,
  { isShort = false } = {},
): string {
  const totals = sumExercises(exercises);
  const { volume, unit, restSeconds } = totals;
  return [
    t.workoutLog.exercises(totals.exercises),
    t.workoutLog.sets(totals.sets),
    volume > 0 && !isShort
      ? t.workoutLog.volume(`${t.workoutLog.number(volume)}\u00a0${unit}`)
      : '',
    restSeconds && !isShort ? t.workoutLog.averageRest(formatClock(restSeconds)) : '',
  ]
    .filter((part) => part !== '')
    .map((part) => part.replaceAll(' ', '\u00a0'))
    .join(' · ');
}

function formatDistance(meters: number, number: (value: number) => string): string {
  return meters >= 1000 ? `${number(meters / 1000)}\u00a0km` : `${number(meters)}\u00a0m`;
}
