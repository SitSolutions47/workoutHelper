import { Service, inject, signal } from '@angular/core';
import { LocalStorage } from '../storage/local-storage';

export const VOLUME_STORAGE_KEY = 'volume';

/** In percent. Above 100 sounds get denser and louder, at the cost of some fidelity. */
export const VOLUME_LIMITS = { min: 10, max: 200, step: 10 } as const;
export const DEFAULT_VOLUME = 100;

/** The app's own volume, on top of the device volume. */
@Service()
export class Volume {
  private readonly storage = inject(LocalStorage);
  private readonly _percent = signal(this.readStored());

  readonly percent = this._percent.asReadonly();

  setPercent(percent: number): void {
    this._percent.set(percent);
    this.storage.write(VOLUME_STORAGE_KEY, percent);
  }

  private readStored(): number {
    const stored = this.storage.read(VOLUME_STORAGE_KEY);
    return typeof stored === 'number' && Number.isFinite(stored)
      ? Math.min(VOLUME_LIMITS.max, Math.max(VOLUME_LIMITS.min, stored))
      : DEFAULT_VOLUME;
  }
}
