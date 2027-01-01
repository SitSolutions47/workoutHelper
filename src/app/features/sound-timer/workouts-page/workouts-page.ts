import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { SharedEntry } from '../../share/model/shared-item';
import { GroupedEntries } from '../grouped-entries/grouped-entries';
import { ListActions } from '../list-actions/list-actions';
import { Workout, exampleWorkout } from '../model/workout';
import { summarizeWorkout } from '../model/timer-summary';
import { TimerStarter } from '../services/timer-starter';
import { Workouts } from '../services/workouts';
import { workoutSegments } from '../workout-timeline/timeline-segments';

/** Start page for workouts: trainings made of several timers and breaks. */
@Component({
  selector: 'app-workouts-page',
  imports: [Icon, PageHeader, RouterLink, GroupedEntries, ListActions],
  template: `
    <app-page-header [heading]="t().workouts.heading">
      <a class="icon-button" routerLink="/import" [attr.aria-label]="t().common.receive">
        <app-icon name="qr-scan" />
      </a>
    </app-page-header>

    <main class="page">
      <app-list-actions
        #actions
        orderLink="/workouts/order"
        [list]="workouts"
        [toShared]="toShared"
      />
      <app-grouped-entries
        [list]="workouts"
        [actions]="actions"
        [describe]="describe()"
        [headingLevel]="2"
        (opened)="open($event)"
        (started)="starter.startWorkout($event)"
      />
      @if (isEmpty()) {
        <p class="intro">{{ t().workouts.intro }}</p>
      }

      <button type="button" class="button button--primary" (click)="create()">
        <app-icon name="add" />
        {{ t().workouts.create }}
      </button>
      @if (isEmpty()) {
        <button type="button" class="button button--secondary" (click)="openExample()">
          {{ t().workouts.example }}
        </button>
      } @else {
        <button type="button" class="button button--secondary" (click)="actions.createGroup()">
          <app-icon name="create-new-folder" />
          {{ t().presets.addGroup }}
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
  protected readonly workouts = inject(Workouts);
  private readonly router = inject(Router);
  protected readonly starter = inject(TimerStarter);
  protected readonly t = inject(I18n).t;

  protected readonly isEmpty = computed(
    () => this.workouts.all().length + this.workouts.groups().length === 0,
  );
  protected readonly describe = computed(() => {
    const t = this.t();
    return (workout: Workout) => ({
      summary: summarizeWorkout(workout, t),
      segments: workoutSegments(workout),
    });
  });

  protected readonly toShared = (workout: Workout): SharedEntry | undefined =>
    workout.steps.length > 0 ? { kind: 'workout', workout } : undefined;

  protected create(): void {
    this.open(this.workouts.create(this.t().workouts.defaultName));
  }

  protected openExample(): void {
    const workout = exampleWorkout(this.t().workouts.exampleTitles);
    this.workouts.add(workout);
    this.open(workout);
  }

  protected open(workout: Workout): void {
    void this.router.navigate(['/workouts', workout.id]);
  }
}
