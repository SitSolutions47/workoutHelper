import { Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Stepper } from '../../../shared/stepper/stepper';
import { DEFAULT_TIMER_SETTINGS, timerSettingsSchema } from '../model/timer-settings';
import {
  WORKOUT_LIMITS,
  WorkoutStep,
  adjustBreakAnnouncement,
  breakTimingSchema,
  copyStep,
  stepDuration,
  stepTextSchema,
} from '../model/workout';
import { StepTitles } from '../services/step-titles';
import { Workouts } from '../services/workouts';
import { SoundSelect } from '../sound-select/sound-select';
import { NO_SOUND } from '../sounds/sound-catalog';
import { TimerForm } from '../timer-form/timer-form';

/** Edits one timer or break of a workout. Changes are saved right away. */
@Component({
  selector: 'app-step-editor',
  imports: [FormField, Icon, PageHeader, RouterLink, SoundSelect, Stepper, TimerForm],
  templateUrl: './step-editor.html',
  styleUrl: './step-editor.scss',
})
export class StepEditor {
  /** Route parameters; the route makes sure the step exists. */
  readonly id = input.required<string>();
  readonly stepId = input.required<string>();

  private readonly workouts = inject(Workouts);
  private readonly stepTitles = inject(StepTitles);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);
  protected readonly t = inject(I18n).t;
  protected readonly limits = WORKOUT_LIMITS;
  protected readonly formatClock = formatClock;

  private readonly steps = computed(() => this.workouts.find(this.id())?.steps ?? []);
  protected readonly step = computed(() => this.steps().find((step) => step.id === this.stepId()));
  protected readonly isFull = computed(() => this.steps().length >= WORKOUT_LIMITS.steps);
  protected readonly heading = computed(() => {
    const step = this.step();
    return step ? this.stepTitles.of(step) : '';
  });
  /** What the step is called without a title. */
  protected readonly untitledName = computed(() => {
    const step = this.step();
    return step ? this.stepTitles.of({ ...step, title: '' }) : '';
  });
  protected readonly duration = computed(() => {
    const step = this.step();
    return formatClock(step ? stepDuration(step) : 0);
  });

  // Each form edits its own copy, which is filled once per step and written back on every change.
  private readonly text = linkedSignal(() => {
    const step = this.initialStep();
    return { title: step?.title ?? '', note: step?.note ?? '' };
  });
  protected readonly announcement = linkedSignal(
    () => this.initialStep()?.announcement ?? NO_SOUND,
  );
  private readonly timer = linkedSignal(() => {
    const step = this.initialStep();
    return step?.kind === 'timer' ? step.settings : DEFAULT_TIMER_SETTINGS;
  });
  private readonly timing = linkedSignal(() => {
    const step = this.initialStep();
    return step?.kind === 'break'
      ? { seconds: step.seconds, countdownSeconds: step.countdownSeconds }
      : { seconds: 60, countdownSeconds: 3 };
  });
  protected readonly textForm = form(this.text, stepTextSchema);
  protected readonly timerForm = form(this.timer, timerSettingsSchema);
  protected readonly timingForm = form(this.timing, breakTimingSchema);

  constructor() {
    effect(() => {
      const changes = { ...this.text(), announcement: this.announcement() };
      // Settings that don't work yet, e.g. an interval that doesn't fit, aren't saved.
      const settings = this.timerForm().valid() ? this.timer() : undefined;
      const timing = this.timing();
      untracked(() => {
        const step = this.step();
        if (step?.kind === 'timer') {
          this.save({ ...step, ...changes, settings: settings ?? step.settings });
        } else if (step) {
          this.save({ ...step, ...changes, ...timing });
        }
      });
    });
  }

  protected breakChanged(seconds: number): void {
    this.announcement.update((current) => adjustBreakAnnouncement(current, seconds));
  }

  protected duplicate(): void {
    const step = this.step();
    if (step) {
      const index = this.steps().indexOf(step) + 1;
      this.changeSteps((steps) => [
        ...steps.slice(0, index),
        copyStep(step),
        ...steps.slice(index),
      ]);
      void this.router
        .navigate(['/workouts', this.id()])
        .then(() =>
          this.toaster.show({ message: this.t().workouts.duplicated(this.nameOf(step)) }),
        );
    }
  }

  protected remove(): void {
    const step = this.step();
    if (!step) {
      return;
    }
    const workoutId = this.id();
    void this.router.navigate(['/workouts', workoutId]).then(() => {
      const before = this.workouts.find(workoutId)?.steps ?? [];
      const index = before.findIndex((other) => other.id === step.id);
      this.workouts.update(workoutId, { steps: before.filter((other) => other.id !== step.id) });
      this.toaster.show({
        message: this.t().workouts.deleted(this.nameOf(step)),
        action: {
          label: this.t().common.undo,
          run: () => {
            const steps = this.workouts.find(workoutId)?.steps ?? [];
            this.workouts.update(workoutId, {
              steps: [...steps.slice(0, index), step, ...steps.slice(index)],
            });
          },
        },
      });
    });
  }

  private initialStep(): WorkoutStep | undefined {
    const id = this.id();
    const stepId = this.stepId();
    return untracked(() => this.workouts.find(id)?.steps.find((step) => step.id === stepId));
  }

  private nameOf(step: WorkoutStep): string {
    return this.stepTitles.of(step);
  }

  private save(step: WorkoutStep): void {
    this.workouts.updateStep(this.id(), step);
  }

  private changeSteps(change: (steps: readonly WorkoutStep[]) => readonly WorkoutStep[]): void {
    this.workouts.update(this.id(), { steps: change(this.steps()) });
  }
}
