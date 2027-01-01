import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { FAVORITE_LIMITS } from '../../sound-timer/model/favorite';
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

/** Something the user can send to another device. */
export type SharedItem =
  | {
      readonly kind: 'timer';
      readonly name: string;
      readonly description: string;
      readonly settings: TimerSettings;
    }
  | { readonly kind: 'workout'; readonly workout: Workout };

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
const FORMAT_VERSION = 1;
const APP_MARKER = 'workout-helper';

export type UnpackResult = SharedPackage | 'invalid' | 'newer';

export function itemName(item: SharedItem): string {
  return item.kind === 'timer' ? item.name : item.workout.name;
}

/** Ids of the own sounds an item uses. */
export function ownSoundIds(item: SharedItem): string[] {
  const ids = item.kind === 'timer' ? usedSoundIds(item.settings) : workoutSoundIds(item.workout);
  return [...new Set(ids)].filter(isOwnSoundId);
}

/** Plain data for a package. Default values are left out, which keeps QR codes small. */
export function pack({ item, sounds }: SharedPackage): unknown {
  return {
    app: APP_MARKER,
    v: FORMAT_VERSION,
    ...(item.kind === 'timer'
      ? {
          timer: { n: item.name, d: item.description || undefined, s: packSettings(item.settings) },
        }
      : {
          workout: {
            n: item.workout.name,
            d: item.workout.description || undefined,
            p: item.workout.steps.map(packStep),
          },
        }),
    ...(sounds.length > 0 ? { sounds } : {}),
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
  const item = unpackTimer(record['timer']) ?? unpackWorkout(record['workout']);
  return item ? { item, sounds: parseList(record['sounds'], parseSharedSound) } : 'invalid';
}

/** The item with own sounds replaced by the ids they got on this device; missing ones go silent. */
export function replaceOwnSounds(
  item: SharedItem,
  newIds: ReadonlyMap<string, string>,
): SharedItem {
  const replace = (id: string) => (isOwnSoundId(id) ? (newIds.get(id) ?? NO_SOUND) : id);
  const inSettings = (settings: TimerSettings): TimerSettings => ({
    ...settings,
    soundIds: settings.soundIds.map(replace).filter((id) => id !== NO_SOUND),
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
    if (key !== 'signals' && key !== 'soundIds' && settings[key] !== DEFAULT_TIMER_SETTINGS[key]) {
      packed[key] = settings[key];
    }
  }
  if (settings.soundIds.length > 0) {
    packed.soundIds = settings.soundIds;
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

function unpackTimer(value: unknown): SharedItem | undefined {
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

function unpackWorkout(value: unknown): SharedItem | undefined {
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
