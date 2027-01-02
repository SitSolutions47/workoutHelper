import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import {
  Component,
  DestroyRef,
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
import { LongPress } from '../../../shared/long-press/long-press';
import { MenuOption, OptionsMenu } from '../../../shared/options-menu/options-menu';
import { PageHeader } from '../../../shared/page-header/page-header';
import { RemoteControl } from '../../remote/services/remote-control';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { DetailsDialog } from '../details-dialog/details-dialog';
import { FavoritePicker } from '../favorite-picker/favorite-picker';
import { Favorite } from '../model/favorite';
import { moveElement } from '../model/group';
import { summarizeSettings } from '../model/timer-summary';
import {
  WORKOUT_LIMITS,
  TimerStep,
  WorkoutStep,
  copyStep,
  createBreakStep,
  createTimerStep,
  totalDuration,
} from '../model/workout';
import { Favorites } from '../services/favorites';
import { StepTitles } from '../services/step-titles';
import { TimerStarter } from '../services/timer-starter';
import { Workouts } from '../services/workouts';
import { timerSegments, workoutSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Puts together a workout from timers and breaks. Changes are saved right away. */
@Component({
  selector: 'app-workout-editor',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    DetailsDialog,
    FavoritePicker,
    FormField,
    Icon,
    LongPress,
    OptionsMenu,
    PageHeader,
    RouterLink,
    ShareDialog,
    WorkoutTimeline,
  ],
  templateUrl: './workout-editor.html',
  styleUrl: './workout-editor.scss',
})
export class WorkoutEditor {
  /** Route parameter; the route makes sure the workout exists. */
  readonly id = input.required<string>();

  private readonly workouts = inject(Workouts);
  protected readonly favorites = inject(Favorites);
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
  protected readonly hasFavorites = computed(() => this.favorites.all().length > 0);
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
  private readonly menu = viewChild.required(OptionsMenu);
  private readonly detailsDialog = viewChild.required(DetailsDialog);

  constructor() {
    inject(DestroyRef).onDestroy(inject(RemoteControl).connectStart(() => this.start()));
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

  protected openMenu(step: WorkoutStep, title: string): void {
    const t = this.t();
    const steps = this.workout()?.steps ?? [];
    const index = steps.findIndex(({ id }) => id === step.id);
    const options: (MenuOption | false)[] = [
      index > 0 && {
        icon: 'arrow-up',
        label: t.list.moveUp,
        run: () => this.move(step, title, index - 1),
      },
      index < steps.length - 1 && {
        icon: 'arrow-down',
        label: t.list.moveDown,
        run: () => this.move(step, title, index + 1),
      },
      !this.isFull() && {
        icon: 'copy',
        label: t.common.duplicate,
        run: () => this.insertStep(copyStep(step), index + 1),
      },
      step.kind === 'timer' && {
        icon: 'star-outline',
        label: t.list.addFavorite,
        run: () => this.saveFavorite(step, title),
      },
      {
        icon: 'delete',
        label: t.common.delete,
        isDanger: true,
        run: () => this.removeStep(step, title, index),
      },
    ];
    this.menu().open(
      title,
      options.filter((option) => option !== false),
    );
  }

  protected drop({ previousIndex, currentIndex }: CdkDragDrop<unknown>): void {
    const steps = this.workout()?.steps ?? [];
    this.workouts.update(this.id(), { steps: moveElement(steps, previousIndex, currentIndex) });
  }

  protected duplicate(): void {
    const workout = this.workout();
    if (workout) {
      const copy = this.workouts.duplicate(workout, this.t().workouts.copySuffix);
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

  private move(step: WorkoutStep, title: string, to: number): void {
    const steps = this.workout()?.steps ?? [];
    this.workouts.update(this.id(), { steps: moveElement(steps, steps.indexOf(step), to) });
    this.moveMessage.set(this.t().workouts.moved(title, to + 1, steps.length));
    // Moving the element drops the focus.
    afterNextRender(
      () =>
        this.element.nativeElement
          .querySelector<HTMLElement>(`[data-step="${CSS.escape(step.id)}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  private saveFavorite({ settings }: TimerStep, title: string): void {
    const t = this.t();
    this.detailsDialog().open({
      title: t.presets.saveTitle,
      initial: { name: this.favorites.freeName(title), description: '' },
      save: (details) => {
        this.favorites.create(settings, details);
        this.toaster.show({ message: t.timer.favoriteSaved(details.name) });
      },
    });
  }

  private removeStep(step: WorkoutStep, title: string, index: number): void {
    const steps = this.workout()?.steps ?? [];
    this.workouts.update(this.id(), { steps: steps.filter(({ id }) => id !== step.id) });
    this.toaster.show({
      message: this.t().workouts.deleted(title),
      action: { label: this.t().common.undo, run: () => this.insertStep(step, index) },
      focusAction: true,
    });
  }

  private addStep(step: WorkoutStep): WorkoutStep {
    this.insertStep(step, this.steps().length);
    return step;
  }

  private insertStep(step: WorkoutStep, index: number): void {
    const steps = this.workout()?.steps ?? [];
    this.workouts.update(this.id(), {
      steps: [...steps.slice(0, index), step, ...steps.slice(index)],
    });
  }

  private openStep(step: WorkoutStep): void {
    void this.router.navigate(['/workouts', this.id(), 'steps', step.id]);
  }
}
