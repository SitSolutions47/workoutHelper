import { NO_SOUND } from '../sounds/sound-catalog';
import {
  AFTER_BELL_SECONDS,
  ANNOUNCEMENT_SECONDS,
  TimerCue,
  TimerPlan,
  buildBreakPlan,
  buildTimerPlan,
} from './timer-plan';
import { TimerSettings } from './timer-settings';
import { Workout, WorkoutStep } from './workout';

/** What a session runs: a single timer, or a workout made of several timers and breaks. */
export type SessionProgram =
  | { readonly kind: 'timer'; readonly settings: TimerSettings; readonly name?: string }
  | { readonly kind: 'workout'; readonly workout: Workout };

/** One timer or break of a running session. Times in its plan count from the start of the part. */
export interface SessionPart {
  readonly kind: WorkoutStep['kind'];
  /** Empty for a single timer. */
  readonly title: string;
  readonly note: string;
  readonly plan: TimerPlan;
}

/** `titleOf` names a step of a workout, also when the user didn't give it a title. */
export function buildSessionParts(
  program: SessionProgram,
  titleOf: (step: WorkoutStep) => string,
  random: () => number = Math.random,
): SessionPart[] {
  if (program.kind === 'timer') {
    return [{ kind: 'timer', title: '', note: '', plan: buildTimerPlan(program.settings, random) }];
  }
  let endsWithBell = false;
  return program.workout.steps.map((step) => {
    const plan =
      step.kind === 'timer'
        ? buildTimerPlan(step.settings, random)
        : buildBreakPlan(step.seconds, step.countdownSeconds);
    const startsWithBell = plan.cues[0]?.at === 0;
    const announced = withAnnouncement(
      plan,
      step.announcement,
      startsWithBell || endsWithBell ? AFTER_BELL_SECONDS : 0,
    );
    endsWithBell = plan.cues.at(-1)?.kind === 'finish';
    return { kind: step.kind, title: titleOf(step), note: step.note.trim(), plan: announced };
  });
}

function withAnnouncement(plan: TimerPlan, soundId: string, at: number): TimerPlan {
  if (soundId === NO_SOUND) {
    return plan;
  }
  const announcement: TimerCue = { kind: 'announcement', at, soundId };
  const end = at + ANNOUNCEMENT_SECONDS;
  // Nothing else is said meanwhile: the title matters more than a callout or "Round 1". But who
  // begins, and with what, has to be said, so that waits.
  const cues = plan.cues
    .filter(({ kind, at: cueAt }) => (kind !== 'callout' && kind !== 'round-info') || cueAt >= end)
    .map((cue) =>
      cue.kind === 'station' || cue.kind === 'turn' ? { ...cue, at: Math.max(cue.at, end) } : cue,
    );
  return { ...plan, cues: [...cues, announcement].sort((a, b) => a.at - b.at) };
}
