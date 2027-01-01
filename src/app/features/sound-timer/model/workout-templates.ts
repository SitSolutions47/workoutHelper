import { createId } from '../../../core/id/create-id';
import { Translations } from '../../../core/i18n/de';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from './timer-settings';
import { Workout, WorkoutStep, createBreakStep, createTimerStep } from './workout';

export type TemplateId = keyof Translations['templates']['items'];

/** Steps without a title are named after their announcement, in the user's language. */
const TEMPLATES: Readonly<Record<TemplateId, () => WorkoutStep[]>> = {
  beginner: () => [
    part('warm-up', rounds(1, 180, 0)),
    createBreakStep(60),
    part('shadow-boxing', rounds(2, 120, 60)),
    createBreakStep(60, 'breaks.gloves-on'),
    part('heavy-bag', rounds(3, 120, 60)),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 180, 0)),
  ],
  boxing: () => [
    part('warm-up', rounds(1, 300, 0)),
    createBreakStep(60),
    part('technique', rounds(3, 180, 60)),
    createBreakStep(180),
    part('heavy-bag', rounds(4, 180, 60)),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  amateur: () => [
    part('warm-up', rounds(1, 300, 0)),
    createBreakStep(120, 'breaks.gloves-on'),
    part('sparring', rounds(3, 180, 60)),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  pro: () => [
    part('warm-up', rounds(1, 600, 0)),
    createBreakStep(120, 'breaks.gloves-on'),
    part('sparring', rounds(12, 180, 60)),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  tabata: () => [
    part('warm-up', rounds(1, 180, 0)),
    createBreakStep(30),
    part('conditioning', rounds(8, 20, 10)),
    createBreakStep(60),
    part('core', rounds(8, 20, 10)),
    createBreakStep(60),
    part('cool-down', rounds(1, 180, 0)),
  ],
};

/** Complete trainings to start from, in the user's language. */
export function workoutTemplates(t: Translations): Workout[] {
  return (Object.keys(TEMPLATES) as TemplateId[]).map((id) => ({
    id: createId(),
    ...t.templates.items[id],
    steps: TEMPLATES[id](),
  }));
}

/** Rounds are announced, so nobody has to count. */
function rounds(count: number, workSeconds: number, breakSeconds: number): TimerSettings {
  return {
    ...DEFAULT_TIMER_SETTINGS,
    rounds: count,
    workSeconds,
    breakSeconds,
    announceRounds: count > 1,
  };
}

function part(section: string, settings: TimerSettings): WorkoutStep {
  return createTimerStep('', settings, `sections.${section}`);
}
