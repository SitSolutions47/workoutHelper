import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { LocalStorage } from '../storage/local-storage';

export type UpdateStatus = 'idle' | 'checking' | 'updating' | 'current' | 'failed';

/** Remembers across the restart which version was replaced. */
const UPDATING_KEY = 'updating-from.v1';

/** A single file that fails to load cancels an update, which is common on weak connections. */
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 1000;

/**
 * Loads a newer deployed version on request. Without it, the service worker downloads an update in
 * the background and uses it the next time the app is started, which can take days.
 */
@Service()
export class AppUpdate {
  private readonly document = inject(DOCUMENT);
  private readonly serviceWorker = inject(SwUpdate, { optional: true });
  private readonly storage = inject(LocalStorage);
  private readonly _status = signal<UpdateStatus>('idle');

  readonly status = this._status.asReadonly();

  async update(): Promise<void> {
    const status = this._status();
    if (status === 'checking' || status === 'updating') {
      return;
    }
    this._status.set('checking');
    const appUrl = this.document.baseURI;
    // The service worker would answer with the stored version, so it has to be bypassed. The time
    // makes sure that no server cache in between answers with the previous version either.
    const controlled = this.isControlled();
    const checkUrl = controlled ? `${appUrl}?ngsw-bypass&time=${Date.now()}` : appUrl;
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
      if (controlled && !(await this.install())) {
        throw new Error('The new version could not be downloaded.');
      }
      this.storage.write(UPDATING_KEY, this.loadedFiles());
      this.document.location.assign(appUrl);
    } catch {
      this._status.set('failed');
    }
  }

  /** After a restart for an update: whether the new version is running. Undefined otherwise. */
  takeResult(): 'updated' | 'failed' | undefined {
    const previous = this.storage.read(UPDATING_KEY);
    if (!Array.isArray(previous)) {
      return undefined;
    }
    this.storage.write(UPDATING_KEY, null);
    return this.loadedFiles().every((file) => previous.includes(file)) ? 'failed' : 'updated';
  }

  /** Files that were already downloaded are kept, so another attempt only loads the rest. */
  private async install(): Promise<boolean> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      // The result doesn't help: it's false after a failed download, but also when the new version
      // was already downloaded in the background.
      await this.serviceWorker?.checkForUpdate().catch(() => false);
      if (await this.serviceWorker?.activateUpdate()) {
        return true;
      }
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, attempt * RETRY_DELAY_MS));
      }
    }
    return false;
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
