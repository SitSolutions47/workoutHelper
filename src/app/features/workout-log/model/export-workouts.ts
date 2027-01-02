import { Translations } from '../../../core/i18n/de';
import { formatClock } from '../../../core/format/format-clock';
import { LogEntry } from '../../training-log/model/log-entry';
import { describeTotals, describeValues, exerciseLabel, setLabel } from './describe-set';
import { timeSets } from './logged-exercise';

/** How spreadsheets in the user's language expect tables and numbers. */
export interface ExportFormat {
  readonly t: Translations;
  /** BCP 47 language tag. */
  readonly locale: string;
}

type Cell = string | number | undefined;

/** Makes Excel read the file as UTF-8. */
const BYTE_ORDER_MARK = '\ufeff';
/** Spreadsheets would take text that starts like this for a formula. */
const FORMULA_START = /^[=+\-@]/;

/** A table with a row for every set, oldest first. */
export function toCsv(entries: readonly LogEntry[], { t, locale }: ExportFormat): string {
  // Where numbers have a decimal comma, spreadsheets expect columns to be split by semicolons.
  const decimalSign = (1.5).toLocaleString(locale).charAt(1);
  const separator = decimalSign === ',' ? ';' : ',';
  const write = (cell: Cell): string => {
    if (typeof cell === 'number') {
      return String(cell).replace('.', decimalSign);
    }
    const text = (cell ?? '').replace(FORMULA_START, "'$&");
    return /["\n\r;,]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const rows: Cell[][] = [Object.values(t.workoutLog.export.columns)];
  for (const entry of [...entries].sort((a, b) => a.startedAt - b.startedAt)) {
    rows.push(...toRows(entry, t));
  }
  return BYTE_ORDER_MARK + rows.map((row) => row.map(write).join(separator) + '\r\n').join('');
}

function toRows(entry: LogEntry, t: Translations): Cell[][] {
  const exercises = entry.exercises ?? [];
  const timings = timeSets(exercises);
  return exercises.flatMap((exercise, position) =>
    exercise.sets.map((set, index): Cell[] => [
      toDate(entry.startedAt),
      toTime(entry.startedAt),
      entry.title,
      entry.seconds,
      exerciseLabel(exercise, position, t),
      index + 1,
      t.workoutLog.setKinds[set.kind],
      set.reps,
      set.weight,
      set.unit,
      set.seconds,
      set.meters,
      set.calories,
      set.rir,
      set.rpe,
      set.from === undefined ? undefined : toTime(entry.startedAt + set.from * 1000),
      timings.get(set)?.seconds,
      timings.get(set)?.restSeconds,
      set.note,
      exercise.note,
    ]),
  );
}

/** Readable text, e.g. for a coach or a note. */
export function toText(entry: LogEntry, { t, locale }: ExportFormat): string {
  const exercises = entry.exercises ?? [];
  const timings = timeSets(exercises);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short' });
  return [
    `${entry.title} – ${when.format(entry.startedAt)}`,
    `${t.workoutLog.export.duration} ${formatClock(entry.seconds)} · ${describeTotals(exercises, t)}`,
    ...(entry.note ? [entry.note] : []),
    ...exercises.flatMap((exercise, position) => [
      '',
      exerciseLabel(exercise, position, t) + (exercise.note ? ` (${exercise.note})` : ''),
      ...exercise.sets.map((set, index) => {
        const { seconds, restSeconds } = timings.get(set) ?? {};
        const facts = [
          describeValues(set, t),
          set.note ?? '',
          seconds ? t.workoutLog.took(formatClock(seconds)) : '',
          restSeconds ? t.workoutLog.restAfter(formatClock(restSeconds)) : '',
        ];
        return `${setLabel(exercise.sets, index, t)}: ${facts.filter(Boolean).join(' · ')}`;
      }),
    ]),
  ]
    .join('\n')
    .replaceAll('\u00a0', ' ');
}

/** `yyyy-mm-dd` in local time, which every spreadsheet reads as a date. */
export function toDate(time: number): string {
  const date = new Date(time);
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function toTime(time: number): string {
  const date = new Date(time);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
