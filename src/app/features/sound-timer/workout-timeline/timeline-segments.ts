import { PhaseKind } from '../model/timer-plan';
import { TimerSettings } from '../model/timer-settings';
import { Workout } from '../model/workout';

export interface TimelineSegment {
  readonly kind: PhaseKind;
  readonly seconds: number;
  /** Interval parts within a round; 1 when rounds aren't split. */
  readonly parts: number;
  /** Sets the first segment of a workout's part apart from the part before it. */
  readonly startsPart?: boolean;
}

export function timerSegments(settings: TimerSettings): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  if (settings.prepSeconds > 0) {
    segments.push({ kind: 'prep', seconds: settings.prepSeconds, parts: 1 });
  }
  const parts =
    settings.intervalSeconds > 0 ? Math.round(settings.workSeconds / settings.intervalSeconds) : 1;
  for (let round = 1; round <= settings.rounds; round++) {
    segments.push({ kind: 'work', seconds: settings.workSeconds, parts });
    if (round < settings.rounds && settings.breakSeconds > 0) {
      segments.push({ kind: 'rest', seconds: settings.breakSeconds, parts: 1 });
    }
  }
  return segments;
}

export function workoutSegments(workout: Workout): TimelineSegment[] {
  return workout.steps.flatMap((step, index) => {
    const segments: TimelineSegment[] =
      step.kind === 'timer'
        ? timerSegments(step.settings)
        : [{ kind: 'rest', seconds: step.seconds, parts: 1 }];
    return segments.map((segment, i) =>
      i === 0 && index > 0 ? { ...segment, startsPart: true } : segment,
    );
  });
}
