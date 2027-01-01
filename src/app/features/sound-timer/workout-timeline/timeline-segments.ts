import { roundLayouts } from '../model/round-layout';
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

const MAX_VISIBLE_ROUNDS = 30;

export function timerSegments(settings: TimerSettings): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  if (settings.prepSeconds > 0) {
    segments.push({ kind: 'prep', seconds: settings.prepSeconds, parts: 1 });
  }
  const rounds = roundLayouts(settings);
  const { intervalSeconds } = settings;
  for (const { workSeconds, breakSeconds, station } of rounds) {
    // A long circuit has too many stations to tell them apart: then each lap is one piece.
    const last = segments.at(-1);
    if (rounds.length > MAX_VISIBLE_ROUNDS && station && station.station > 1 && last) {
      segments[segments.length - 1] = { ...last, seconds: last.seconds + workSeconds };
    } else {
      const parts = intervalSeconds > 0 ? Math.round(workSeconds / intervalSeconds) : 1;
      segments.push({ kind: 'work', seconds: workSeconds, parts });
    }
    const isLapEnd = !station || station.station === station.stations;
    if (breakSeconds > 0 && (rounds.length <= MAX_VISIBLE_ROUNDS || isLapEnd)) {
      segments.push({ kind: 'rest', seconds: breakSeconds, parts: 1 });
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
