import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { LocalStorage } from '../storage/local-storage';

export const INSTALL_HINT_DISMISSED_KEY = 'install-hint-dismissed';

/**
 * iOS has no install prompt and no API to trigger one: users have to add the app through the share
 * menu. This decides whether to explain that. Android browsers offer the installation themselves.
 */
@Service()
export class InstallPrompt {
  private readonly storage = inject(LocalStorage);
  private readonly window = inject(DOCUMENT).defaultView;

  private readonly _showIosHint = signal(
    this.isIos() && !this.isInstalled() && this.storage.read(INSTALL_HINT_DISMISSED_KEY) !== true,
  );

  readonly showIosHint = this._showIosHint.asReadonly();

  dismiss(): void {
    this._showIosHint.set(false);
    this.storage.write(INSTALL_HINT_DISMISSED_KEY, true);
  }

  private isIos(): boolean {
    const navigator = this.window?.navigator;
    if (!navigator) {
      return false;
    }
    // iPads identify as a Mac by default; no real Mac has a touch screen.
    return (
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    );
  }

  private isInstalled(): boolean {
    const navigator: (Navigator & { standalone?: boolean }) | undefined = this.window?.navigator;
    return (
      navigator?.standalone === true ||
      this.window?.matchMedia?.('(display-mode: standalone)').matches === true
    );
  }
}
