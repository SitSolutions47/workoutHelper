import { Service, inject, signal } from '@angular/core';
import { LocalStorage } from '../storage/local-storage';

/** What sounds are used for: everything said during a training, and the bells that structure it. */
export const SOUND_CHANNELS = ['callouts', 'signals'] as const;

export type SoundChannel = (typeof SOUND_CHANNELS)[number];

export const VOLUME_STORAGE_KEYS: Readonly<Record<SoundChannel, string>> = {
  callouts: 'volume.callouts',
  signals: 'volume.signals',
};
/** From when there was one volume for everything. */
const SHARED_VOLUME_KEY = 'volume';

/** In percent. Above 100 sounds get denser and louder, at the cost of some fidelity. */
export const VOLUME_LIMITS = { min: 10, max: 200, step: 10 } as const;
export const DEFAULT_VOLUME = 100;

/** The app's own volumes, on top of the device volume. */
@Service()
export class Volume {
  private readonly storage = inject(LocalStorage);
  private readonly volumes = {
    callouts: signal(this.readStored('callouts')),
    signals: signal(this.readStored('signals')),
  };

  percent(channel: SoundChannel): number {
    return this.volumes[channel]();
  }

  setPercent(channel: SoundChannel, percent: number): void {
    this.volumes[channel].set(percent);
    this.storage.write(VOLUME_STORAGE_KEYS[channel], percent);
  }

  private readStored(channel: SoundChannel): number {
    const stored =
      this.storage.read(VOLUME_STORAGE_KEYS[channel]) ?? this.storage.read(SHARED_VOLUME_KEY);
    return typeof stored === 'number' && Number.isFinite(stored)
      ? Math.min(VOLUME_LIMITS.max, Math.max(VOLUME_LIMITS.min, stored))
      : DEFAULT_VOLUME;
  }
}
