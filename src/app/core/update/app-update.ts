import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

export type UpdateStatus = 'idle' | 'checking' | 'updating' | 'current' | 'failed';

/**
 * Loads a newer deployed version on request. Without it, the service worker downloads an update in
 * the background and uses it the next time the app is started, which can take days.
 */
@Service()
export class AppUpdate {
  private readonly document = inject(DOCUMENT);
  private readonly serviceWorker = inject(SwUpdate, { optional: true });
  private readonly _status = signal<UpdateStatus>('idle');

  readonly status = this._status.asReadonly();

  async update(): Promise<void> {
    const status = this._status();
    if (status === 'checking' || status === 'updating') {
      return;
    }
    this._status.set('checking');
    const appUrl = this.document.baseURI;
    // The service worker would answer with the stored version, so it has to be bypassed.
    const controlled = this.isControlled();
    const checkUrl = controlled ? `${appUrl}?ngsw-bypass` : appUrl;
    try {
      // Also refreshes the browser cache, so the navigation below gets this page.
      const response = await fetch(checkUrl, { cache: 'reload' });
      if (!response.ok) {
        throw new Error(`Update check failed: ${response.status}`);
      }
      const html = await response.text();
      // File names contain a content hash, so a new version references different files.
      if (this.loadedFiles().every((file) => html.includes(file))) {
        this._status.set('current');
        return;
      }
      this._status.set('updating');
      if (controlled) {
        await this.serviceWorker?.checkForUpdate();
        await this.serviceWorker?.activateUpdate();
      }
      this.document.location.assign(appUrl);
    } catch {
      this._status.set('failed');
    }
  }

  private isControlled(): boolean {
    return (
      this.serviceWorker?.isEnabled === true &&
      !!this.document.defaultView?.navigator.serviceWorker?.controller
    );
  }

  private loadedFiles(): string[] {
    const scripts = this.document.querySelectorAll('script[src]');
    const styles = this.document.querySelectorAll('link[rel="stylesheet"]');
    return [
      ...[...scripts].map((script) => script.getAttribute('src') ?? ''),
      ...[...styles].map((style) => style.getAttribute('href') ?? ''),
    ];
  }
}
