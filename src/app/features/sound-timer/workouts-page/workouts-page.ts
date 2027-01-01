import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Workout, exampleWorkout } from '../model/workout';
import { summarizeWorkout } from '../model/timer-summary';
import { TimerStarter } from '../services/timer-starter';
import { Workouts } from '../services/workouts';
import { workoutSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Start page for workouts: trainings made of several timers and breaks. */
@Component({
  selector: 'app-workouts-page',
  imports: [Icon, PageHeader, RouterLink, WorkoutTimeline],
  template: `
    <app-page-header [heading]="t().workouts.heading">
      <a class="icon-button" routerLink="/import" [attr.aria-label]="t().common.receive">
        <app-icon name="qr-scan" />
      </a>
    </app-page-header>

    <main class="page">
      @if (items().length > 0) {
        <ul class="list" role="list">
          @for (item of items(); track item.workout.id) {
            <li class="entry">
              <a class="entry-main" [routerLink]="['/workouts', item.workout.id]">
                <span class="entry-title">{{ item.workout.name }}</span>
                @if (item.workout.description) {
                  <span class="entry-text">{{ item.workout.description }}</span>
                }
                <span class="entry-meta">{{ item.summary }}</span>
                <app-workout-timeline [segments]="item.segments" />
              </a>
              @if (item.workout.steps.length > 0) {
                <button
                  type="button"
                  class="entry-play"
                  [attr.aria-label]="t().common.start(item.workout.name)"
                  (click)="starter.startWorkout(item.workout)"
                >
                  <app-icon name="play" />
                </button>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="intro">{{ t().workouts.intro }}</p>
      }

      <button type="button" class="button button--primary" (click)="create()">
        <app-icon name="add" />
        {{ t().workouts.create }}
      </button>
      @if (items().length === 0) {
        <button type="button" class="button button--secondary" (click)="openExample()">
          {{ t().workouts.example }}
        </button>
      }
    </main>
  `,
  styles: `
    .intro {
      margin-bottom: 0.5rem;
      font-size: 1.0625rem;
    }
  `,
})
export class WorkoutsPage {
  private readonly workouts = inject(Workouts);
  private readonly router = inject(Router);
  protected readonly starter = inject(TimerStarter);
  protected readonly t = inject(I18n).t;

  protected readonly items = computed(() =>
    this.workouts.all().map((workout) => ({
      workout,
      summary: summarizeWorkout(workout, this.t()),
      segments: workoutSegments(workout),
    })),
  );

  protected create(): void {
    this.open(this.workouts.create(this.t().workouts.defaultName));
  }

  protected openExample(): void {
    const workout = exampleWorkout(this.t().workouts.exampleTitles);
    this.workouts.add(workout);
    this.open(workout);
  }

  private open(workout: Workout): void {
    void this.router.navigate(['/workouts', workout.id]);
  }
}
