import { createId } from '../../../core/id/create-id';
import { Translations } from '../../../core/i18n/de';
import { sortCalloutIds } from '../sounds/sound-catalog';
import { DEFAULT_TIMER_SETTINGS, PartnerRole, TimerSettings } from './timer-settings';
import { Workout, WorkoutStep, createBreakStep, createTimerStep } from './workout';

export type TemplateId = keyof Translations['templates']['items'];

/** Steps without a title are named after their announcement, in the user's language. */
type StepBuilder = (texts: Translations['templates']['items']) => WorkoutStep[];

/** Trainings with a focus each. Users find them in their list, see `StarterWorkouts`. */
type FocusTemplateId =
  | 'technique'
  | 'anaerobic'
  | 'endurance'
  | 'strength'
  | 'speed'
  | 'defense'
  | 'partner'
  | 'pyramid';

const PUNCHES = ['jab', 'double-jab', 'cross', 'hook', 'uppercut'].map((id) => `punches.${id}`);
const COMBOS = [
  'jab-cross',
  'double-jab-cross',
  'jab-cross-hook',
  'jab-cross-hook-cross',
  'jab-cross-uppercut',
  'cross-hook-cross',
].map((id) => `combos.${id}`);
const DEFENSE = [
  'slip-left',
  'slip-right',
  'roll',
  'duck',
  'block',
  'parry',
  'cover',
  'counter',
].map((id) => `defense.${id}`);
const FOOTWORK = [
  'step-in',
  'step-back',
  'step-left',
  'step-right',
  'circle-left',
  'circle-right',
  'turn',
].map((id) => `footwork.${id}`);
const MOTIVATION = ['full-power', 'faster', 'dont-stop', 'breathe'].map((id) => `commands.${id}`);

