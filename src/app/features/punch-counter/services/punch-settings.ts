import { Service, effect, inject, signal } from '@angular/core';
import { LocalStorage } from '../../../core/storage/local-storage';
import { asNumber, asRecord } from '../../../core/storage/parse';
import { DEFAULT_SENSITIVITY, SENSITIVITY_LIMITS } from '../model/hit-detector';

const SETTINGS_KEY = 'punch-counter.v1';

/** Whether hits are counted during trainings, and how loud they have to be. */
@Service()
export class PunchSettings {
  private readonly storage = inject(LocalStorage);
  private readonly stored = asRecord(this.storage.read(SETTINGS_KEY)) ?? {};

  readonly isOn = signal(this.stored['isOn'] === true);
  readonly sensitivity = signal(
    asNumber(this.stored['sensitivity'], SENSITIVITY_LIMITS.min, SENSITIVITY_LIMITS.max) ??
      DEFAULT_SENSITIVITY,
  );

  constructor() {
    effect(() =>
      this.storage.write(SETTINGS_KEY, { isOn: this.isOn(), sensitivity: this.sensitivity() }),
    );
  }
}
