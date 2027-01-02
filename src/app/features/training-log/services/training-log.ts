import { Service, computed, inject, signal } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { LocalStorage } from '../../../core/storage/local-storage';
import { parseList } from '../../../core/storage/parse';
import { StorageProtection } from '../../../core/storage/storage-protection';
import { LogEntry, parseLogEntry } from '../model/log-entry';

export const LOG_KEY = 'training-log.v1';

/** Shorter ones are trying out a timer, not training. */
const MIN_RECORDED_SECONDS = 30;

/** Stores what was trained and when. Every change is saved right away. */
@Service()
export class TrainingLog {
  private readonly storage = inject(LocalStorage);
  private readonly protection = inject(StorageProtection);

  private readonly _entries = signal<readonly LogEntry[]>(
    parseList(this.storage.read(LOG_KEY), parseLogEntry),
  );
  readonly entries = this._entries.asReadonly();

  /** Detail labels used before, most recent first, to suggest them again. */
  readonly detailLabels = computed(() => [
    ...new Set(
      this._entries().flatMap((entry) =>
        entry.details.map((detail) => detail.label.trim()).filter((label) => label !== ''),
      ),
    ),
  ]);

  /** Names of exercises done before, most recent first. */
  readonly exerciseNames = computed(() => [
    ...new Set(
      this._entries().flatMap((entry) =>
        (entry.exercises ?? []).map(({ name }) => name).filter((name) => name !== ''),
      ),
    ),
  ]);

  find(id: string): LogEntry | undefined {
    return this._entries().find((entry) => entry.id === id);
  }

  /** Adds a finished or stopped training, unless it was too short to count. */
  record(
    training: Pick<
      LogEntry,
      'startedAt' | 'source' | 'title' | 'seconds' | 'rounds' | 'plannedRounds' | 'punches'
    >,
  ): LogEntry | undefined {
    if (training.seconds < MIN_RECORDED_SECONDS) {
      return undefined;
    }
    return this.add({
      ...training,
      seconds: Math.round(training.seconds),
      note: '',
      details: [],
    });
  }

  add(entry: Omit<LogEntry, 'id'>): LogEntry {
    const added: LogEntry = { ...entry, id: createId() };
    this.change((entries) => [added, ...entries]);
    this.protection.request();
    return added;
  }

  update(id: string, changes: Partial<Omit<LogEntry, 'id'>>): void {
    this.change((entries) =>
      entries.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)),
    );
  }

  remove(id: string): void {
    this.change((entries) => entries.filter((entry) => entry.id !== id));
  }

  restore(entry: LogEntry): void {
    this.change((entries) => [entry, ...entries]);
  }

  /** Saves right away: the app may be closed the moment something was logged. */
  private change(change: (entries: readonly LogEntry[]) => readonly LogEntry[]): void {
    this._entries.update(change);
    this.storage.write(LOG_KEY, this._entries());
  }
}
