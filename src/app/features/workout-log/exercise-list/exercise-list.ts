import { Component, computed, inject, input, output, viewChild } from '@angular/core';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { NameDialog } from '../../../shared/name-dialog/name-dialog';
import { OptionsMenu } from '../../../shared/options-menu/options-menu';
import { describeTotals, describeValues, exerciseLabel, setLabel } from '../model/describe-set';
import { LoggedExercise, LoggedSet, SET_LIMITS, timeSets } from '../model/logged-exercise';
import { SetDialog } from '../set-dialog/set-dialog';

/** Shows the exercises and sets of a workout. All of them can be changed. */
@Component({
  selector: 'app-exercise-list',
  imports: [Icon, NameDialog, OptionsMenu, SetDialog],
  template: `
    <section class="card" aria-labelledby="exercises-heading">
      <h2 id="exercises-heading" class="section-heading" tabindex="-1">
        {{ t().workoutLog.exercisesHeading }}
      </h2>
      <p class="hint totals">{{ totals() }}</p>

      @for (exercise of items(); track exercise.position) {
        <div class="exercise">
          <div class="header">
            <h3 class="name">{{ exercise.label }}</h3>
            <button
              type="button"
              class="icon-button"
              aria-haspopup="dialog"
              [attr.aria-label]="t().workoutLog.options(exercise.label)"
              (click)="openMenu(exercise.position, exercise.label)"
            >
              <app-icon name="more" />
            </button>
          </div>
          @if (exercise.note) {
            <p class="note">{{ exercise.note }}</p>
          }
          <ol class="sets" role="list">
            @for (set of exercise.sets; track $index) {
              <li>
                <button
                  type="button"
                  class="set"
                  aria-haspopup="dialog"
                  (click)="editSet(exercise.position, $index)"
                >
                  <span class="label">{{ set.label }}</span>
                  <span class="values" [class.values--missing]="!set.values">
                    {{ set.values || t().workoutLog.noValues }}
                  </span>
                  @if (set.facts) {
                    <span class="facts">{{ set.facts }}</span>
                  }
                  @if (set.note) {
                    <span class="facts">{{ set.note }}</span>
                  }
                </button>
              </li>
            }
          </ol>
        </div>
      }
    </section>

    <app-options-menu />
    <app-name-dialog [maxLength]="nameLimit" (saved)="onNamed($event)" />
    <app-set-dialog />
  `,
  styles: `
    .totals {
      margin-top: 0.25rem;
      font-variant-numeric: tabular-nums;
    }
    .exercise {
      margin-top: 0.75rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--color-border);
    }
    .header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .header .icon-button {
      margin-right: -0.75rem;
    }
    .name {
      flex: 1;
      min-width: 0;
      font-size: 1.125rem;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .note {
      color: var(--color-text-muted);
      overflow-wrap: anywhere;
    }
    .sets {
      container-type: inline-size;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .set {
      display: grid;
      grid-template-columns: minmax(7.5rem, auto) minmax(0, 1fr);
      gap: 0 0.75rem;
      width: calc(100% + 1rem);
      min-height: 3rem;
      align-content: center;
      margin: 0 -0.5rem;
      padding: 0.375rem 0.5rem;
      border: 0;
      border-radius: var(--radius-small);
      background: transparent;
      font-variant-numeric: tabular-nums;
      text-align: left;

      &:active {
        background: var(--color-surface-muted);
      }
    }
    @media (hover: hover) {
      .set:hover {
        background: var(--color-surface-muted);
      }
    }
    .values {
      min-width: 0;
      font-weight: 700;
    }
    .values--missing {
      color: var(--color-accent);
      font-weight: 600;
    }
    .facts {
      grid-column: 2;
      min-width: 0;
      color: var(--color-text-muted);
      font-size: 0.9375rem;
      overflow-wrap: anywhere;
    }
    /* With large text, there is no room for two columns. */
    @container (width < 15rem) {
      .set {
        grid-template-columns: minmax(0, 1fr);
      }
      .facts {
        grid-column: 1;
      }
    }
  `,
})
export class ExerciseList {
  readonly exercises = input.required<readonly LoggedExercise[]>();
  /** While a workout is going on, what is done right now is on top. */
  readonly newestFirst = input(false);
  readonly changed = output<readonly LoggedExercise[]>();

