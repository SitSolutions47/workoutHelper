import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormField, FormRoot, form, maxLength, validate } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import {
  LoggedSet,
  SET_KINDS,
  SET_LIMITS,
  SetKind,
  WEIGHT_UNITS,
  WeightUnit,
} from '../model/logged-exercise';
import { SetForm, TypedKey, fromSetForm, readField, toSetForm } from '../model/set-form';

interface SetRequest {
  readonly title: string;
  readonly set: LoggedSet;
  readonly save: (set: LoggedSet) => void;
  /** Missing for a new set. */
  readonly remove?: () => void;
}

interface TypedField {
  readonly key: TypedKey;
  /** Which keyboard phones show; the one for decimals has no colon. */
  readonly mode: 'numeric' | 'decimal' | 'text';
}

const FIELDS: readonly TypedField[] = [
  { key: 'reps', mode: 'numeric' },
  { key: 'weight', mode: 'decimal' },
  { key: 'seconds', mode: 'text' },
  { key: 'meters', mode: 'numeric' },
  { key: 'rir', mode: 'decimal' },
  { key: 'rpe', mode: 'decimal' },
  { key: 'calories', mode: 'numeric' },
];

/** Modal with everything a set can have. */
@Component({
  selector: 'app-set-dialog',
  imports: [FormField, FormRoot, Icon, SelectField],
  template: `
    <dialog #dialog class="dialog" aria-labelledby="set-dialog-title">
      <form class="dialog-body" [formRoot]="setForm">
        <h2 id="set-dialog-title" class="section-heading">{{ request()?.title }}</h2>

        <app-select-field
          [stacked]="true"
          [label]="texts().kind"
          [options]="kinds()"
          [formField]="setForm.kind"
        />

        <div class="fields">
          @for (field of fields; track field.key) {
            <div class="field">
              <label [for]="'set-' + field.key">{{ texts()[field.key] }}</label>
              <div class="inputs">
                <input
                  class="text-input"
                  type="text"
                  autocomplete="off"
                  enterkeyhint="next"
                  [id]="'set-' + field.key"
                  [attr.inputmode]="field.mode"
                  [formField]="setForm[field.key]"
                  [attr.aria-invalid]="showsError(field.key)"
                  [attr.aria-describedby]="
                    showsError(field.key) ? 'set-' + field.key + '-error' : null
                  "
                />
                @if (field.key === 'weight') {
                  <select
                    class="text-input unit"
                    [attr.aria-label]="texts().unit"
                    [formField]="setForm.unit"
                  >
                    @for (unit of units; track unit) {
                      <option [value]="unit">{{ unit }}</option>
                    }
                  </select>
                }
              </div>
              @if (showsError(field.key)) {
                <span class="error-text" [id]="'set-' + field.key + '-error'">
                  {{ texts().invalid }}
                </span>
              }
            </div>
          }
        </div>

        <label class="field">
          <span>{{ texts().note }}</span>
          <input
            class="text-input"
            type="text"
            autocomplete="off"
            enterkeyhint="done"
            [formField]="setForm.note"
          />
        </label>

        @if (isMeasured()) {
          <div class="field">
            <label for="set-took">{{ texts().took }}</label>
            <input
              id="set-took"
              class="text-input"
              type="text"
              autocomplete="off"
              enterkeyhint="done"
              [formField]="setForm.took"
              [attr.aria-invalid]="showsError('took')"
              [attr.aria-describedby]="
                showsError('took') ? 'set-took-error set-took-hint' : 'set-took-hint'
              "
            />
            @if (showsError('took')) {
              <span id="set-took-error" class="error-text">{{ texts().invalid }}</span>
            }
            <span id="set-took-hint" class="hint">{{ texts().tookHint }}</span>
          </div>
        }

        @if (request()?.remove) {
          <button type="button" class="text-button text-button--danger remove" (click)="remove()">
            <app-icon name="delete" />
            {{ texts().delete }}
          </button>
        }

        <div class="dialog-actions">
          <button type="button" class="button button--secondary" (click)="close()">
            {{ t().common.cancel }}
          </button>
          <button type="submit" class="button button--primary">{{ t().common.save }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .dialog {
      width: min(100% - 2rem, 28rem);
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
      gap: 1rem;
    }
    .inputs {
      display: flex;
      gap: 0.25rem;
      min-width: 0;
    }
    .inputs .text-input {
      min-width: 0;
    }
    .inputs .unit {
      flex: none;
      width: 4.25rem;
      padding: 0 0.5rem;
    }
    /* Stays in sight: the form is longer than most phones are tall. */
    .dialog-actions {
      position: sticky;
      bottom: 0;
      margin: 0 -1.25rem -1.25rem;
      padding: 0.75rem 1.25rem;
      border-top: 1px solid var(--color-border);
      background: var(--color-surface);
    }
    .hint {
      font-weight: 400;
    }
    .remove {
      align-self: flex-start;
      margin-left: -0.75rem;
    }
  `,
})
export class SetDialog {
  protected readonly t = inject(I18n).t;
  protected readonly texts = computed(() => this.t().workoutLog.dialog);
  protected readonly fields = FIELDS;
  protected readonly units: readonly WeightUnit[] = WEIGHT_UNITS;
  protected readonly kinds = computed<SelectOption<SetKind>[]>(() =>
    SET_KINDS.map((value) => ({ value, label: this.t().workoutLog.setKinds[value] })),
  );

  protected readonly request = signal<SetRequest | undefined>(undefined);
  protected readonly isMeasured = computed(() => {
    const set = this.request()?.set;
    return set?.from !== undefined && set.to !== undefined;
  });

  private readonly model = signal<SetForm>(toSetForm({ kind: 'work' }, '.'));
  protected readonly setForm = form(
    this.model,
    (path) => {
      for (const key of [...FIELDS.map((field) => field.key), 'took' as const]) {
        validate(path[key], ({ value }) =>
          readField(key, value()) === null ? { kind: 'number' } : undefined,
        );
      }
      maxLength(path.note, SET_LIMITS.note);
    },
    {
      submission: {
        action: async (field) => {
          const request = this.request();
          if (request) {
            request.save(fromSetForm(field().value(), request.set));
          }
          this.close();
        },
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(request: SetRequest): void {
    this.request.set(request);
    const decimalSign = this.t().workoutLog.number(1.5).charAt(1);
    this.setForm().reset(toSetForm(request.set, decimalSign));
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected remove(): void {
    this.close();
    this.request()?.remove?.();
  }

  protected showsError(key: TypedKey): boolean {
    const field = this.setForm[key]();
    return field.touched() && field.invalid();
  }
}
