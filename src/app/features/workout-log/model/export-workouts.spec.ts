import { de } from '../../../core/i18n/de';
import { en } from '../../../core/i18n/en';
import { LogEntry } from '../../training-log/model/log-entry';
import { toCsv, toText } from './export-workouts';
import { LoggedExercise, sumExercises, timeSets } from './logged-exercise';

const exercises: readonly LoggedExercise[] = [
  {
    name: 'Overhead Press',
    note: '',
    sets: [
      { kind: 'warmup', reps: 10, weight: 45, unit: 'kg', from: 10, to: 40 },
      { kind: 'work', reps: 5, weight: 52.5, unit: 'kg', rir: 2, from: 130, to: 165 },
    ],
  },
  {
    name: 'Plank; lang',
    note: '',
    sets: [{ kind: 'work', seconds: 45, note: '-5 cm "tiefer"', from: 345, to: 395 }],
  },
];

const entry: LogEntry = {
  id: 'a',
  startedAt: new Date(2027, 0, 4, 18, 30).getTime(),
  source: 'listener',
  title: 'Push Day',
  seconds: 420,
  rounds: 0,
  plannedRounds: 0,
  note: '',
  details: [],
  exercises,
};

describe('exported workouts', () => {
  it('have the measured times of sets and pauses', () => {
    const timings = exercises.flatMap(({ sets }) =>
      sets.map((set) => timeSets(exercises).get(set)),
    );
    expect(timings).toEqual([
      { seconds: 30, restSeconds: 90 },
      { seconds: 35, restSeconds: 180 },
      { seconds: 50, restSeconds: undefined },
    ]);
  });

  it('measure pauses in the order of the sets when exercises take turns', () => {
    const superset: LoggedExercise[] = [
      {
        name: 'A',
        note: '',
        sets: [
          { kind: 'work', from: 0, to: 20 },
          { kind: 'work', from: 100, to: 120 },
        ],
      },
      { name: 'B', note: '', sets: [{ kind: 'work', from: 30, to: 50 }, { kind: 'work' }] },
    ];
    const timings = timeSets(superset);
    expect(
      superset.flatMap(({ sets }) => sets.map((set) => timings.get(set)?.restSeconds)),
    ).toEqual([10, undefined, 50, undefined]);
  });

  it('sum up the weight without warm-up sets, also in pounds', () => {
    expect(sumExercises(exercises)).toEqual({
      exercises: 2,
      sets: 3,
      volume: 263,
      unit: 'kg',
      restSeconds: 135,
    });
    const pounds: LoggedExercise = {
      name: 'A',
      note: '',
      sets: [{ kind: 'work', reps: 10, weight: 100, unit: 'lb' }],
    };
    expect(sumExercises([pounds])).toMatchObject({ volume: 1000, unit: 'lb' });
  });

  it('are tables that German and English spreadsheets open right', () => {
    const german = toCsv([entry], { t: de, locale: 'de-DE' }).split('\r\n');
    expect(german[0].startsWith('\ufeffDatum;Beginn;Workout;')).toBe(true);
    expect(german[2]).toBe(
      '2027-01-04;18:30:00;Push Day;420;Overhead Press;2;Satz;5;52,5;kg;;;;2;;18:32:10;35;180;;',
    );
    expect(german[3]).toBe(
      '2027-01-04;18:30:00;Push Day;420;"Plank; lang";1;Satz;;;;45;;;;;18:35:45;50;;"\'-5 cm ""tiefer""";',
    );
    const english = toCsv([entry], { t: en, locale: 'en-US' }).split('\r\n');
    expect(english[2]).toBe(
      '2027-01-04,18:30:00,Push Day,420,Overhead Press,2,Set,5,52.5,kg,,,,2,,18:32:10,35,180,,',
    );
  });

  it('are text that can be read by people', () => {
    expect(toText(entry, { t: de, locale: 'de-DE' }).replaceAll('\u00a0', ' ')).toBe(
      [
        'Push Day – Montag, 4. Januar 2027 um 18:30',
        'Dauer 7:00 · 2 Übungen · 3 Sätze · 263 kg bewegt · Ø Pause 2:15',
        '',
        'Overhead Press',
        'Aufwärmsatz 1: 10 × 45 kg · Dauer 0:30 · Pause 1:30',
        'Satz 1: 5 × 52,5 kg · 2 RIR · Dauer 0:35 · Pause 3:00',
        '',
        'Plank; lang',
        'Satz 1: 0:45 · -5 cm "tiefer" · Dauer 0:50',
      ].join('\n'),
    );
  });
});
