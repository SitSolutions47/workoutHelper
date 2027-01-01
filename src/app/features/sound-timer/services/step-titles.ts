import { Service, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { settingsTitle } from '../model/timer-summary';
import { WorkoutStep } from '../model/workout';
import { SoundLibrary } from './sound-library';

/** Names the parts of a workout, also the ones the user didn't give a title. */
@Service()
export class StepTitles {
  private readonly library = inject(SoundLibrary);
  private readonly i18n = inject(I18n);

  /** The user's title, else what is announced (e.g. "Warm-up"), else a description. */
  of(step: WorkoutStep): string {
    const title = step.title.trim();
    if (title !== '') {
      return title;
    }
    const sound = this.library.find(step.announcement);
    // Signal tones and commands say nothing about what the part is.
    if (sound && ['sections', 'breaks', 'exercises'].includes(sound.category)) {
      return this.library.label(sound);
    }
    return step.kind === 'timer'
      ? settingsTitle(step.settings, this.i18n.t())
      : this.i18n.t().workouts.breakTitle;
  }
}
