import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';
import { LocalStorage } from '../storage/local-storage';

export type UpdateStatus = 'idle' | 'checking' | 'updating' | 'current' | 'failed';

/** Remembers across the restart which version was replaced. */
export const UPDATING_KEY = 'updating-from.v1';

/** A single file that fails to load cancels an update, which is common on weak connections. */
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 1000;
/** An installed app can stay open for days, so it also looks for updates when it's shown again. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Tells when the service worker has downloaded a newer version in the background, and loads it on
 * request. Without that, it would be used the next time the app is started, which can take days.
 */
@Service()
export class AppUpdate {
  private readonly document = inject(DOCUMENT);
  private readonly serviceWorker = inject(SwUpdate, { optional: true });
  private readonly storage = inject(LocalStorage);
  private readonly _status = signal<UpdateStatus>('idle');
  private readonly _isReady = signal(false);
  private lastCheck = Date.now();

  readonly status = this._status.asReadonly();
  /** Whether a newer version is downloaded and only needs a restart of the app. */
  readonly isReady = this._isReady.asReadonly();

  constructor() {
    if (!this.serviceWorker?.isEnabled) {
      return;
    }
    this.serviceWorker.versionUpdates
      .pipe(
        filter((event) => event.type === 'VERSION_READY'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this._isReady.set(true));
    this.document.addEventListener('visibilitychange', () => this.checkAgain());
  }

  async update(): Promise<void> {
    const status = this._status();
    if (status === 'checking' || status === 'updating') {
      return;
    }
    this._status.set('checking');
    try {
      if (!this._isReady() && !(await this.isOutdated())) {
        this._status.set('current');
        return;
      }
      this._status.set('updating');
      if (this.isControlled() && !(await this.install())) {
        throw new Error('The new version could not be downloaded.');
      }
      this.storage.write(UPDATING_KEY, await this.replacedFiles());
      this.document.location.assign(this.document.baseURI);
    } catch {
      this._status.set('failed');
    }
  }

  private async isOutdated(): Promise<boolean> {
    const appUrl = this.document.baseURI;
    // The service worker would answer with the stored version, so it has to be bypassed. The time
    // makes sure that no server cache in between answers with the previous version either.
    const checkUrl = this.isControlled() ? `${appUrl}?ngsw-bypass&time=${Date.now()}` : appUrl;
    // Also refreshes the browser cache, so the restart gets this page.
    const response = await fetch(checkUrl, { cache: 'reload' });
    if (!response.ok) {
      throw new Error(`Update check failed: ${response.status}`);
    }
    const html = await response.text();
    // File names contain a content hash, so a new version references different files.
    return !this.loadedFiles().every((file) => html.includes(file));
  }

  private checkAgain(): void {
    const now = Date.now();
    if (
      this.document.visibilityState === 'visible' &&
      !this._isReady() &&
      now - this.lastCheck >= CHECK_INTERVAL_MS
    ) {
      this.lastCheck = now;
      this.serviceWorker?.checkForUpdate().catch(() => false);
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

  /**
   * The files the restart should replace. None if the new version only changed others, like sounds:
   * then there's nothing to compare afterwards, and the service worker already confirmed it.
   */
  private async replacedFiles(): Promise<string[]> {
    const files = this.loadedFiles();
    if (!this.isControlled()) {
      return files;
    }
    try {
      // Comes from the new version in the service worker, so this also works offline.
      const response = await fetch(new URL('index.html', this.document.baseURI).href);
      const html = await response.text();
      return files.every((file) => html.includes(file)) ? [] : files;
    } catch {
      return files;
    }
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