  private readonly toaster = inject(Toaster);
  protected readonly t = inject(I18n).t;
  protected readonly nameLimit = SET_LIMITS.exerciseName;

  protected readonly totals = computed(() => describeTotals(this.exercises(), this.t()));
  protected readonly items = computed(() => {
    const t = this.t();
    const timings = timeSets(this.exercises());
    const items = this.exercises().map((exercise, position) => ({
      position,
      label: exerciseLabel(exercise, position, t),
      note: exercise.note,
      sets: exercise.sets.map((set, index) => {
        const { seconds, restSeconds } = timings.get(set) ?? {};
        const isOngoing = set.from !== undefined && set.to === undefined;
        return {
          label: setLabel(exercise.sets, index, t),
          values: describeValues(set, t),
          note: set.note ?? '',
          facts: [
            isOngoing ? t.workoutLog.ongoing : '',
            seconds ? t.workoutLog.took(formatClock(seconds)) : '',
            restSeconds ? t.workoutLog.restAfter(formatClock(restSeconds)) : '',
          ]
            .filter((part) => part !== '')
            .join(' · '),
        };
      }),
    }));
    return this.newestFirst() ? items.reverse() : items;
  });

  private readonly menu = viewChild.required(OptionsMenu);
  private readonly nameDialog = viewChild.required(NameDialog);
  private readonly setDialog = viewChild.required(SetDialog);
  protected onNamed: (name: string) => void = () => undefined;

  protected openMenu(position: number, label: string): void {
    const t = this.t().workoutLog;
    this.menu().open(label, [
      { icon: 'add', label: t.addSet, run: () => this.addSet(position) },
      { icon: 'edit', label: t.renameExercise, run: () => this.rename(position) },
      {
        icon: 'delete',
        label: t.deleteExercise,
        isDanger: true,
        run: () => this.removeExercise(position, label),
      },
    ]);
  }

  protected editSet(position: number, index: number): void {
    const sets = this.exercises()[position].sets;
    this.setDialog().open({
      title: setLabel(sets, index, this.t()),
      set: sets[index],
      save: (set) =>
        this.changeSets(position, (all) => all.map((old, i) => (i === index ? set : old))),
      remove: () => this.removeSet(position, index, sets[index]),
    });
  }

  private addSet(position: number): void {
    const last = this.exercises()[position].sets.at(-1);
    const { kind = 'work', reps, weight, unit } = last ?? {};
    this.setDialog().open({
      title: this.t().workoutLog.addSet,
      set: { kind, reps, weight, unit },
      save: (set) => this.changeSets(position, (sets) => [...sets, set]),
    });
  }

  private removeSet(position: number, index: number, set: LoggedSet): void {
    this.changeSets(position, (sets) => sets.filter((_, i) => i !== index));
    this.offerUndo(this.t().workoutLog.setDeleted, () =>
      this.changeSets(position, (sets) => [...sets.slice(0, index), set, ...sets.slice(index)]),
    );
  }

  private rename(position: number): void {
    const t = this.t().workoutLog;
    this.onNamed = (name) => this.change(position, (exercise) => ({ ...exercise, name }));
    this.nameDialog().open({
      title: t.renameExercise,
      label: t.exerciseName,
      required: t.exerciseNameRequired,
      name: this.exercises()[position].name,
    });
  }

  private removeExercise(position: number, label: string): void {
    const exercise = this.exercises()[position];
    this.changed.emit(this.exercises().filter((_, index) => index !== position));
    this.offerUndo(this.t().workoutLog.exerciseDeleted(label), () => {
      const all = this.exercises();
      this.changed.emit([...all.slice(0, position), exercise, ...all.slice(position)]);
    });
  }

  private changeSets(
    position: number,
    change: (sets: readonly LoggedSet[]) => readonly LoggedSet[],
  ): void {
    this.change(position, (exercise) => ({ ...exercise, sets: change(exercise.sets) }));
  }

  private change(position: number, change: (exercise: LoggedExercise) => LoggedExercise): void {
    this.changed.emit(
      this.exercises().map((exercise, index) => (index === position ? change(exercise) : exercise)),
    );
  }

  private offerUndo(message: string, undo: () => void): void {
    this.toaster.show({
      message,
      action: { label: this.t().common.undo, run: undo },
      focusAction: true,
    });
  }
}
