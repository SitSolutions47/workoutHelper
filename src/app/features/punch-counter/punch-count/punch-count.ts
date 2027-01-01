import { Component, computed, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { pace } from '../model/punches';
import { TrainingPunches } from '../services/training-punches';

/** Pace is only meaningful after some seconds. */
const MIN_PACE_SECONDS = 10;

/** The hits of the current round on the run screen, or why there aren't any. */
@Component({
  selector: 'app-punch-count',
  template: `
    @if (punches.problem(); as problem) {
      <p>{{ t().punches.problems[problem] }}</p>
    } @else {
      <p class="count">{{ count() }}</p>
      <p>{{ perMinute() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
      font-variant-numeric: tabular-nums;
    }
    .count {
      font-weight: 700;
    }
  `,
})
export class PunchCount {
  protected readonly punches = inject(TrainingPunches);
  protected readonly t = inject(I18n).t;

  protected readonly count = computed(() => {
    const count = this.punches.current()?.count ?? 0;
    return `${count} ${this.t().punches.hits(count)}`;
  });
  protected readonly perMinute = computed(() => {
    const current = this.punches.current();
    return current && current.seconds >= MIN_PACE_SECONDS
      ? this.t().punches.perMinute(pace([current]))
      : '';
  });
}
