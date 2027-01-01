import { Service } from '@angular/core';

const KEY_PREFIX = 'workout-helper.';

/**
 * JSON wrapper around `localStorage`. Storage can be unavailable (private mode, quota, disabled
 * cookies), so every access fails soft: reads return `undefined` and writes are dropped.
 * Callers must validate what they read, since stored data may come from an older app version.
 */
@Service()
export class LocalStorage {
  read(key: string): unknown {
    try {
      const raw = localStorage.getItem(KEY_PREFIX + key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  write(key: string, value: unknown): void {
    try {
      localStorage.setItem(KEY_PREFIX + key, JSON.stringify(value));
    } catch {
      // Persisting is best effort; the app keeps working with in-memory state.
    }
  }

  /** Everything the app has stored, by key. */
  readAll(): Record<string, unknown> {
    return Object.fromEntries(this.keys().map((key) => [key, this.read(key)]));
  }

  /** Replaces everything the app has stored. Throws and changes nothing when it doesn't fit. */
  replaceAll(values: Readonly<Record<string, unknown>>): void {
    const before = this.keys().map((key) => [key, localStorage.getItem(KEY_PREFIX + key)] as const);
    try {
      this.clear();
      for (const [key, value] of Object.entries(values)) {
        localStorage.setItem(KEY_PREFIX + key, JSON.stringify(value));
      }
    } catch (error) {
      this.clear();
      for (const [key, raw] of before) {
        localStorage.setItem(KEY_PREFIX + key, raw ?? 'null');
      }
      throw error;
    }
  }

  private clear(): void {
    for (const key of this.keys()) {
      localStorage.removeItem(KEY_PREFIX + key);
    }
  }

  private keys(): string[] {
    try {
      return Object.keys(localStorage)
        .filter((key) => key.startsWith(KEY_PREFIX))
        .map((key) => key.slice(KEY_PREFIX.length));
    } catch {
      return [];
    }
  }
}
