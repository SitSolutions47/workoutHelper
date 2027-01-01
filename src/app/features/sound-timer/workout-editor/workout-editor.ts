import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, validate } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { FavoritePicker } from '../favorite-picker/favorite-picker';
import { Favorite } from '../model/favorite';
import { summarizeSettings } from '../model/timer-summary';
import {
  WORKOUT_LIMITS,
  WorkoutStep,
  copyWorkout,
  createBreakStep,
  createTimerStep,
  moveStep,
  totalDuration,
} from '../model/workout';
import { StepTitles } from '../services/step-titles';
import { TimerPresets } from '../services/timer-presets';
import { TimerStarter } from '../services/timer-starter';
import { Workouts } from '../services/workouts';
import { timerSegments, workoutSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Puts together a workout from timers and breaks. Changes are saved right away. */
@Component({
  selector: 'app-workout-editor',
  imports: [FormField, RouterLink, Icon, PageHeader, FavoritePicker, ShareDialog, WorkoutTimeline],
  templateUrl: './workout-editor.html',
  styleUrl: './workout-editor.scss',
})
export class WorkoutEditor {
  /** Route parameter; the route makes sure the workout exists. */
  readonly id = input.required<string>();

  private readonly workouts = inject(Workouts);
  private readonly presets = inject(TimerPresets);
  private readonly starter = inject(TimerStarter);
  private readonly stepTitles = inject(StepTitles);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(I18n).t;
  protected readonly limits = WORKOUT_LIMITS;

  protected readonly workout = computed(() => this.workouts.find(this.id()));
  protected readonly steps = computed(() =>
    (this.workout()?.steps ?? []).map((step) => ({
      step,
      title: this.stepTitles.of(step),
      summary:
        step.kind === 'timer'
          ? summarizeSettings(step.settings, this.t())
          : formatClock(step.seconds),
      segments: step.kind === 'timer' ? timerSegments(step.settings) : undefined,
    })),
  );
  protected readonly isFull = computed(() => this.steps().length >= WORKOUT_LIMITS.steps);
  protected readonly hasFavorites = computed(() => this.presets.favorites().length > 0);
  protected readonly segments = computed(() => {
    const workout = this.workout();
    return workout ? workoutSegments(workout) : [];
  });
  protected readonly duration = computed(() => {
    const workout = this.workout();
    return formatClock(workout ? totalDuration(workout) : 0);
  });
  /** Tells screen readers where a moved part ended up. */
  protected readonly moveMessage = signal('');

  private readonly details = linkedSignal(() => {
    const workout = this.workouts.find(this.id());
    return { name: workout?.name ?? '', description: workout?.description ?? '' };
  });
  protected readonly detailsForm = form(this.details, (path) => {
    maxLength(path.name, WORKOUT_LIMITS.name);
    validate(path.name, ({ value }) => (value().trim() === '' ? { kind: 'required' } : undefined));
    maxLength(path.description, WORKOUT_LIMITS.description);
  });

  private readonly shareDialog = viewChild.required(ShareDialog);

  constructor() {
    effect(() => {
      const details = this.details();
      const workout = untracked(this.workout);
      // An empty name is shown as an error, and the last one is kept.
      if (
        details.name.trim() !== '' &&
        workout &&
        (workout.name !== details.name || workout.description !== details.description)
      ) {
        untracked(() => this.workouts.update(workout.id, details));
      }
    });
  }

  protected start(): void {
    const workout = this.workout();
    if (workout) {
      this.starter.startWorkout(workout);
    }
  }

  protected share(): void {
    const workout = this.workout();
    if (workout) {
      this.shareDialog().open({ kind: 'workout', workout });
    }
  }

  protected addTimer(): void {
    this.openStep(this.addStep(createTimerStep()));
  }

  protected addBreak(): void {
    this.openStep(this.addStep(createBreakStep()));
  }

  protected addFavorite(favorite: Favorite): void {
    this.addStep(createTimerStep(favorite.name, favorite.settings));
  }

  protected move(step: WorkoutStep, title: string, offset: 1 | -1): void {
    const steps = this.workout()?.steps ?? [];
    const from = steps.findIndex(({ id }) => id === step.id);
    const to = from + offset;
    this.workouts.update(this.id(), { steps: moveStep(steps, from, to) });
    this.moveMessage.set(this.t().workouts.moved(title, to + 1, steps.length));
    // Moving the element drops the focus. At either end, only the other button still works.
    afterNextRender(
      () => {
        const buttons = this.element.nativeElement.querySelectorAll<HTMLButtonElement>(
          `[data-step="${CSS.escape(step.id)}"]`,
        );
        const [up, down] = buttons;
        const preferred = offset < 0 ? up : down;
        (preferred.disabled ? (offset < 0 ? down : up) : preferred).focus();
      },
      { injector: this.injector },
    );
  }

  protected duplicate(): void {
    const workout = this.workout();
    if (workout) {
      const copy = copyWorkout(workout, this.t().workouts.copyName(workout.name));
      this.workouts.add(copy);
      void this.router
        .navigate(['/workouts'])
        .then(() => this.toaster.show({ message: this.t().workouts.duplicated(copy.name) }));
    }
  }

  protected remove(): void {
    const workout = this.workout();
    if (workout) {
      void this.router.navigate(['/workouts']).then(() => {
        const index = this.workouts.remove(workout.id);
        this.toaster.show({
          message: this.t().workouts.deleted(workout.name),
          action: {
            label: this.t().common.undo,
            run: () => this.workouts.add(workout, index),
          },
        });
      });
    }
  }

  private addStep(step: WorkoutStep): WorkoutStep {
    const steps = this.workout()?.steps ?? [];
    this.workouts.update(this.id(), { steps: [...steps, step] });
    return step;
  }

  private openStep(step: WorkoutStep): void {
    void this.router.navigate(['/workouts', this.id(), 'steps', step.id]);
  }
}
