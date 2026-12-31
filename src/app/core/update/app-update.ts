import { DOCUMENT, Service, inject, signal } from '@angular/core';

export type UpdateStatus = 'idle' | 'checking' | 'updating' | 'current' | 'failed';

/**
 * Loads a newer deployed version on request. An installed app can stay open for days without a
 * reload, so it would otherwise keep running the version it was started with.
 */
@Service()
export class AppUpdate {
  private readonly document = inject(DOCUMENT);
  private readonly _status = signal<UpdateStatus>('idle');

  readonly status = this._status.asReadonly();

  async update(): Promise<void> {
    const status = this._status();
    if (status === 'checking' || status === 'updating') {
      return;
    }
    this._status.set('checking');
    const appUrl = this.document.baseURI;
    try {
      // Bypasses the browser cache and refreshes its entry, so the navigation below gets this page.
      const response = await fetch(appUrl, { cache: 'reload' });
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
      this.document.location.assign(appUrl);
    } catch {
      this._status.set('failed');
    }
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
