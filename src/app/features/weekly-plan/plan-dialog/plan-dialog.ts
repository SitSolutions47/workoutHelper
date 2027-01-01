import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { FormField, FormRoot, form, maxLength, validate } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { Favorites } from '../../sound-timer/services/favorites';
import { Workouts } from '../../sound-timer/services/workouts';
import { PLAN_LIMITS, PlanItem, PlanKind, isTime } from '../model/plan-item';
import { WeeklyPlan } from '../services/weekly-plan';

interface PlanModel {
  day: number;
  /** E.g. `workout:<id>`, see {@link targetKey}. */
  target: string;
  title: string;
  time: string;
}

const OTHER = 'other:';

/** Modal to plan a training, or to change or remove a planned one. */
@Component({
  selector: 'app-plan-dialog',
  imports: [FormField, FormRoot, Icon, SelectField],
  template: `
    <dialog #dialog class="dialog" aria-labelledby="plan-dialog-title">
      <form class="dialog-body" [formRoot]="planForm">
        <h2 id="plan-dialog-title" class="section-heading">
          {{ edited() ? t().plan.editTitle : t().plan.addTitle }}
        </h2>
        <app-select-field
          [stacked]="true"
          [formField]="planForm.target"
          [label]="t().plan.training"
          [options]="targets()"
        />
        @if (isOther()) {
          <label class="field">
            <span>{{ t().plan.titleLabel }}</span>
            <input
              class="text-input"
              type="text"
              autocomplete="off"
              enterkeyhint="done"
              [placeholder]="t().plan.titlePlaceholder"
              [formField]="planForm.title"
              [attr.aria-invalid]="showError()"
              [attr.aria-describedby]="showError() ? 'plan-title-error' : null"
            />
          </label>
          @if (showError()) {
            <p id="plan-title-error" class="error-text">{{ t().plan.titleRequired }}</p>
          }
        }
        <app-select-field
          [stacked]="true"
          [formField]="planForm.day"
          [label]="t().plan.day"
          [options]="days()"
        />
        <label class="field">
          <span>{{ t().plan.time }}</span>
          <input class="text-input" type="time" [formField]="planForm.time" />
        </label>
        <div class="dialog-actions">
          @if (edited()) {
            <button type="button" class="text-button text-button--danger remove" (click)="remove()">
              <app-icon name="delete" />
              {{ t().common.delete }}
            </button>
          }
          <button type="button" class="button button--secondary" (click)="close()">
            {{ t().common.cancel }}
          </button>
          <button type="submit" class="button button--primary">{{ t().common.save }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .remove {
      margin-right: auto;
      padding-inline: 0;
    }
  `,
})
export class PlanDialog {
  /** Emits the day something was planned for. */
  readonly saved = output<number>();

  private readonly plan = inject(WeeklyPlan);
  private readonly workouts = inject(Workouts);
  private readonly favorites = inject(Favorites);
  private readonly toaster = inject(Toaster);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly edited = signal<PlanItem | undefined>(undefined);
  private readonly model = signal<PlanModel>({ day: 0, target: OTHER, title: '', time: '' });
  protected readonly planForm = form(
    this.model,
    (path) => {
      maxLength(path.title, PLAN_LIMITS.title);
      validate(path.title, ({ value, valueOf }) =>
        valueOf(path.target) === OTHER && value().trim() === '' ? { kind: 'required' } : undefined,
      );
    },
    {
      submission: {
        action: async (field) => {
          this.save(field().value());
          this.close();
        },
      },
    },
  );
  protected readonly isOther = computed(() => this.model().target === OTHER);
  protected readonly showError = computed(
    () => this.planForm.title().touched() && this.planForm.title().invalid(),
  );

  protected readonly targets = computed<SelectOption<string>[]>(() => {
    const t = this.t();
    const options = (
      kind: PlanKind,
      group: string,
      items: readonly { id: string; name: string }[],
    ) => items.map(({ id, name }) => ({ value: `${kind}:${id}`, label: name, group }));
    return [
      ...options('workout', t.nav.workouts, this.workouts.all()),
      ...options('timer', t.presets.favorites, this.favorites.all()),
      { value: OTHER, label: t.plan.other, group: t.plan.otherGroup },
    ];
  });
  protected readonly days = computed<SelectOption<number>[]>(() =>
    this.t().plan.days.map((label, value) => ({ value, label })),
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  add(day: number): void {
    this.open(undefined, { day, target: this.targets()[0].value, title: '', time: '' });
  }

  edit(item: PlanItem): void {
    const target = `${item.kind}:${item.targetId ?? ''}`;
    // What was deleted meanwhile lives on as a name.
    const exists = this.targets().some((option) => option.value === target);
    this.open(item, {
      day: item.day,
      target: exists ? target : OTHER,
      title: item.title,
      time: item.time,
    });
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected remove(): void {
    const item = this.edited();
    if (item) {
      const { title } = this.plan.describe(item);
      const undo = this.plan.remove(item.id);
      this.close();
      this.toaster.show({
        message: this.t().plan.removed(title),
        action: { label: this.t().common.undo, run: undo },
        focusAction: true,
      });
    }
  }

  private open(item: PlanItem | undefined, model: PlanModel): void {
    this.edited.set(item);
    this.planForm().reset(model);
    this.dialog().nativeElement.showModal();
  }

  private save({ day, target, title, time }: PlanModel): void {
    const separator = target.indexOf(':');
    const targetId = target.slice(separator + 1);
    const name = this.targets().find((option) => option.value === target)?.label;
    const item: Omit<PlanItem, 'id'> = {
      day,
      kind: target.slice(0, separator) as PlanKind,
      ...(targetId && { targetId }),
      title: target === OTHER ? title.trim() : (name ?? ''),
      time: isTime(time) ? time : '',
    };
    const edited = this.edited();
    if (edited) {
      this.plan.update(edited.id, item);
    } else {
      this.plan.add(item);
    }
    this.saved.emit(day);
  }
}
