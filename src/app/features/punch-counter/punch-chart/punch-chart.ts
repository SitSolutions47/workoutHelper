import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { RoundPunches, pace, slowdown, totalPunches } from '../model/punches';

/** The hits of a training: the total, then each round as a bar with its count and pace. */
@Component({
  selector: 'app-punch-chart',
  template: `
    <p class="facts">{{ summary() }}</p>
    @if (rows().length > 1) {
      <ol class="rows" role="list">
        @for (row of rows(); track $index) {
          <li class="row">
            <span class="name">{{ row.name }}</span>
            <span class="track" aria-hidden="true">
              <span class="bar" [style.width.%]="row.share"></span>
            </span>
            <span class="value">{{ row.count }}</span>
            <span class="pace">{{ row.pace }}</span>
          </li>
        }
      </ol>
    }
    @if (trend(); as trend) {
      <p class="hint">{{ trend }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .facts {
      font-weight: 600;
    }
    .rows {
      display: grid;
      grid-template-columns: auto minmax(2rem, 1fr) auto auto;
      align-items: center;
      gap: 0.5rem 0.75rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-variant-numeric: tabular-nums;
    }
    .row {
      display: contents;
    }
    .bar {
      display: block;
      min-width: 2px;
      height: 0.875rem;
      border-radius: 0 4px 4px 0;
      background: var(--color-accent);
    }
    .value,
    .pace {
      text-align: right;
    }
    .value {
      font-weight: 700;
    }
    .pace {
      color: var(--color-text-muted);
      font-size: 0.9375rem;
    }
  `,
})
export class PunchChart {
  readonly rounds = input.required<readonly RoundPunches[]>();

  private readonly t = inject(I18n).t;

  protected readonly summary = computed(() => {
    const t = this.t().punches;
    const total = totalPunches(this.rounds());
    return [`${total} ${t.hits(total)}`, t.average(pace(this.rounds()))].join(' · ');
  });
  protected readonly rows = computed(() => {
    const t = this.t();
    const most = Math.max(1, ...this.rounds().map(({ count }) => count));
    return this.rounds().map((round, i) => ({
      name: t.punches.round(i + 1),
      count: round.count,
      pace: t.punches.perMinute(pace([round])),
      share: (round.count / most) * 100,
    }));
  });
  protected readonly trend = computed(() => {
    const percent = slowdown(this.rounds());
    return percent === undefined ? '' : this.t().punches.trend(percent);
  });
}
