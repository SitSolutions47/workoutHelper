import { INSTALL_HINT_DISMISSED_KEY } from '../../../core/install/install-prompt';
import { fromBase64, toBase64 } from '../../../core/files/base64';
import { asRecord, parseList } from '../../../core/storage/parse';
import { RESTORE_NOTICE_KEY } from '../../../core/storage/restore-notice';
import { UPDATING_KEY } from '../../../core/update/app-update';
import { MUSIC_TRACKS_KEY } from '../../music/services/music-library';
import { parseFavorite } from '../../sound-timer/model/favorite';
import { parseWorkout } from '../../sound-timer/model/workout';
import { FAVORITES_KEY } from '../../sound-timer/services/favorites';
import { OWN_SOUNDS_KEY, parseOwnSound } from '../../sound-timer/services/sound-library';
import { WORKOUTS_KEY } from '../../sound-timer/services/workouts';
import { isOwnSoundId } from '../../sound-timer/sounds/sound-catalog';
import { parseLogEntry } from '../../training-log/model/log-entry';
import { LOG_KEY } from '../../training-log/services/training-log';

/** Different from the one of shared timers, so neither is mistaken for the other. */
const APP_MARKER = 'workout-helper-backup';
/** Raised when a change makes older apps misread what newer ones save. */
const FORMAT_VERSION = 1;

/** Only make sense on the device they come from. */
const DEVICE_KEYS: readonly string[] = [
  INSTALL_HINT_DISMISSED_KEY,
  // The files would make backups far too large.
  MUSIC_TRACKS_KEY,
  RESTORE_NOTICE_KEY,
  UPDATING_KEY,
];

export type StoredValues = Readonly<Record<string, unknown>>;

/** Everything the user made or set in the app. */
export interface Backup {
  readonly createdAt: Date;
  /** Contents of the local storage. What reads a value also validates it, as after an update. */
  readonly values: StoredValues;
  /** Audio of the own sounds, by sound id. */
  readonly sounds: ReadonlyMap<string, ArrayBuffer>;
}

export interface BackupContents {
  readonly favorites: number;
  readonly workouts: number;
  readonly trainings: number;
  readonly ownSounds: number;
}

/** The values that belong into a backup. */
export function withoutDeviceValues(values: StoredValues): StoredValues {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !DEVICE_KEYS.includes(key)));
}

export function deviceValues(values: StoredValues): StoredValues {
  return Object.fromEntries(Object.entries(values).filter(([key]) => DEVICE_KEYS.includes(key)));
}

export function contentsOf(values: StoredValues): BackupContents {
  return {
    favorites: parseList(values[FAVORITES_KEY], parseFavorite).length,
    workouts: parseList(values[WORKOUTS_KEY], parseWorkout).length,
    trainings: parseList(values[LOG_KEY], parseLogEntry).length,
    ownSounds: ownSoundIds(values).length,
  };
}

export function ownSoundIds(values: StoredValues): string[] {
  return parseList(values[OWN_SOUNDS_KEY], parseOwnSound).map((sound) => sound.id);
}

export function serializeBackup({ createdAt, values, sounds }: Backup): string {
  return JSON.stringify({
    app: APP_MARKER,
    v: FORMAT_VERSION,
    createdAt: createdAt.toISOString(),
    values,
    sounds: Object.fromEntries(
      [...sounds].map(([id, data]) => [id, toBase64(new Uint8Array(data))]),
    ),
  });
}

/** Reads what {@link serializeBackup} wrote. */
export function parseBackup(text: string): Backup | 'invalid' | 'newer' {
  let record: Record<string, unknown> | undefined;
  try {
    record = asRecord(JSON.parse(text));
  } catch {
    return 'invalid';
  }
  const values = asRecord(record?.['values']);
  const createdAt = new Date(typeof record?.['createdAt'] === 'string' ? record['createdAt'] : NaN);
  if (!record || record['app'] !== APP_MARKER) {
    return 'invalid';
  }
  if (typeof record['v'] !== 'number' || record['v'] > FORMAT_VERSION) {
    return 'newer';
  }
  if (!values || Number.isNaN(createdAt.getTime())) {
    return 'invalid';
  }
  const sounds = new Map<string, ArrayBuffer>();
  for (const [id, data] of Object.entries(asRecord(record['sounds']) ?? {})) {
    try {
      if (isOwnSoundId(id) && typeof data === 'string') {
        sounds.set(id, fromBase64(data).buffer);
      }
    } catch {
      // Damaged: everything else can still be restored.
    }
  }
  return { createdAt, values: withoutDeviceValues(values), sounds };
}
