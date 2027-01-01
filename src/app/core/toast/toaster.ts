import { Service, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

export interface ToastAction {
  readonly label: string;
  readonly run: () => void;
}

export interface Toast {
  readonly message: string;
  readonly action?: ToastAction;
  /** Moves focus to the action, for when the control that caused the toast is gone. */
  readonly focusAction?: boolean;
}

/** Without an action there's nothing to miss, so those disappear by themselves. */
const PLAIN_TOAST_MS = 4000;

/** One short message at a time at the bottom of the screen, optionally with an action like undo. */
@Service()
export class Toaster {
  private readonly _toast = signal<Toast | undefined>(undefined);
  private timeout: ReturnType<typeof setTimeout> | undefined;

  readonly toast = this._toast.asReadonly();

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.dismiss());
  }

  show(toast: Toast): void {
    clearTimeout(this.timeout);
    this._toast.set(toast);
    if (!toast.action) {
      this.timeout = setTimeout(() => this.dismiss(), PLAIN_TOAST_MS);
    }
  }

  dismiss(): void {
    clearTimeout(this.timeout);
    this._toast.set(undefined);
  }
}
