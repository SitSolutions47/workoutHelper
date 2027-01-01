import { DOCUMENT, Service, inject } from '@angular/core';

/**
 * Asks the browser not to clear the app's data when the device runs low on space. Some browsers
 * show a question for it, so it's only asked once there is something worth keeping.
 */
@Service()
export class StorageProtection {
  private readonly storage = inject(DOCUMENT).defaultView?.navigator.storage;
  private asked = false;

  request(): void {
    if (!this.asked) {
      this.asked = true;
      void this.storage?.persist?.().catch(() => undefined);
    }
  }

  /** Undefined when the browser doesn't tell. */
  async isProtected(): Promise<boolean | undefined> {
    return this.storage?.persisted?.().catch(() => undefined);
  }
}
