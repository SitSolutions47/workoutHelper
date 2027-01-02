import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, FormRoot, form, maxLength, validate } from '@angular/forms/signals';
import { I18n } from '../../core/i18n/i18n';

interface NameRequest {
  readonly title: string;
  readonly label: string;
  /** Shown when the name is left empty. */
  readonly required: string;
  readonly name?: string;
}

/** Modal asking for a name. Emits the trimmed name on save. */
@Component({
  selector: 'app-name-dialog',
  imports: [FormField, FormRoot],
  template: `
    <dialog #dialog class="dialog" aria-labelledby="name-dialog-title">
      <form class="dialog-body" [formRoot]="nameForm">
        <h2 id="name-dialog-title" class="section-heading">{{ request()?.title }}</h2>
        <label class="field">
          <span>{{ request()?.label }}</span>
          <input
            class="text-input"
            type="text"
            autocomplete="off"
            enterkeyhint="done"
            [attr.list]="suggestions().length > 0 ? 'name-dialog-suggestions' : null"
            [formField]="nameForm.name"
            [attr.aria-invalid]="showError()"
            [attr.aria-describedby]="showError() ? 'name-dialog-error' : null"
          />
        </label>
        @if (suggestions().length > 0) {
          <datalist id="name-dialog-suggestions">
            @for (name of suggestions(); track name) {
              <option [value]="name"></option>
            }
          </datalist>
        }
        @if (showError()) {
          <p id="name-dialog-error" class="error-text">{{ request()?.required }}</p>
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
})
export class NameDialog {
  readonly maxLength = input.required<number>();
  /** Names used before. */
  readonly suggestions = input<readonly string[]>([]);
  readonly saved = output<string>();

  protected readonly t = inject(I18n).t;
  protected readonly request = signal<NameRequest | undefined>(undefined);
  private readonly model = signal({ name: '' });
  protected readonly nameForm = form(
    this.model,
    (path) => {
      maxLength(path.name, () => this.maxLength());
      validate(path.name, ({ value }) =>
        value().trim() === '' ? { kind: 'required' } : undefined,
      );
    },
    {
      submission: {
        action: async (field) => {
          this.saved.emit(field.name().value().trim());
          this.close();
        },
      },
    },
  );
  protected readonly showError = computed(
    () => this.nameForm.name().touched() && this.nameForm.name().invalid(),
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(request: NameRequest): void {
    this.request.set(request);
    this.nameForm().reset({ name: request.name ?? '' });
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }
}
