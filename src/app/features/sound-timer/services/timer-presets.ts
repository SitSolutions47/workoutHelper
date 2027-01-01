import { Service, effect, inject, signal } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { LocalStorage } from '../../../core/storage/local-storage';
import { asRecord, parseList } from '../../../core/storage/parse';
import {
  DEFAULT_TIMER_SETTINGS,
  TimerSettings,
  copyTimerSettings,
  parseTimerSettings,
  sameTimerSettings,
  withoutSound,
} from '../model/timer-settings';

export const HISTORY_LIMIT = 10;

const DRAFT_KEY = 'sound-timer.draft.v1';
const HISTORY_KEY = 'sound-timer.history.v1';

export interface HistoryEntry {
  readonly id: string;
  readonly settings: TimerSettings;
  /** Epoch milliseconds. */
  readonly usedAt: number;
}

/** Stores the timer configuration being edited and the recently used ones. */
@Service()
export class TimerPresets {
  private readonly storage = inject(LocalStorage);

  private readonly _history = signal<readonly HistoryEntry[]>(
    parseList(this.storage.read(HISTORY_KEY), parseHistoryEntry),
  );
  readonly history = this._history.asReadonly();

  /** The setup form edits this directly, so changes are saved automatically. */
  readonly draft = signal<TimerSettings>(
    parseTimerSettings(this.storage.read(DRAFT_KEY)) ??
      this._history()[0]?.settings ??
      DEFAULT_TIMER_SETTINGS,
  );

  constructor() {
    effect(() => this.storage.write(DRAFT_KEY, this.draft()));
    effect(() => this.storage.write(HISTORY_KEY, this._history()));
  }

  /** Moves the settings to the top of the history; identical earlier entries are replaced. */
  recordUsage(settings: TimerSettings): void {
    this._history.update((entries) =>
      [
        { id: createId(), settings, usedAt: Date.now() },
        ...entries.filter((entry) => !sameTimerSettings(entry.settings, settings)),
      ].slice(0, HISTORY_LIMIT),
    );
  }

  /** Returns a function that undoes it. */
  removeFromHistory(id: string): () => void {
    const before = this._history();
    this._history.set(before.filter((entry) => entry.id !== id));
    return () => this._history.set(before);
  }

  load(settings: TimerSettings): void {
    this.draft.set(copyTimerSettings(settings));
  }

  /** Removes a deleted sound from every stored configuration. */
  forgetSound(soundId: string): void {
    this.draft.update((settings) => withoutSound(settings, soundId));
    this._history.update((entries) =>
      entries.map((entry) => ({ ...entry, settings: withoutSound(entry.settings, soundId) })),
    );
  }
}

function parseHistoryEntry(value: unknown): HistoryEntry | undefined {
  const record = asRecord(value);
  const settings = parseTimerSettings(record?.['settings']);
  return record &&
    settings &&
    typeof record['id'] === 'string' &&
    typeof record['usedAt'] === 'number'
    ? { id: record['id'], settings, usedAt: record['usedAt'] }
    : undefined;
}
