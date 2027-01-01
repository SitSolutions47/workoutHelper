import { Service, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { LocalStorage } from '../../../core/storage/local-storage';
import { focusTemplates } from '../model/workout-templates';
import { Workouts } from './workouts';

export const STARTER_WORKOUTS_KEY = 'sound-timer.starter-workouts.v1';

/** Puts a group of ready-made workouts into the user's list, so it isn't empty at first. */
@Service()
export class StarterWorkouts {
  private readonly storage = inject(LocalStorage);
  private readonly workouts = inject(Workouts);
  private readonly t = inject(I18n).t;

  /** Only adds them once: whoever changes or deletes them doesn't want them back. */
  addOnce(): void {
    if (this.storage.read(STARTER_WORKOUTS_KEY) === true) {
      return;
    }
    this.workouts.addProvided(this.t().templates.groupName, focusTemplates(this.t()));
    this.storage.write(STARTER_WORKOUTS_KEY, true);
  }
}
