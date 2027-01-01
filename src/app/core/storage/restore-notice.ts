import { Service, inject } from '@angular/core';
import { LocalStorage } from './local-storage';

export const RESTORE_NOTICE_KEY = 'restored.v1';

/** Remembers across the restart that a backup was restored, so the app can say so. */
@Service()
export class RestoreNotice {
  private readonly storage = inject(LocalStorage);

  set(): void {
    this.storage.write(RESTORE_NOTICE_KEY, true);
  }

  /** True once after a restore. */
  take(): boolean {
    const isSet = this.storage.read(RESTORE_NOTICE_KEY) === true;
    if (isSet) {
      this.storage.write(RESTORE_NOTICE_KEY, false);
    }
    return isSet;
  }
}
