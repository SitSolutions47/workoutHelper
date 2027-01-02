import { TestBed } from '@angular/core/testing';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { timeSets } from '../model/logged-exercise';
import { TrainingLog } from '../../training-log/services/training-log';
import { LogCommands } from './log-commands';
import { WorkoutRecorder } from './workout-recorder';

const START = new Date(2027, 0, 4, 18, 30).getTime();

describe('LogCommands', () => {
  let commands: LogCommands;
  let recorder: WorkoutRecorder;
  let play: ReturnType<typeof vi.fn>;

  function open(): void {
    play = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SoundPlayer,
          useValue: { play, unlock: vi.fn(), preload: async () => undefined, speak: vi.fn() },
        },
      ],
    });
    commands = TestBed.inject(LogCommands);
    recorder = TestBed.inject(WorkoutRecorder);
  }

  /** What the app answers when this is said, some seconds after the last time. */
  const say = (after: number, ...transcripts: string[]) => {
    vi.advanceTimersByTime(after * 1000);
    const message = commands.interpret(transcripts)?.message.replaceAll('\u00a0', ' ');
    TestBed.tick();
    return message;
  };
  const overview = () =>
    recorder.active()?.exercises.map(({ name, sets }) => `${name}: ${sets.length}`);
  const entry = () => TestBed.inject(TrainingLog).entries()[0];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    localStorage.clear();
    open();
  });
  afterEach(() => vi.useRealTimers());

  it('logs a workout from start to end', () => {
    expect(say(0, 'start workout')).toBe('Workout gestartet');
    expect(say(5, 'neue Übung Overhead press')).toBe('Übung: Overhead Press');
    expect(say(5, 'warm-up set 10x45kg')).toBe('Aufwärmsatz 1: 10 × 45 kg');
    expect(say(30, 'pause')).toBe('Pause');
    expect(say(90, 'warm-up set 3x 50kg')).toBe('Aufwärmsatz 2: 3 × 50 kg');
    expect(say(15, 'pause')).toBe('Pause');
    expect(say(120, 'set 5x 55kg (2 rir/ reps in reserve)')).toBe('Satz 1: 5 × 55 kg · 2 RIR');
    expect(say(35, 'Pause')).toBe('Pause');
    expect(say(10, 'neue Übung Plank')).toBe('Übung: Plank');
    expect(say(140, 'Satz 45 Sekunden')).toBe('Satz 1: 0:45');
    expect(say(50, 'end')).toBe('Workout gespeichert');

    expect(recorder.active()).toBeUndefined();
    expect(entry()).toMatchObject({ startedAt: START, title: 'Workout', seconds: 500 });
    const exercises = entry().exercises!;
    const timings = timeSets(exercises);
    expect(
      exercises.map(({ name, sets }) => [
        name,
        sets.map((set) => [timings.get(set)?.seconds, timings.get(set)?.restSeconds]),
      ]),
    ).toEqual([
      [
        'Overhead Press',
        [
          [30, 90],
          [15, 120],
          [35, 150],
        ],
      ],
      ['Plank', [[50, undefined]]],
    ]);
  });

  it('goes on after the app was closed', () => {
    say(0, 'Workout starten');
    say(5, 'neue Übung Dips');
    say(5, 'Satz 12 Wiederholungen');
    open();
    say(40, 'Pause');
    expect(overview()).toEqual(['Dips: 1']);
    expect(recorder.lastSet()?.set).toMatchObject({ reps: 12, from: 10, to: 50 });
  });

  it('saves every step right away, and the finished workout before the recording goes', () => {
    const stored = (key: string) => JSON.parse(localStorage.getItem(`workout-helper.${key}`)!);
    commands.interpret(['Übung Dips']);
    commands.interpret(['Satz 12 Wiederholungen']);
    expect(stored('active-workout.v1').exercises[0].sets).toHaveLength(1);
    vi.advanceTimersByTime(20_000);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    commands.interpret(['Ende']);
    expect(write.mock.calls.map(([key]) => key)).toEqual([
      expect.stringContaining('log'),
      'workout-helper.active-workout.v1',
    ]);
    write.mockRestore();
    expect(stored('active-workout.v1')).toBeNull();
  });

  it('completes, corrects and repeats sets', () => {
    say(0, 'Übung Bankdrücken');
    say(1, 'Satz');
    expect(say(30, 'Pause')).toBe('Pause');
    expect(say(5, '5 mal 80 Kilo')).toBe('Satz 1: 5 × 80 kg');
    expect(say(5, '2 RIR')).toBe('Satz 1: 5 × 80 kg · 2 RIR');
    expect(say(5, 'nur 4 Wiederholungen')).toBe('Satz 1: 4 × 80 kg · 2 RIR');
    expect(say(60, 'noch ein Satz')).toBe('Satz 2: 4 × 80 kg');
    say(30, 'Pause');
    expect(say(60, 'Satz 6 gleiches Gewicht')).toBe('Satz 3: 6 × 80 kg');
    say(30, 'Pause');
    // With everything a set needs, it's the next one, even without saying "Satz".
    expect(say(60, '6 mal 75 Kilo')).toBe('Satz 4: 6 × 75 kg');
    expect(say(1, 'Korrektur 6 mal 70')).toBe('Satz 4: 6 × 70 kg');
    expect(say(1, 'los')).toBe('Satz 4: 6 × 70 kg');
    expect(say(1, 'Satz löschen')).toBe('Satz gelöscht');
    expect(say(1, 'rückgängig')).toBe('Rückgängig gemacht');
    expect(overview()).toEqual(['Bankdrücken: 4']);
  });

  it('measures a set from "weiter", and takes its values later', () => {
    say(0, 'Übung Kniebeugen');
    say(10, 'weiter');
    say(20, 'Satz 5 mal 100 Kilo');
    say(20, 'Satz fertig');
    expect(recorder.active()?.exercises[0].sets).toEqual([
      { kind: 'work', reps: 5, weight: 100, unit: 'kg', from: 10, to: 50 },
    ]);
  });

  it('takes the next words as the name or note if there was a pause', () => {
    say(0, 'Workout starten');
    expect(say(1, 'neue Übung')).toBe('Wie heißt die Übung?');
    expect(say(2, 'over hat Press', 'over head press')).toBe('Übung: Overhead Press');
    say(5, 'Satz 5 mal 40 Kilo');
    expect(say(5, 'Notiz')).toBe('Sag jetzt die Notiz.');
    expect(say(2, 'Ellbogen vorn')).toBe('Notiz: Ellbogen vorn');
    expect(recorder.lastSet()?.set.note).toBe('Ellbogen vorn');

    say(1, 'neue Übung');
    expect(say(60, 'hallo zusammen')).toBeUndefined();
  });

  it('replaces a misheard exercise, and goes back to an earlier one', () => {
    say(0, 'neue Übung Obacht Presse');
    say(5, 'neue Übung Overhead Press');
    expect(overview()).toEqual(['Overhead Press: 0']);
    say(5, 'Satz 5 mal 40 Kilo');
    say(20, 'neue Übung Klimmzüge');
    say(5, 'Satz 8 Wiederholungen');
    say(20, 'Übung Overhead Press');
    say(5, 'Satz 5 mal 40 Kilo');
    expect(overview()).toEqual(['Overhead Press: 2', 'Klimmzüge: 1']);
  });

  it('signals the end of a planned pause and of a set by time', () => {
    say(0, 'Übung Plank');
    say(1, 'Satz 45 Sekunden');
    play.mockClear();
    vi.advanceTimersByTime(44_000);
    expect(play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(play).toHaveBeenCalledTimes(1);

    expect(say(1, 'Pause 2 Minuten')).toBe('Pause: 2 Minuten');
    play.mockClear();
    vi.advanceTimersByTime(119_000);
    // The next set begins earlier, so there's nothing left to signal.
    say(0, 'Satz');
    play.mockClear();
    vi.advanceTimersByTime(10_000);
    expect(play).not.toHaveBeenCalled();
  });

  it('goes on if the workout was ended by mistake', () => {
    say(0, 'Übung Dips');
    say(1, 'Satz 10 Wiederholungen');
    say(20, 'Ende');
    expect(TestBed.inject(TrainingLog).entries()).toHaveLength(1);
    TestBed.inject(TrainingLog).update(entry().id, { note: 'Gut' });
    say(60, 'Satz 8 Wiederholungen');
    say(20, 'Ende');
    expect(TestBed.inject(TrainingLog).entries()).toHaveLength(1);
    expect(entry()).toMatchObject({ note: 'Gut', seconds: 101 });
    expect(entry().exercises![0].sets).toHaveLength(2);

    expect(say(3600, 'Workout fortsetzen')).toBe('Weiter geht’s');
  });

  it('saves nothing without a set, and ends forgotten workouts when they were over', () => {
    say(0, 'Workout starten');
    expect(say(60, 'Ende')).toBe('Ohne Satz wird nichts gespeichert.');
    expect(TestBed.inject(TrainingLog).entries()).toHaveLength(0);

    say(0, 'Starte Workout Push Day');
    say(10, 'Satz 10 mal 40 Kilo');
    say(30, 'Pause');
    expect(say(86_400, 'Workout starten')).toBe('Workout gestartet');
    expect(entry()).toMatchObject({ title: 'Push Day', seconds: 40 });
    expect(recorder.active()?.exercises).toEqual([]);
  });

  it('asks for what is missing', () => {
    expect(say(0, 'Pause')).toBe('Sag zuerst „Workout starten“.');
    expect(say(0, '5 mal 55 Kilo')).toBeUndefined();
    say(0, 'Workout starten');
    expect(say(0, 'Pause')).toBe('Noch kein Satz.');
    expect(say(0, 'Notiz müde')).toBe('Noch keine Übung.');
    expect(say(0, 'Workout starten')).toBe('Das Workout läuft bereits.');
  });
});
