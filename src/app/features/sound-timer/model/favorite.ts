import { asRecord, asText } from '../../../core/storage/parse';
import { Groupable } from './group';
import { TimerSettings, parseTimerSettings } from './timer-settings';

export const FAVORITE_LIMITS = { name: 40, description: 200 } as const;

/** A saved timer. */
export interface Favorite extends Groupable {
  readonly name: string;
  /** Empty when the user didn't add one. */
  readonly description: string;
  readonly settings: TimerSettings;
}

export function parseFavorite(value: unknown): Favorite | undefined {
  const record = asRecord(value);
  const settings = parseTimerSettings(record?.['settings']);
  if (
    !record ||
    !settings ||
    typeof record['id'] !== 'string' ||
    typeof record['name'] !== 'string'
  ) {
    return undefined;
  }
  return {
    id: record['id'],
    name: asText(record['name'], FAVORITE_LIMITS.name),
    description: asText(record['description'], FAVORITE_LIMITS.description),
    groupId: typeof record['groupId'] === 'string' ? record['groupId'] : undefined,
    settings,
  };
}
