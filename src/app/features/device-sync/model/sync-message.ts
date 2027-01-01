import { asNumber, asRecord, parseList } from '../../../core/storage/parse';
import { SharedEntry, pack, unpack } from '../../share/model/shared-item';
import { SessionProgram } from '../../sound-timer/model/session-program';
import {
  Lengthening,
  SESSION_CONTROLS,
  SESSION_STATUSES,
  SessionControl,
  SessionState,
} from '../../sound-timer/model/session-state';

/** From the device that runs the training. The seed also tells one training from another. */
export type LeaderMessage =
  | {
      readonly type: 'training';
      readonly seed: number;
      /** `newer` if this app is too old to understand it. */
      readonly program: SessionProgram | 'newer';
      /** How long everything takes, to check that both devices made the same of it. */
      readonly seconds: number;
    }
  | {
      readonly type: 'state';
      readonly seed: number;
      readonly state: SessionState;
      /** When that was, on the clock of the device that runs the training. */
      readonly at: number;
    }
  | { readonly type: 'idle' }
  | { readonly type: 'time'; readonly askedAt: number; readonly time: number };

/** From a device that shows the training. */
export type FollowerMessage =
  | { readonly type: 'control'; readonly action: SessionControl }
  | { readonly type: 'ask-time'; readonly askedAt: number };

const MAX_SEED = 2 ** 32 - 1;
const MAX_SECONDS = 1_000_000;
const MAX_MILLISECONDS = Number.MAX_SAFE_INTEGER;
const MAX_INDEX = 10_000;

export function packTraining(seed: number, program: SessionProgram, seconds: number): unknown {
  const item: SharedEntry =
    program.kind === 'workout'
      ? program
      : {
          kind: 'timer',
          name: program.name ?? '',
          description: '',
          settings: program.settings,
        };
  return { type: 'training', seed, seconds, program: pack({ item, sounds: [] }) };
}

export function parseLeaderMessage(value: unknown): LeaderMessage | undefined {
  const record = asRecord(value);
  const seed = asNumber(record?.['seed'], 0, MAX_SEED);
  switch (record?.['type']) {
    case 'training': {
      const program = parseProgram(record['program']);
      const seconds = asNumber(record['seconds'], 0, MAX_SECONDS);
      return program && seed !== undefined && seconds !== undefined
        ? { type: 'training', seed, program, seconds }
        : undefined;
    }
    case 'state': {
      const state = parseState(record['state']);
      const at = asNumber(record['at'], 0, MAX_MILLISECONDS);
      return state && seed !== undefined && at !== undefined
        ? { type: 'state', seed, state, at }
        : undefined;
    }
    case 'idle':
      return { type: 'idle' };
    case 'time': {
      const askedAt = asNumber(record['askedAt'], 0, MAX_MILLISECONDS);
      const time = asNumber(record['time'], 0, MAX_MILLISECONDS);
      return askedAt !== undefined && time !== undefined
        ? { type: 'time', askedAt, time }
        : undefined;
    }
    default:
      return undefined;
  }
}

export function parseFollowerMessage(value: unknown): FollowerMessage | undefined {
  const record = asRecord(value);
  if (record?.['type'] === 'control') {
    const action = SESSION_CONTROLS.find((control) => control === record['action']);
    return action && { type: 'control', action };
  }
  const askedAt = asNumber(record?.['askedAt'], 0, MAX_MILLISECONDS);
  return record?.['type'] === 'ask-time' && askedAt !== undefined
    ? { type: 'ask-time', askedAt }
    : undefined;
}

function parseProgram(value: unknown): SessionProgram | 'newer' | undefined {
  const unpacked = unpack(value);
  if (unpacked === 'newer') {
    return 'newer';
  }
  if (unpacked === 'invalid' || unpacked.item.kind === 'group') {
    return undefined;
  }
  const { item } = unpacked;
  return item.kind === 'workout'
    ? item
    : { kind: 'timer', settings: item.settings, name: item.name || undefined };
}

function parseState(value: unknown): SessionState | undefined {
  const record = asRecord(value);
  const status = SESSION_STATUSES.find((known) => known === record?.['status']);
  const partIndex = asNumber(record?.['partIndex'], 0, MAX_INDEX);
  const elapsed = asNumber(record?.['elapsed'], 0, MAX_SECONDS);
  return status && partIndex !== undefined && elapsed !== undefined
    ? {
        status,
        partIndex,
        elapsed,
        lengthened: parseList(record?.['lengthened'], parseLengthening),
      }
    : undefined;
}

function parseLengthening(value: unknown): Lengthening | undefined {
  const record = asRecord(value);
  const partIndex = asNumber(record?.['partIndex'], 0, MAX_INDEX);
  const phaseIndex = asNumber(record?.['phaseIndex'], 0, MAX_INDEX);
  const seconds = asNumber(record?.['seconds'], 0, MAX_SECONDS);
  return partIndex !== undefined && phaseIndex !== undefined && seconds !== undefined
    ? { partIndex, phaseIndex, seconds }
    : undefined;
}
