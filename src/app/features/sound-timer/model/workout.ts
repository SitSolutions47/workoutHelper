import { max, maxLength, min, schema } from '@angular/forms/signals';
import { createId } from '../../../core/id/create-id';
import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { NO_SOUND, isAnnouncementId } from '../sounds/sound-catalog';
import {
  DEFAULT_TIMER_SETTINGS,
  TimerSettings,
  copyTimerSettings,
  parseTimerSettings,
  usedSoundIds,
  withoutSound,
  workoutDuration,
} from './timer-settings';

export const WORKOUT_LIMITS = {
  name: 40,
  description: 200,
  stepTitle: 40,
  stepNote: 200,
  steps: 40,
  breakSeconds: { min: 5, max: 3600, step: 5 },
  countdownSeconds: { min: 0, max: 10, step: 1 },
} as const;

interface StepBase {
  readonly id: string;
  title: string;
  /** Shown while the step runs. */
  note: string;
  /** Sound that plays when the step begins, or `NO_SOUND`, or `SPOKEN_TITLE`. */
  announcement: string;
}

export interface TimerStep extends StepBase {
  readonly kind: 'timer';
  settings: TimerSettings;
}

export interface BreakStep extends StepBase {
  readonly kind: 'break';
  seconds: number;
  countdownSeconds: number;
}

export type WorkoutStep = TimerStep | BreakStep;

/** A whole training: timers and breaks that run one after another. */
export interface Workout {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly steps: readonly WorkoutStep[];
}

/** Title, note and announcement are edited the same way for both kinds of steps. */
export const stepTextSchema = schema<Pick<StepBase, 'title' | 'note'>>((path) => {
  maxLength(path.title, WORKOUT_LIMITS.stepTitle);
  maxLength(path.note, WORKOUT_LIMITS.stepNote);
});

export const breakTimingSchema = schema<Pick<BreakStep, 'seconds' | 'countdownSeconds'>>((path) => {
  min(path.seconds, WORKOUT_LIMITS.breakSeconds.min);
  max(path.seconds, WORKOUT_LIMITS.breakSeconds.max);
  min(path.countdownSeconds, WORKOUT_LIMITS.countdownSeconds.min);
  max(path.countdownSeconds, WORKOUT_LIMITS.countdownSeconds.max);
});

export function createTimerStep(
  title = '',
  settings: TimerSettings = DEFAULT_TIMER_SETTINGS,
  announcement: string = NO_SOUND,
): TimerStep {
  return {
    id: createId(),
    kind: 'timer',
    title: title.slice(0, WORKOUT_LIMITS.stepTitle),
    note: '',
    announcement,
    settings: copyTimerSettings(settings),
  };
}

/** Spoken break lengths that exist as a recording. */
const BREAK_LENGTHS = [30, 60, 90, 120, 180, 300, 600];
const ANY_BREAK = 'breaks.break';

/** The announcement that fits a break, e.g. "3 minute break", or just "Break". */
export function breakAnnouncement(seconds: number): string {
  return BREAK_LENGTHS.includes(seconds) ? `${ANY_BREAK}-${seconds}` : ANY_BREAK;
}

/** Keeps an announced length correct when the break changes; other announcements stay. */
export function adjustBreakAnnouncement(current: string, seconds: number): string {
  const namesLength = [0, ...BREAK_LENGTHS].some((length) => breakAnnouncement(length) === current);
  return namesLength ? breakAnnouncement(seconds) : current;
}

export function createBreakStep(
  seconds = 60,
  announcement = breakAnnouncement(seconds),
): BreakStep {
  return {
    id: createId(),
    kind: 'break',
    title: '',
    note: '',
    announcement,
    seconds,
    countdownSeconds: 3,
  };
}

export function copyStep(step: WorkoutStep): WorkoutStep {
  return step.kind === 'timer'
    ? { ...step, id: createId(), settings: copyTimerSettings(step.settings) }
    : { ...step, id: createId() };
}

export function copyWorkout(workout: Workout, name = workout.name): Workout {
  return {
    ...workout,
    id: createId(),
    name: name.slice(0, WORKOUT_LIMITS.name),
    steps: workout.steps.map(copyStep),
  };
}

export function stepDuration(step: WorkoutStep): number {
  return step.kind === 'timer' ? workoutDuration(step.settings) : step.seconds;
}

