import { Service, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../model/timer-settings';
import { Workout } from '../model/workout';
import { Favorites } from './favorites';
import { TimerPresets } from './timer-presets';
import { TimerSession } from './timer-session';

/**
 * Starts a timer or workout and opens the run screen. Call this directly from a tap handler, or
 * once a tap has unlocked the audio, as for voice control: browsers don't allow it otherwise.
 */
@Service()
export class TimerStarter {
  private readonly presets = inject(TimerPresets);
  private readonly favorites = inject(Favorites);
  private readonly session = inject(TimerSession);
  private readonly router = inject(Router);

  /** `name` is the favorite's name, if it was started from one. */
  startTimer(settings: TimerSettings, name?: string): void {
    this.presets.recordUsage(settings);
    void this.session.start({ kind: 'timer', settings, name });
    void this.router.navigateByUrl('/timer/run');
  }

  /**
   * Runs the last used timer without opening the run screen, for a start from the app icon. There
   * was no tap inside the app then, so the timer waits for one if the browser demands it.
   */
  prepareLastTimer(): void {
    void this.session.start({ kind: 'timer', ...this.lastTimer() }, { fromTap: false });
  }

  /** The last used timer, or the default one; `name` is its favorite's name. */
  lastTimer(): { readonly settings: TimerSettings; readonly name: string | undefined } {
    const settings = this.presets.history()[0]?.settings ?? DEFAULT_TIMER_SETTINGS;
    return { settings, name: this.favorites.findBySettings(settings)?.name };
  }

  startWorkout(workout: Workout): void {
    if (workout.steps.length > 0) {
      void this.session.start({ kind: 'workout', workout });
      void this.router.navigateByUrl('/timer/run');
    }
  }
}
