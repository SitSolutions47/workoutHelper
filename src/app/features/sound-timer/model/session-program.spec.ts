import { buildSessionParts } from './session-program';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from './timer-settings';
import { Workout, WorkoutStep, createBreakStep, createTimerStep } from './workout';

const settings: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 0,
  rounds: 1,
  workSeconds: 30,
  countdownSeconds: 0,
  calloutsEnabled: true,
  minGapSeconds: 2,
  maxGapSeconds: 2,
  soundIds: ['numbers.1'],
};

function build(...steps: WorkoutStep[]) {
  const workout: Workout = { id: 'w', name: 'Boxen', description: '', steps };
  return buildSessionParts({ kind: 'workout', workout }, (step) => step.title);
}

describe('buildSessionParts', () => {
  it('runs a single timer as one part', () => {
    const parts = buildSessionParts({ kind: 'timer', settings }, () => 'unused');

    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ kind: 'timer', title: '', plan: { duration: 30, rounds: 1 } });
  });

  it('lets the bell ring out before announcing a part', () => {
    const [timer, pause] = build(
      createTimerStep('Technik', settings, 'sections.technique'),
      createBreakStep(60),
    );

    const announcement = timer.plan.cues.find((cue) => cue.kind === 'announcement');
    expect(announcement?.soundId).toBe('sections.technique');
    expect(announcement?.at).toBeGreaterThan(1);
    // The bell that ends the timer is still ringing when the break begins.
    expect(pause.plan.cues[0].at).toBeGreaterThan(1);
  });

  it('announces right away when there is no bell', () => {
    const [pause] = build(createBreakStep(60));

    expect(pause.plan.cues[0]).toEqual({
      kind: 'announcement',
      at: 0,
      soundId: 'breaks.break-60',
    });
  });

  it('keeps random callouts from talking over the announcement', () => {
    const [timer] = build(createTimerStep('', settings, 'sections.technique'));
    const at = timer.plan.cues.find((cue) => cue.kind === 'announcement')?.at ?? 0;

    const callouts = timer.plan.cues.filter((cue) => cue.kind === 'callout');
    expect(callouts.length).toBeGreaterThan(5);
    expect(callouts.every((cue) => cue.at >= at + 3)).toBe(true);
    expect(timer.plan.cues.map((cue) => cue.at)).toEqual(
      timer.plan.cues.map((cue) => cue.at).sort((a, b) => a - b),
    );
  });
});
