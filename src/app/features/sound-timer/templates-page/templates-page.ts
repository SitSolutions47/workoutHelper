import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { summarizeWorkout } from '../model/timer-summary';
import { Workout, copyWorkout } from '../model/workout';
import { workoutTemplates } from '../model/workout-templates';
import { TimerStarter } from '../services/timer-starter';
import { Workouts } from '../services/workouts';
import { workoutSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Ready-made workouts, to start right away or to adapt. */
@Component({
  selector: 'app-templates-page',
  imports: [Icon, PageHeader, WorkoutTimeline],
  template: `
    <app-page-header [heading]="t().templates.heading" backLink="/workouts" />

    <main class="page">
      <p class="hint">{{ t().templates.hint }}</p>
      @for (template of templates(); track template.workout.id) {
        <section class="card template" [attr.aria-labelledby]="'template-' + $index">
          <h2 class="entry-title" [id]="'template-' + $index">{{ template.workout.name }}</h2>
          <p>{{ template.workout.description }}</p>
          <p class="entry-meta">{{ template.summary }}</p>
          <app-workout-timeline [segments]="template.segments" />
          <div class="button-row">
            <button
              type="button"
              class="button button--secondary"
              [attr.aria-label]="t().templates.adaptLabel(template.workout.name)"
              (click)="adapt(template.workout)"
            >
              <app-icon name="add" />
              {{ t().templates.adapt }}
            </button>
            <button
              type="button"
              class="button button--primary"
              [attr.aria-label]="t().templates.startLabel(template.workout.name)"
              (click)="starter.startWorkout(template.workout)"
            >
              <app-icon name="play" />
              {{ t().workouts.start }}
            </button>
          </div>
        </section>
      }
    </main>
  `,
  styles: `
    .template {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
  `,
})
export class TemplatesPage {
  private readonly workouts = inject(Workouts);
  private readonly router = inject(Router);
  protected readonly starter = inject(TimerStarter);
  protected readonly t = inject(I18n).t;

  protected readonly templates = computed(() =>
    workoutTemplates(this.t()).map((workout) => ({
      workout,
      summary: summarizeWorkout(workout, this.t()),
      segments: workoutSegments(workout),
    })),
  );

  /** Adds the workout to the user's own ones and opens it. */
  protected adapt(template: Workout): void {
    const workout = copyWorkout(template);
    this.workouts.add(workout);
    // Going back leads to the list, where the new workout is.
    void this.router.navigate(['/workouts', workout.id], { replaceUrl: true });
  }
}