const FOCUS_TEMPLATES: Readonly<Record<FocusTemplateId, StepBuilder>> = {
  technique: ({ technique: { notes } }) => [
    part('jump-rope', rounds(1, 300, 0), notes.rope),
    createBreakStep(60),
    part('shadow-boxing', callouts(rounds(3, 180, 60), PUNCHES, 5, 9), notes.shadow),
    createBreakStep(60, 'breaks.gloves-on'),
    part('technique', callouts(rounds(4, 180, 60), COMBOS, 8, 12), notes.combos),
    createBreakStep(120),
    part('heavy-bag', rounds(2, 180, 60), notes.bag),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  anaerobic: ({ anaerobic: { notes } }) => [
    part('warm-up', rounds(1, 480, 0), notes.warmUp),
    createBreakStep(60, 'breaks.gloves-on'),
    part('heavy-bag', callouts(rounds(6, 30, 30), MOTIVATION, 8, 12), notes.bag),
    createBreakStep(180),
    part('heavy-bag', callouts(rounds(6, 30, 30), MOTIVATION, 8, 12), notes.bag),
    createBreakStep(180, 'breaks.gloves-off'),
    part('conditioning', circuit(notes.stations, 2, 30, 15, 90), notes.exercises),
    createBreakStep(120),
    part('cool-down', rounds(1, 360, 0)),
  ],
  endurance: ({ endurance: { notes } }) => [
    part('jump-rope', rounds(3, 180, 60), notes.pace),
    createBreakStep(60),
    part('shadow-boxing', rounds(4, 240, 60), notes.shadow),
    createBreakStep(60, 'breaks.gloves-on'),
    part('heavy-bag', rounds(4, 240, 60), notes.bag),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  strength: ({ strength: { notes } }) => [
    part('warm-up', rounds(1, 300, 0)),
    createBreakStep(60),
    part('circuit', circuit(notes.stations, 3, 40, 20, 120), notes.exercises),
    createBreakStep(120, 'breaks.gloves-on'),
    part('heavy-bag', rounds(3, 120, 60), notes.bag),
    createBreakStep(60, 'breaks.gloves-off'),
    part('stretching', rounds(1, 300, 0)),
  ],
  speed: ({ speed: { notes } }) => [
    part('jump-rope', rounds(2, 180, 60), notes.rope),
    createBreakStep(60, 'breaks.gloves-on'),
    part('heavy-bag', rounds(8, 10, 50), notes.sprints),
    createBreakStep(180),
    part(
      'pads',
      { ...callouts(rounds(3, 120, 60), [...PUNCHES, ...COMBOS], 2, 5), fasterRounds: true },
      notes.reaction,
    ),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  defense: ({ defense: { notes } }) => [
    part('warm-up', rounds(1, 300, 0)),
    createBreakStep(60),
    part('footwork', callouts(rounds(3, 120, 45), FOOTWORK, 3, 6), notes.footwork),
    createBreakStep(60),
    part('defense', callouts(rounds(3, 120, 45), DEFENSE, 3, 6), notes.defense),
    createBreakStep(60, 'breaks.gloves-on'),
    part(
      'heavy-bag',
      callouts(rounds(3, 180, 60), [...FOOTWORK, ...DEFENSE, ...COMBOS], 5, 9),
      notes.bag,
    ),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  partner: ({ partner: { notes } }) => [
    part('warm-up', rounds(1, 300, 0)),
    createBreakStep(60, 'breaks.gloves-on'),
    part('partner-drills', partners(rounds(4, 120, 45), 'attack', 30), notes.drills),
    createBreakStep(120),
    part('pads', partners(callouts(rounds(6, 120, 45), COMBOS, 6, 10), 'pads'), notes.pads),
    createBreakStep(120),
    part('technical-sparring', rounds(3, 120, 60), notes.sparring),
    createBreakStep(60, 'breaks.gloves-off'),
    part('cool-down', rounds(1, 300, 0)),
  ],
  pyramid: ({ pyramid: { notes } }) => [
    part('warm-up', rounds(1, 480, 0)),
    createBreakStep(60, 'breaks.gloves-on'),
    part('heavy-bag', pyramid(60, 240, 60, 60), notes.bag),
    createBreakStep(60, 'breaks.gloves-off'),
    part('core', circuit(notes.stations, 2, 30, 15, 60), notes.core),
    createBreakStep(60),
    part('stretching', rounds(1, 300, 0)),
  ],
};

const CLASSIC_TEMPLATES: Readonly<Record<Exclude<TemplateId, FocusTemplateId>, StepBuilder>> = {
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
  return [...focusTemplates(t), ...build(CLASSIC_TEMPLATES, t)];
}

/** Only the trainings with a focus. */
export function focusTemplates(t: Translations): Workout[] {
  return build(FOCUS_TEMPLATES, t);
}

function build(
  templates: Readonly<Partial<Record<TemplateId, StepBuilder>>>,
  t: Translations,
): Workout[] {
  const { items } = t.templates;
  return (Object.entries(templates) as [TemplateId, StepBuilder][]).map(([id, steps]) => ({
    id: createId(),
    name: items[id].name,
    description: items[id].description,
    steps: steps(items),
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

/** From `shortest` up to `longest` and back. */
function pyramid(
  shortest: number,
  longest: number,
  stepSeconds: number,
  breakSeconds: number,
): TimerSettings {
  return {
    ...rounds(3, shortest, breakSeconds),
    pattern: 'pyramid',
    peakSeconds: longest,
    stepSeconds,
  };
}

function circuit(
  stations: readonly string[],
  laps: number,
  workSeconds: number,
  breakSeconds: number,
  lapBreakSeconds: number,
): TimerSettings {
  return {
    ...rounds(1, workSeconds, breakSeconds),
    pattern: 'circuit',
    stations: [...stations],
    laps,
    lapBreakSeconds,
  };
}

function callouts(
  settings: TimerSettings,
  soundIds: readonly string[],
  minGapSeconds: number,
  maxGapSeconds: number,
): TimerSettings {
  return {
    ...settings,
    calloutsEnabled: true,
    // In catalog order, like a selection the user makes.
    soundIds: sortCalloutIds(soundIds),
    minGapSeconds,
    maxGapSeconds,
  };
}

/** Partners switch every `turnSeconds`, or with every round. */
function partners(
  settings: TimerSettings,
  partnerRole: PartnerRole,
  turnSeconds?: number,
): TimerSettings {
  return {
    ...settings,
    partnerMode: turnSeconds ? 'interval' : 'round',
    partnerRole,
    intervalSeconds: turnSeconds ?? 0,
  };
}

function part(section: string, settings: TimerSettings, note = ''): WorkoutStep {
  return { ...createTimerStep('', settings, `sections.${section}`), note };
}