export function totalDuration(workout: Workout): number {
  return workout.steps.reduce((total, step) => total + stepDuration(step), 0);
}

export function totalRounds(workout: Workout): number {
  return workout.steps.reduce(
    (total, step) => total + (step.kind === 'timer' ? step.settings.rounds : 0),
    0,
  );
}

export function workoutSoundIds(workout: Workout): string[] {
  return workout.steps.flatMap((step) => [
    step.announcement,
    ...(step.kind === 'timer' ? usedSoundIds(step.settings) : []),
  ]);
}

/** The workout without a sound that was deleted. */
export function workoutWithoutSound(workout: Workout, soundId: string): Workout {
  if (!workoutSoundIds(workout).includes(soundId)) {
    return workout;
  }
  return {
    ...workout,
    steps: workout.steps.map((step) => {
      const announcement = step.announcement === soundId ? NO_SOUND : step.announcement;
      return step.kind === 'timer'
        ? { ...step, announcement, settings: withoutSound(step.settings, soundId) }
        : { ...step, announcement };
    }),
  };
}

/** Moves the step at `from` so it ends up at index `to`. */
export function moveStep(
  steps: readonly WorkoutStep[],
  from: number,
  to: number,
): readonly WorkoutStep[] {
  if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) {
    return steps;
  }
  const rest = steps.filter((_, index) => index !== from);
  return [...rest.slice(0, to), steps[from], ...rest.slice(to)];
}

export function parseWorkout(value: unknown): Workout | undefined {
  const record = asRecord(value);
  if (!record || typeof record['id'] !== 'string' || typeof record['name'] !== 'string') {
    return undefined;
  }
  return {
    id: record['id'],
    name: asText(record['name'], WORKOUT_LIMITS.name),
    description: asText(record['description'], WORKOUT_LIMITS.description),
    steps: parseList(record['steps'], parseStep).slice(0, WORKOUT_LIMITS.steps),
  };
}

function parseStep(value: unknown): WorkoutStep | undefined {
  const record = asRecord(value);
  if (!record || typeof record['id'] !== 'string') {
    return undefined;
  }
  const announcement = record['announcement'];
  const base = {
    id: record['id'],
    title: asText(record['title'], WORKOUT_LIMITS.stepTitle),
    note: asText(record['note'], WORKOUT_LIMITS.stepNote),
    announcement:
      typeof announcement === 'string' && isAnnouncementId(announcement) ? announcement : NO_SOUND,
  };
  if (record['kind'] === 'timer') {
    const settings = parseTimerSettings(record['settings']);
    return settings && { ...base, kind: 'timer', settings };
  }
  const { breakSeconds, countdownSeconds } = WORKOUT_LIMITS;
  const seconds = asNumber(record['seconds'], breakSeconds.min, breakSeconds.max);
  if (record['kind'] !== 'break' || seconds === undefined) {
    return undefined;
  }
  const countdown = asNumber(
    record['countdownSeconds'],
    countdownSeconds.min,
    countdownSeconds.max,
  );
  return {
    ...base,
    kind: 'break',
    seconds: Math.round(seconds),
    countdownSeconds: Math.round(countdown ?? 0),
  };
}

/** A complete boxing session to start from; `titles` are in the user's language. */
export function exampleWorkout(titles: {
  readonly name: string;
  readonly warmUp: string;
  readonly technique: string;
  readonly heavyBag: string;
  readonly coolDown: string;
}): Workout {
  const rounds = (count: number, workSeconds: number, breakSeconds: number): TimerSettings => ({
    ...DEFAULT_TIMER_SETTINGS,
    rounds: count,
    workSeconds,
    breakSeconds,
  });
  return {
    id: createId(),
    name: titles.name,
    description: '',
    steps: [
      createTimerStep(titles.warmUp, rounds(1, 300, 0), 'sections.warm-up'),
      createBreakStep(60),
      createTimerStep(titles.technique, rounds(3, 180, 60), 'sections.technique'),
      createBreakStep(180),
      createTimerStep(titles.heavyBag, rounds(4, 180, 60), 'sections.heavy-bag'),
      createBreakStep(60, 'breaks.gloves-off'),
      createTimerStep(titles.coolDown, rounds(1, 300, 0), 'sections.cool-down'),
    ],
  };
}
