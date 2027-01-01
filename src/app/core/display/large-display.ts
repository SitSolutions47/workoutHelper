import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { LocalStorage } from '../storage/local-storage';

export const LARGE_DISPLAY_KEY = 'large-display';

/** Not part of TypeScript's types, since only some browsers have it. */
type LockableOrientation = ScreenOrientation & {
  readonly lock?: (orientation: 'landscape') => Promise<void>;
};

/**
 * Lets a page fill the whole screen in landscape, to be read from a distance. Where the browser
 * can't do that (e.g. on iPhones), the page still gets its large layout.
 */
@Service()
export class LargeDisplay {
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(LocalStorage);
  private readonly _isOn = signal(this.storage.read(LARGE_DISPLAY_KEY) === true);

  /** Remembered, because a tablet on the wall always wants it. */
  readonly isOn = this._isOn.asReadonly();

  /** Call this while the page that has a large layout is open. Returns what to do when it closes. */
  open(): () => void {
    let isFullscreen = false;
    const onChange = () => {
      const wasFullscreen = isFullscreen;
      isFullscreen = !!this.document.fullscreenElement;
      // Left with the system's own gesture or key, which means the same as the button.
      if (wasFullscreen && !isFullscreen && this._isOn()) {
        this.setOn(false);
      }
    };
    this.document.addEventListener('fullscreenchange', onChange);
    if (this._isOn()) {
      void this.fillScreen();
    }
    return () => {
      this.document.removeEventListener('fullscreenchange', onChange);
      this.leaveFullscreen();
    };
  }

  /** Call this directly from a tap: browsers don't allow it otherwise. */
  toggle(): void {
    const isOn = !this._isOn();
    this.setOn(isOn);
    if (isOn) {
      void this.fillScreen();
    } else {
      this.leaveFullscreen();
    }
  }

  private setOn(isOn: boolean): void {
    this._isOn.set(isOn);
    this.storage.write(LARGE_DISPLAY_KEY, isOn);
  }

  private async fillScreen(): Promise<void> {
    try {
      await this.document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      const orientation: LockableOrientation | undefined =
        this.document.defaultView?.screen.orientation;
      await orientation?.lock?.('landscape');
    } catch {
      // Not allowed or not possible on this device.
    }
  }

  private leaveFullscreen(): void {
    if (this.document.fullscreenElement) {
      void this.document.exitFullscreen().catch(() => undefined);
    }
  }
}
