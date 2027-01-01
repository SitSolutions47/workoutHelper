import { Service, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TimerSettings } from '../model/timer-settings';
import { Workout } from '../model/workout';
import { TimerPresets } from './timer-presets';
import { TimerSession } from './timer-session';

/**
 * Starts a timer or workout and opens the run screen. Call this directly from a tap handler:
 * browsers only allow audio that was unlocked by a tap.
 */
@Service()
export class TimerStarter {
  private readonly presets = inject(TimerPresets);
  private readonly session = inject(TimerSession);
  private readonly router = inject(Router);

  /** `name` is the favorite's name, if it was started from one. */
  startTimer(settings: TimerSettings, name?: string): void {
    this.presets.recordUsage(settings);
    void this.session.start({ kind: 'timer', settings, name });
    void this.router.navigateByUrl('/timer/run');
  }

  startWorkout(workout: Workout): void {
    if (workout.steps.length > 0) {
      void this.session.start({ kind: 'workout', workout });
      void this.router.navigateByUrl('/timer/run');
    }
  }
}
