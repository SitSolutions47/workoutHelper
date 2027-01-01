import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { FAVORITE_LIMITS } from '../../sound-timer/model/favorite';
import { GROUP_NAME_LIMIT } from '../../sound-timer/model/group';
import {
  DEFAULT_SIGNALS,
  DEFAULT_TIMER_SETTINGS,
  TimerSettings,
  parseTimerSettings,
  usedSoundIds,
} from '../../sound-timer/model/timer-settings';
import {
  Workout,
  WorkoutStep,
  parseWorkout,
  workoutSoundIds,
} from '../../sound-timer/model/workout';
import { NO_SOUND, isOwnSoundId } from '../../sound-timer/sounds/sound-catalog';

/** A single timer or workout. */
export type SharedEntry =
  | {
      readonly kind: 'timer';
      readonly name: string;
      readonly description: string;
      readonly settings: TimerSettings;
    }
  | { readonly kind: 'workout'; readonly workout: Workout };

/** Everything in one of the user's groups, in order. */
export interface SharedGroup {
  readonly kind: 'group';
  readonly name: string;
  readonly entries: readonly SharedEntry[];
}

/** Something the user can send to another device. */
export type SharedItem = SharedEntry | SharedGroup;

/** An own sound that travels with the item that uses it. */
export interface SharedSound {
  readonly id: string;
  readonly label: string;
  readonly seconds: number;
  /** Base64 of the WAV file. */
  readonly data: string;
}

export interface SharedPackage {
  readonly item: SharedItem;
  readonly sounds: readonly SharedSound[];
}

/** Raised when a change makes older apps misread what newer ones send. */
const FORMAT_VERSION = 3;
/** Older apps would turn pyramids, circuits and partner timers into ordinary rounds. */
const VERSION_BEFORE_PATTERNS = 2;
/** Groups came later. Everything else can still be read by older apps. */
const VERSION_BEFORE_GROUPS = 1;
const MAX_GROUP_ENTRIES = 200;
const APP_MARKER = 'workout-helper';

export type UnpackResult = SharedPackage | 'invalid' | 'newer';

export function itemName(item: SharedItem): string {
  return item.kind === 'workout' ? item.workout.name : item.name;
}

/** Ids of the own sounds an item uses. */
export function ownSoundIds(item: SharedItem): string[] {
  const ids = entriesOf(item).flatMap((entry) =>
    entry.kind === 'timer' ? usedSoundIds(entry.settings) : workoutSoundIds(entry.workout),
  );
  return [...new Set(ids)].filter(isOwnSoundId);
}

/** The timers and workouts in an item: the ones of a group, or just itself. */
export function entriesOf(item: SharedItem): readonly SharedEntry[] {
  return item.kind === 'group' ? item.entries : [item];
}

/** Plain data for a package. Default values are left out, which keeps QR codes small. */
export function pack({ item, sounds }: SharedPackage): unknown {
  return {
    app: APP_MARKER,
    v: requiredVersion(item),
    ...(item.kind === 'group'
      ? { group: { n: item.name, e: item.entries.map(packEntry) } }
      : packEntry(item)),
    ...(sounds.length > 0 ? { sounds } : {}),
  };
}

/** The oldest format that can express the item. */
function requiredVersion(item: SharedItem): number {
  const settings = entriesOf(item).flatMap((entry) =>
    entry.kind === 'timer'
      ? [entry.settings]
      : entry.workout.steps.flatMap((step) => (step.kind === 'timer' ? [step.settings] : [])),
  );
  if (settings.some(({ pattern, partnerMode }) => pattern !== 'equal' || partnerMode !== 'off')) {
    return FORMAT_VERSION;
  }
  return item.kind === 'group' ? VERSION_BEFORE_PATTERNS : VERSION_BEFORE_GROUPS;
}

function packEntry(entry: SharedEntry) {
  return entry.kind === 'timer'
    ? {
        timer: {
          n: entry.name,
          d: entry.description || undefined,
          s: packSettings(entry.settings),
        },
      }
    : {
        workout: {
          n: entry.workout.name,
          d: entry.workout.description || undefined,
          p: entry.workout.steps.map(packStep),
        },
      };
}

/** Reads what {@link pack} wrote. The data comes from outside, so everything is validated. */
export function unpack(value: unknown): UnpackResult {
  const record = asRecord(value);
  if (!record || record['app'] !== APP_MARKER) {
    return 'invalid';
  }
  if (typeof record['v'] !== 'number' || record['v'] > FORMAT_VERSION) {
    return 'newer';
  }
  const item = unpackGroup(record['group']) ?? unpackEntry(record);
  return item ? { item, sounds: parseList(record['sounds'], parseSharedSound) } : 'invalid';
}

