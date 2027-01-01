import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { Icon, IconName } from '../icon/icon';

export interface MenuOption {
  readonly label: string;
  readonly icon: IconName;
  readonly run: () => void;
  readonly isDanger?: boolean;
  /** For choices: marks the current one. */
  readonly isSelected?: boolean;
}

/** Menu that slides in from the bottom, with everything that can be done with one item. */
@Component({
  selector: 'app-options-menu',
  imports: [Icon],
  template: `
    <dialog #dialog class="dialog" [attr.aria-label]="title()" (click)="closeFromBackdrop($event)">
      <div class="header">
        <h2 class="section-heading title" tabindex="-1" autofocus>{{ title() }}</h2>
        <button
          type="button"
          class="icon-button"
          [attr.aria-label]="t().common.dismiss"
          (click)="close()"
        >
          <app-icon name="close" />
        </button>
      </div>
      <ul class="options" role="list">
        @for (option of options(); track $index) {
          <li>
            <button
              type="button"
              class="option"
              [class.option--danger]="option.isDanger"
              [attr.aria-current]="option.isSelected ? 'true' : null"
              (click)="choose(option)"
            >
              <app-icon [name]="option.icon" />
              <span class="label">{{ option.label }}</span>
              @if (option.isSelected) {
                <app-icon name="check" />
              }
            </button>
          </li>
        }
      </ul>
    </dialog>
  `,
  styles: `
    .dialog {
      width: min(100%, 32rem);
      max-width: none;
      max-height: 85dvh;
      margin: auto auto 0;
      padding: 0.75rem 0.5rem calc(0.75rem + env(safe-area-inset-bottom, 0px));
      border-radius: var(--radius) var(--radius) 0 0;
      transition: transform 180ms ease-out;
      user-select: none;
      -webkit-user-select: none;
    }
    @starting-style {
      .dialog[open] {
        transform: translateY(40%);
      }
    }
    @media (min-width: 40rem) {
      .dialog {
        width: 24rem;
        margin: auto;
        padding-bottom: 0.75rem;
        border-radius: var(--radius);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dialog {
        transition: none;
      }
    }
    .header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding-left: 0.75rem;
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .options {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .option {
      display: flex;
      align-items: center;
      gap: 1rem;
      width: 100%;
      min-height: 3.25rem;
      padding: 0.5rem 0.75rem;
      border: 0;
      border-radius: var(--radius-small);
      background: transparent;
      font-weight: 600;
      text-align: left;

      &:active {
        background: var(--color-surface-muted);
      }
      &:focus-visible {
        outline-offset: -3px;
      }
    }
    @media (hover: hover) {
      .option:hover {
        background: var(--color-surface-muted);
      }
    }
    .option--danger {
      color: var(--color-danger);
    }
    .label {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class OptionsMenu {
  protected readonly t = inject(I18n).t;
  protected readonly title = signal('');
  protected readonly options = signal<readonly MenuOption[]>([]);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(title: string, options: readonly MenuOption[]): void {
    this.title.set(title);
    this.options.set(options);
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected choose(option: MenuOption): void {
    // Closed first: the option may open another dialog or this menu again.
    this.close();
    option.run();
  }

  /** The backdrop's events arrive at the dialog itself, and so do the ones on its padding. */
  protected closeFromBackdrop(event: MouseEvent): void {
    const dialog = this.dialog().nativeElement;
    const { top, bottom, left, right } = dialog.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (event.target === dialog && (x < left || x > right || y < top || y > bottom)) {
      this.close();
    }
  }
}
