import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';

interface Question {
  readonly title: string;
  readonly text: string;
  readonly confirmLabel: string;
}

/** Asks before something that can't be undone. */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <dialog
      #dialog
      class="dialog"
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      (close)="answer(false)"
    >
      <div class="dialog-body">
        <h2 id="confirm-title" class="section-heading">{{ question()?.title }}</h2>
        <p id="confirm-text">{{ question()?.text }}</p>
        <div class="dialog-actions">
          <button type="button" class="button button--secondary" (click)="answer(false)">
            {{ t().common.cancel }}
          </button>
          <button type="button" class="button button--primary" (click)="answer(true)">
            {{ question()?.confirmLabel }}
          </button>
        </div>
      </div>
    </dialog>
  `,
})
export class ConfirmDialog {
  protected readonly t = inject(I18n).t;
  protected readonly question = signal<Question | undefined>(undefined);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private resolve: ((confirmed: boolean) => void) | undefined;

  ask(question: Question): Promise<boolean> {
    this.answer(false);
    this.question.set(question);
    this.dialog().nativeElement.showModal();
    return new Promise((resolve) => (this.resolve = resolve));
  }

  protected answer(confirmed: boolean): void {
    const resolve = this.resolve;
    this.resolve = undefined;
    this.dialog().nativeElement.close();
    resolve?.(confirmed);
  }
}