/** The item with own sounds replaced by the ids they got on this device; missing ones go silent. */
export function replaceOwnSounds(
  item: SharedEntry,
  newIds: ReadonlyMap<string, string>,
): SharedEntry {
  const replace = (id: string) => (isOwnSoundId(id) ? (newIds.get(id) ?? NO_SOUND) : id);
  const inSettings = (settings: TimerSettings): TimerSettings => ({
    ...settings,
    soundIds: settings.soundIds.map(replace).filter((id) => id !== NO_SOUND),
    partnerSoundIds: settings.partnerSoundIds.map(replace).filter((id) => id !== NO_SOUND),
    focusIds: settings.focusIds.map(replace).filter((id) => id !== NO_SOUND),
    signals: {
      roundStart: replace(settings.signals.roundStart),
      interval: replace(settings.signals.interval),
      countdown: replace(settings.signals.countdown),
      roundEnd: replace(settings.signals.roundEnd),
      finish: replace(settings.signals.finish),
    },
  });
  if (item.kind === 'timer') {
    return { ...item, settings: inSettings(item.settings) };
  }
  const steps = item.workout.steps.map((step): WorkoutStep => {
    const announcement = replace(step.announcement);
    return step.kind === 'timer'
      ? { ...step, announcement, settings: inSettings(step.settings) }
      : { ...step, announcement };
  });
  return { kind: 'workout', workout: { ...item.workout, steps } };
}

function packSettings(settings: TimerSettings): Partial<Record<keyof TimerSettings, unknown>> {
  const packed: Partial<Record<keyof TimerSettings, unknown>> = {};
  for (const key of Object.keys(settings) as (keyof TimerSettings)[]) {
    const value = settings[key];
    if (Array.isArray(value)) {
      if (value.length > 0) {
        packed[key] = value;
      }
    } else if (key !== 'signals' && value !== DEFAULT_TIMER_SETTINGS[key]) {
      packed[key] = value;
    }
  }
  const signals = Object.entries(settings.signals).filter(
    ([event, id]) => id !== DEFAULT_SIGNALS[event as keyof typeof DEFAULT_SIGNALS],
  );
  if (signals.length > 0) {
    packed.signals = Object.fromEntries(signals);
  }
  return packed;
}

function unpackSettings(value: unknown): TimerSettings | undefined {
  const record = asRecord(value);
  return record && parseTimerSettings({ ...DEFAULT_TIMER_SETTINGS, ...record });
}

function packStep(step: WorkoutStep) {
  return {
    t: step.title || undefined,
    o: step.note || undefined,
    a: step.announcement === NO_SOUND ? undefined : step.announcement,
    ...(step.kind === 'timer'
      ? { s: packSettings(step.settings) }
      : { b: step.seconds, c: step.countdownSeconds }),
  };
}

function unpackGroup(value: unknown): SharedGroup | undefined {
  const record = asRecord(value);
  const entries = parseList(record?.['e'], unpackEntry).slice(0, MAX_GROUP_ENTRIES);
  return record && entries.length > 0
    ? { kind: 'group', name: asText(record['n'], GROUP_NAME_LIMIT), entries }
    : undefined;
}

function unpackEntry(value: unknown): SharedEntry | undefined {
  const record = asRecord(value);
  return record && (unpackTimer(record['timer']) ?? unpackWorkout(record['workout']));
}

function unpackTimer(value: unknown): SharedEntry | undefined {
  const record = asRecord(value);
  const settings = unpackSettings(record?.['s']);
  return record && settings
    ? {
        kind: 'timer',
        name: asText(record['n'], FAVORITE_LIMITS.name),
        description: asText(record['d'], FAVORITE_LIMITS.description),
        settings,
      }
    : undefined;
}

function unpackWorkout(value: unknown): SharedEntry | undefined {
  const record = asRecord(value);
  const workout =
    record &&
    parseWorkout({
      id: '',
      name: record['n'],
      description: record['d'],
      steps: parseList(record['p'], unpackStep),
    });
  return workout && workout.steps.length > 0 ? { kind: 'workout', workout } : undefined;
}

/** Still unvalidated; `parseWorkout` does that. Ids are assigned when the workout is added. */
function unpackStep(value: unknown): unknown {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const base = { id: '', title: record['t'], note: record['o'], announcement: record['a'] };
  return 'b' in record
    ? { ...base, kind: 'break', seconds: record['b'], countdownSeconds: record['c'] }
    : { ...base, kind: 'timer', settings: unpackSettings(record['s']) };
}

function parseSharedSound(value: unknown): SharedSound | undefined {
  const record = asRecord(value);
  const seconds = asNumber(record?.['seconds'], 0, 60);
  return record &&
    typeof record['id'] === 'string' &&
    isOwnSoundId(record['id']) &&
    typeof record['data'] === 'string' &&
    seconds !== undefined
    ? { id: record['id'], label: asText(record['label'], 60), seconds, data: record['data'] }
    : undefined;
}
