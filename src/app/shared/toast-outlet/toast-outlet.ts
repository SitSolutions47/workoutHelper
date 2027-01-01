import {
  DOCUMENT,
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  viewChild,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { ToastAction, Toaster } from '../../core/toast/toaster';
import { Icon } from '../icon/icon';

/** Shows the {@link Toaster}'s current message. */
@Component({
  selector: 'app-toast-outlet',
  imports: [Icon],
  template: `
    <!-- Always present, so screen readers announce messages that appear inside it. -->
    <div class="region" role="status">
      @if (toaster.toast(); as toast) {
        <div class="toast">
          <span class="text">{{ toast.message }}</span>
          @if (toast.action; as action) {
            <button #actionButton type="button" class="text-button action" (click)="run(action)">
              {{ action.label }}
            </button>
          }
          <button
            type="button"
            class="icon-button"
            [attr.aria-label]="t().common.dismiss"
            (click)="dismiss()"
          >
            <app-icon name="close" />
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .region {
      position: fixed;
      right: 1rem;
      bottom: calc(1rem + var(--bottom-inset));
      left: 1rem;
      z-index: 20;
      max-width: 38rem;
      margin: 0 auto;
      pointer-events: none;
    }
    .toast {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      min-height: 3.5rem;
      padding: 0.25rem 0.25rem 0.25rem 1rem;
      border-radius: var(--radius);
      background: var(--color-text);
      color: var(--color-bg);
      box-shadow: var(--shadow-raised);
      pointer-events: auto;
      animation: toast-in 180ms ease-out;
    }
    .text {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .action {
      flex-shrink: 0;
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }
    .toast :focus-visible {
      outline-color: currentColor;
    }
    @keyframes toast-in {
      from {
        transform: translateY(0.75rem);
        opacity: 0;
      }
    }
  `,
})
export class ToastOutlet {
  protected readonly toaster = inject(Toaster);
  protected readonly t = inject(I18n).t;
  private readonly document = inject(DOCUMENT);
  private readonly actionButton = viewChild<ElementRef<HTMLButtonElement>>('actionButton');

  constructor() {
    afterRenderEffect(() => {
      if (this.toaster.toast()?.focusAction) {
        this.actionButton()?.nativeElement.focus();
      }
    });
  }

  protected run(action: ToastAction): void {
    this.dismiss();
    action.run();
  }

  protected dismiss(): void {
    this.toaster.dismiss();
    // The focused button is gone; continue from the top of the page.
    this.document.querySelector<HTMLElement>('h1')?.focus();
  }
}
