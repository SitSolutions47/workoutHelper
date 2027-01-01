import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { TimelineSegment } from './timeline-segments';

/**
 * Proportional strip of a timer's or workout's phases, so its structure is visible at a glance.
 * Purely visual: pass a `label` unless the same information is already next to it as text.
 */
@Component({
  selector: 'app-workout-timeline',
  template: `
    <div class="bar">
      @for (segment of segments(); track $index) {
        <span
          class="segment segment--{{ segment.kind }}"
          [class.segment--split]="segment.parts > 1 && segment.parts <= maxVisibleParts"
          [class.segment--part]="segment.startsPart"
          [style.flex-grow]="segment.seconds"
          [style.--parts]="segment.parts"
        ></span>
      }
    </div>
    @if (legend()) {
      <div class="legend" aria-hidden="true">
        @for (kind of kinds(); track kind) {
          <span class="legend-item">
            <span class="dot segment--{{ kind }}"></span>
            {{ legendLabels()[kind] }}
          </span>
        }
      </div>
    }
  `,
  host: {
    '[attr.role]': "label() ? 'img' : null",
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': "label() ? null : 'true'",
    '[class.on-work]': 'onWorkColor()',
    '[class.large]': 'legend()',
  },
  styles: `
    :host {
      --prep: var(--phase-prep-bg);
      --work: var(--phase-work-bg);
      --rest: var(--phase-rest-bg);
      --line: var(--phase-work-fg);

      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    :host(.on-work) {
      --prep: color-mix(in srgb, var(--phase-work-fg) 30%, transparent);
      --work: var(--phase-work-fg);
      --rest: color-mix(in srgb, var(--phase-work-fg) 30%, transparent);
      --line: var(--phase-work-bg);
    }
    .bar {
      display: flex;
      gap: 2px;
      height: 0.5rem;
      overflow: hidden;
      border-radius: 0.1875rem;

      :host(.large) & {
        height: 1.75rem;
        border-radius: 0.375rem;
      }
    }
    .segment {
      flex-basis: 0;
      min-width: 2px;
    }
    .segment--part {
      margin-left: 4px;
    }
    .segment--prep {
      background-color: var(--prep);
    }
    .segment--work {
      background-color: var(--work);
    }
    .segment--rest {
      background-color: var(--rest);
    }
    // A thin line at the end of every interval part.
    .segment--split {
      background-image: linear-gradient(
        to left,
        color-mix(in srgb, var(--line) 70%, transparent) 2px,
        transparent 2px
      );
      background-size: calc(100% / var(--parts)) 100%;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1rem;
      color: var(--color-text-muted);
      font-size: 0.875rem;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
    }
    .dot {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 0.1875rem;
    }
  `,
})
export class WorkoutTimeline {
  readonly segments = input.required<readonly TimelineSegment[]>();
  readonly label = input<string>();
  /** Shows a larger strip with the meaning of the colors. */
  readonly legend = input(false);
  /** For a strip on a background in the work color. */
  readonly onWorkColor = input(false);

  private readonly t = inject(I18n).t;
  /** More interval lines than this would blur into stripes. */
  protected readonly maxVisibleParts = 20;

  protected readonly kinds = computed(() => [
    ...new Set(this.segments().map((segment) => segment.kind)),
  ]);

  protected readonly legendLabels = computed(() => {
    const t = this.t();
    return { prep: t.timer.prep, work: t.run.work, rest: t.timer.rest } as const;
  });
}
