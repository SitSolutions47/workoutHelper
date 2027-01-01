import { DEFAULT_TIMER_SETTINGS } from './timer-settings';
import {
  WORKOUT_LIMITS,
  Workout,
  adjustBreakAnnouncement,
  copyWorkout,
  createBreakStep,
  createTimerStep,
  exampleWorkout,
  moveStep,
  parseWorkout,
  totalDuration,
  totalRounds,
  workoutSoundIds,
  workoutWithoutSound,
} from './workout';

const workout: Workout = {
  id: 'w',
  name: 'Boxen',
  description: 'Mittwoch',
  steps: [
    createTimerStep('Technik', DEFAULT_TIMER_SETTINGS, 'own.a'),
    createBreakStep(180),
    createTimerStep('', { ...DEFAULT_TIMER_SETTINGS, rounds: 2, soundIds: ['own.a'] }),
  ],
};

describe('workout totals', () => {
  it('add up timers and breaks', () => {
    const timer = (rounds: number) => 10 + rounds * 180 + (rounds - 1) * 60;
    expect(totalDuration(workout)).toBe(timer(3) + 180 + timer(2));
    expect(totalRounds(workout)).toBe(5);
  });
});

describe('copyWorkout', () => {
  it('gives the copy and its parts new ids and independent settings', () => {
    const copy = copyWorkout(workout, 'Kopie');

    expect(copy.name).toBe('Kopie');
    expect(copy.id).not.toBe(workout.id);
    expect(copy.steps.map((step) => step.id)).not.toEqual(workout.steps.map((step) => step.id));
    const [first] = copy.steps;
    const [original] = workout.steps;
    expect(first.kind === 'timer' && original.kind === 'timer').toBe(true);
    expect(first).toEqual({ ...original, id: first.id });
  });
});

describe('moveStep', () => {
  const ids = (steps: readonly { id: string }[]) => steps.map((step) => step.id);
  const [a, b, c] = workout.steps;

  it('moves a step up or down', () => {
    expect(ids(moveStep(workout.steps, 0, 1))).toEqual(ids([b, a, c]));
    expect(ids(moveStep(workout.steps, 2, 0))).toEqual(ids([c, a, b]));
  });

  it('ignores moves beyond the ends', () => {
    expect(moveStep(workout.steps, 0, -1)).toBe(workout.steps);
    expect(moveStep(workout.steps, 2, 3)).toBe(workout.steps);
  });
});

describe('break announcements', () => {
  it('follow the length of the break', () => {
    expect(createBreakStep(180).announcement).toBe('breaks.break-180');
    expect(adjustBreakAnnouncement('breaks.break-180', 120)).toBe('breaks.break-120');
    expect(adjustBreakAnnouncement('breaks.break-180', 185)).toBe('breaks.break');
    expect(adjustBreakAnnouncement('breaks.break', 60)).toBe('breaks.break-60');
  });

  it('stay as they are when they do not name a length', () => {
    expect(adjustBreakAnnouncement('breaks.water', 120)).toBe('breaks.water');
    expect(adjustBreakAnnouncement('none', 120)).toBe('none');
  });
});

describe('workoutWithoutSound', () => {
  it('silences a deleted sound everywhere', () => {
    expect(workoutSoundIds(workout)).toContain('own.a');
    expect(workoutSoundIds(workoutWithoutSound(workout, 'own.a'))).not.toContain('own.a');
  });
});

describe('parseWorkout', () => {
  it('reads back what was stored', () => {
    expect(parseWorkout(JSON.parse(JSON.stringify(workout)))).toEqual(workout);
    const example = exampleWorkout({
      name: 'n',
      warmUp: 'w',
      technique: 't',
      heavyBag: 'h',
      coolDown: 'c',
    });
    expect(parseWorkout(JSON.parse(JSON.stringify(example)))).toEqual(example);
  });

  it('leaves out unusable parts and limits the rest', () => {
    const parsed = parseWorkout({
      id: 'x',
      name: 'n'.repeat(100),
      steps: [
        null,
        { id: 'a', kind: 'timer', settings: 'none' },
        { id: 'b', kind: 'break' },
        { id: 'c', kind: 'break', seconds: 99999, announcement: 'breaks.unknown' },
      ],
    });

    expect(parsed?.name).toHaveLength(WORKOUT_LIMITS.name);
    expect(parsed?.steps).toEqual([
      {
        id: 'c',
        kind: 'break',
        title: '',
        note: '',
        announcement: 'none',
        seconds: WORKOUT_LIMITS.breakSeconds.max,
        countdownSeconds: 0,
      },
    ]);
    expect(parseWorkout({ id: 'x' })).toBeUndefined();
    expect(parseWorkout('workout')).toBeUndefined();
  });
});
