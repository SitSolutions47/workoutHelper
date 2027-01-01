import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { ReactionSession, averageTime } from '../model/reaction-session';

const SHOWN_SESSIONS = 20;
/** In the units of the drawing. */
const WIDTH = 320;
const HEIGHT = 96;
const MARGIN = 8;
/** Smaller differences would look like big jumps otherwise, in milliseconds. */
const MIN_RANGE = 60;

/** The average reaction time of the last tests as a line. Lower is better. */
@Component({
  selector: 'app-reaction-trend',
  template: `
    <div class="frame" aria-hidden="true">
      <div class="scale">
        <span>{{ t().reaction.time(chart().slowest) }}</span>
        <span>{{ t().reaction.time(chart().fastest) }}</span>
      </div>
      <svg [attr.viewBox]="viewBox" focusable="false">
        <line class="grid" x1="0" [attr.x2]="width" [attr.y1]="top" [attr.y2]="top" />
        <line class="grid" x1="0" [attr.x2]="width" [attr.y1]="bottom" [attr.y2]="bottom" />
        <polyline class="line" [attr.points]="chart().line" />
        @for (point of chart().points; track $index) {
          <circle class="point" r="4" [attr.cx]="point.x" [attr.cy]="point.y" />
        }
      </svg>
    </div>
  `,
  styles: `
    .frame {
      display: flex;
      gap: 0.5rem;
    }
    .scale {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      font-variant-numeric: tabular-nums;
      text-align: right;
      white-space: nowrap;
    }
    svg {
      flex: 1;
      min-width: 0;
      overflow: visible;
    }
    .grid {
      stroke: var(--color-border);
    }
    .line {
      fill: none;
      stroke: var(--color-accent);
      stroke-width: 2;
      stroke-linejoin: round;
    }
    .point {
      fill: var(--color-accent);
      stroke: var(--color-surface);
      stroke-width: 2;
    }
  `,
})
export class ReactionTrend {
  /** Oldest first. */
  readonly sessions = input.required<readonly ReactionSession[]>();

  protected readonly t = inject(I18n).t;
  protected readonly width = WIDTH;
  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly top = MARGIN;
  protected readonly bottom = HEIGHT - MARGIN;

  protected readonly chart = computed(() => {
    const averages = this.sessions().slice(-SHOWN_SESSIONS).map(averageTime);
    const fastest = Math.min(...averages);
    const slowest = Math.max(fastest + MIN_RANGE, ...averages);
    const step = (WIDTH - 2 * MARGIN) / Math.max(1, averages.length - 1);
    const points = averages.map((time, i) => ({
      x: MARGIN + i * step,
      y: this.bottom - ((time - fastest) / (slowest - fastest)) * (this.bottom - this.top),
    }));
    return { fastest, slowest, points, line: points.map(({ x, y }) => `${x},${y}`).join(' ') };
  });
}
