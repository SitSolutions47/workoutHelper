import { LogCommand, readLogCommands } from './log-command';

describe('readLogCommands', () => {
  const read = (...transcripts: string[]) =>
    readLogCommands(transcripts, { exercises: ['Klimmzüge eng'], nextSet: 3 })?.commands;
  /** One line per command, so that the tests read like a list of what was said. */
  const short = (...transcripts: string[]) =>
    read(...transcripts)
      ?.map(describeCommand)
      .join(' | ');

  it('understands the whole workout from start to end', () => {
    expect(short('start workout')).toBe('start');
    expect(short('neue Übung "Overhead press"')).toBe('exercise Overhead Press');
    expect(short('warm-up set "10x45kg"')).toBe('set warmup reps=10 weight=45 unit=kg');
    expect(short('pause')).toBe('rest');
    expect(short('warm-up set "3x 50kg"')).toBe('set warmup reps=3 weight=50 unit=kg');
    expect(short('set "5x 55kg (2 rir/ reps in reserve)')).toBe(
      'set work rir=2 reps=5 weight=55 unit=kg',
    );
    expect(short('end')).toBe('end');
  });

  it.each([
    ['Workout starten', 'start'],
    ['Starte das Training', 'start'],
    ['neues Workout', 'start'],
    ['Starte Workout Push Day', 'start Push Day'],
    ['Oberkörper Training starten', 'start Oberkörper'],
    ['Ende', 'end'],
    ['Workout beenden', 'end'],
    ['beende das Training', 'end'],
    ['finish workout', 'end'],
    ['stop workout', 'end'],
    ['Workout fortsetzen', 'reopen'],
    ['continue workout', 'reopen'],
  ])('starts and ends with "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    ['nächste Übung Bankdrücken', 'exercise Bankdrücken'],
    ['next exercise bench press', 'exercise Bench Press'],
    ['Übung ist Kniebeugen', 'exercise Kniebeugen'],
    ['new exercise Bank drücken', 'exercise Bankdrücken'],
    ['neue Übung Over head Press', 'exercise Overhead Press'],
    ['neue Übung klimmzüge eng', 'exercise Klimmzüge eng'],
    ['neue Übung sandsack tragen', 'exercise Sandsack tragen'],
    ['neue Übung 45 Grad Beinpresse', 'exercise 45 Grad Beinpresse'],
    ['neue Übung Pause Squat', 'exercise Pause Squat'],
    ['neue Übung', 'exercise '],
    ['Übung umbenennen in Dips', 'rename-exercise Dips'],
    ['Übung löschen', 'delete-exercise'],
  ])('reads the exercise in "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    ['Satz 10 mal 45 Kilo', 'set work reps=10 weight=45 unit=kg'],
    ['Satz fünf mal fünfundfünfzig Kilo', 'set work reps=5 weight=55 unit=kg'],
    ['set ten reps at one hundred twenty pounds', 'set work reps=10 weight=120 unit=lb'],
    ['Satz 8 Wiederholungen mit hundertzwanzig Kilo', 'set work reps=8 weight=120 unit=kg'],
    ['Satz 52,5 Kilo mal 6', 'set work weight=52.5 unit=kg reps=6'],
    ['set 5 x 55', 'set work reps=5 weight=55'],
    ['Satz 5 mit 55 Kilo', 'set work weight=55 unit=kg reps=5'],
    ['Satz 3 10 mal 60 Kilo', 'set work reps=10 weight=60 unit=kg'],
    ['Satz 3', 'set work'],
    ['Satz 12', 'set work reps=12'],
    ['Satz starten', 'set work'],
    ['5er Satz mit 80 Kilo', 'set work reps=5 weight=80 unit=kg'],
    ['Aufwärmsatz 12 Wiederholungen', 'set warmup reps=12'],
    ['Aufwärm-Satz 12 x 20 kg', 'set warmup reps=12 weight=20 unit=kg'],
    ['Dropsatz 8 mal 40 Kilo', 'set drop reps=8 weight=40 unit=kg'],
    ['working set 5 times 100 kilos RPE 8', 'set work rpe=8 reps=5 weight=100 unit=kg'],
    ['Satz 5 mal 55 Kilo RIR 2', 'set work rir=2 reps=5 weight=55 unit=kg'],
    ['Satz 2 RIR 5 mal 55 Kilo', 'set work rir=2 reps=5 weight=55 unit=kg'],
    [
      'Satz 5 mal 55 Kilo zwei Wiederholungen in Reserve',
      'set work rir=2 reps=5 weight=55 unit=kg',
    ],
    ['Satz 8 mal 60 Kilo bis zum Versagen', 'set work rir=0 reps=8 weight=60 unit=kg'],
    ['Satz 12 mal 20 Kilo pro Seite', 'set work reps=12 weight=20 unit=kg note=pro Seite'],
    ['10 x 45 kg Warm-up Set', 'set warmup reps=10 weight=45 unit=kg'],
    ['noch ein Satz', 'set repeated'],
    ['noch ein Satz mit 60 Kilo', 'set repeated weight=60 unit=kg'],
    ['Satz 6 Wiederholungen gleiches Gewicht', 'set work reps=6 same-weight'],
  ])('reads the set in "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    ['Satz 45 Sekunden', 'set work seconds=45'],
    ['set one minute 30', 'set work seconds=90'],
    ['Satz 400 m', 'set work meters=400'],
    ['Satz 400 Meter in 1:30', 'set work meters=400 seconds=90'],
    ['Satz 5 km in 25 Minuten', 'set work meters=5000 seconds=1500'],
    ['set 40 meters with 32 kilos', 'set work meters=40 weight=32 unit=kg'],
    ['Satz 20 Kalorien', 'set work calories=20'],
    ['Satz 2 45 Sekunden', 'set work seconds=45'],
    ['Satz 10 mal 30 Sekunden', 'set work reps=10 seconds=30'],
  ])('reads time, distance and calories in "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    ['rest', 'rest'],
    ['Satz fertig', 'rest'],
    ['set done', 'rest'],
    ['ich mach eine Pause', 'rest'],
    ['Pause 2 Minuten', 'rest 120'],
    ['2 Minuten Pause', 'rest 120'],
    ['rest for 90 seconds', 'rest 90'],
    ['Pause 90', 'rest 90'],
    ['Pause 3', 'rest 180'],
    ['Pause beenden', 'next'],
    ['weiter', 'next'],
    ['los geht’s', 'next'],
  ])('reads the pause in "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    ['2 RIR', 'values rir=2'],
    ['5 mal 55 Kilo', 'values reps=5 weight=55 unit=kg'],
    ['nur 4 Wiederholungen', 'values reps=4'],
    ['Korrektur 6 mal 50', 'values! reps=6 weight=50'],
    ['correction 6 reps', 'values! reps=6'],
    ['Satz löschen', 'delete-set'],
    ['delete last set', 'delete-set'],
    ['rückgängig', 'undo'],
    [
      'Notiz Griff war zu eng, nächstes Mal 2 cm weiter',
      'note Griff war zu eng, nächstes Mal 2 cm weiter',
    ],
    ['note', 'note '],
    ['Gesamtzeit', 'total'],
    ['how long', 'time'],
    ['Timer-Modus', 'clock'],
  ])('completes and corrects with "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    [
      'Neue Übung Kniebeugen Satz 10 mal 60 Kilo',
      'exercise Kniebeugen | set work reps=10 weight=60 unit=kg',
    ],
    ['neue Übung Dips 12 Wiederholungen', 'exercise Dips | set work reps=12'],
    ['Farmers Walk neue Übung', 'exercise Farmers Walk'],
    ['5 mal 55 Kilo 2 RIR Pause', 'values rir=2 reps=5 weight=55 unit=kg | rest'],
    ['nur 4 geschafft', 'values! reps=4 | rest'],
    ['Pause neue Übung Plank', 'rest | exercise Plank'],
    [
      'Satz 5 mal 55 Kilo Notiz enger Griff',
      'set work reps=5 weight=55 unit=kg | note enger Griff',
    ],
  ])('takes several commands out of "%s"', (said, expected) => {
    expect(short(said)).toBe(expected);
  });

  it.each([
    'Hast du morgen Zeit',
    'Ich mach gleich Pause mit Peter',
    'the set looks nice',
    'das war ein guter Satz',
    'fünf',
    'wie geht es dir',
    'zuhören beenden',
    'stop listening',
    'lauter',
    'Kannst du das Training beenden helfen',
  ])('ignores "%s"', (said) => {
    expect(read(said)).toBeUndefined();
  });

  it('prefers what makes the most sense', () => {
    expect(short('neue Übung Oberhaupt Presse', 'neue Übung Overhead Press')).toBe(
      'exercise Overhead Press',
    );
    expect(short('Satz 5 mal 55 Karo', 'Satz 5 mal 55 Kilo')).toBe(
      'set work reps=5 weight=55 unit=kg',
    );
  });
});

function describeCommand(command: LogCommand): string {
  const valuesOf = (values: object) =>
    Object.entries(values).map(([key, value]) => `${key}=${value}`);
  switch (command.kind) {
    case 'start':
      return command.title ? `start ${command.title}` : 'start';
    case 'exercise':
    case 'rename-exercise':
      return `${command.kind} ${command.name}`;
    case 'set':
      return [
        'set',
        command.setKind,
        command.isRepeated ? 'repeated' : '',
        ...valuesOf(command.values),
        command.hasSameWeight ? 'same-weight' : '',
      ]
        .filter(Boolean)
        .join(' ');
    case 'values':
      return [command.isCorrection ? 'values!' : 'values', ...valuesOf(command.values)].join(' ');
    case 'rest':
      return command.seconds === undefined ? 'rest' : `rest ${command.seconds}`;
    case 'note':
      return `note ${command.text}`;
    default:
      return command.kind;
  }
}
