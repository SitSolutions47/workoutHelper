import { asRecord } from '../../../core/storage/parse';

/** What a remote can do during a training. `back` starts the current round or break again. */
export const REMOTE_ACTIONS = ['toggle', 'skip', 'back'] as const;
export type RemoteAction = (typeof REMOTE_ACTIONS)[number];

/** Keys the user assigned. */
export type RemoteKeys = Readonly<Record<string, RemoteAction>>;

/** What remotes for presentations and music, page turners and keyboards usually send. */
export const DEFAULT_KEYS: RemoteKeys = {
  ' ': 'toggle',
  Enter: 'toggle',
  MediaPlayPause: 'toggle',
  MediaPlay: 'toggle',
  MediaPause: 'toggle',
  ArrowRight: 'skip',
  ArrowDown: 'skip',
  PageDown: 'skip',
  MediaTrackNext: 'skip',
  ArrowLeft: 'back',
  ArrowUp: 'back',
  PageUp: 'back',
  MediaTrackPrevious: 'back',
};

/** Needed to operate the page itself, or only held together with other keys. */
const RESERVED_KEYS: readonly string[] = ['Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta'];

/** A stable name for the key; undefined if the browser doesn't know it or it can't be assigned. */
export function keyName(event: Pick<KeyboardEvent, 'key' | 'code'>): string | undefined {
  const name = event.key && event.key !== 'Unidentified' ? event.key : event.code;
  return name && name !== 'Unidentified' && !RESERVED_KEYS.includes(name) ? name : undefined;
}

export function actionOf(key: string, assigned: RemoteKeys): RemoteAction | undefined {
  return Object.hasOwn(assigned, key)
    ? assigned[key]
    : Object.hasOwn(DEFAULT_KEYS, key)
      ? DEFAULT_KEYS[key]
      : undefined;
}

export function parseRemoteKeys(value: unknown): RemoteKeys {
  return Object.fromEntries(
    Object.entries(asRecord(value) ?? {}).flatMap(([key, stored]) => {
      const action = REMOTE_ACTIONS.find((candidate) => candidate === stored);
      return action ? [[key, action] as const] : [];
    }),
  );
}
