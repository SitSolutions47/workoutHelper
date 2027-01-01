import { DOCUMENT, DestroyRef, Service, inject, signal } from '@angular/core';

/** The current date. Installed apps stay open for days, so it's checked whenever they come back. */
@Service()
export class CurrentDay {
  private readonly _date = signal(new Date(), {
    equal: (a, b) => a.toDateString() === b.toDateString(),
  });
  readonly date = this._date.asReadonly();

  constructor() {
    const document = inject(DOCUMENT);
    const check = () => {
      if (!document.hidden) {
        this._date.set(new Date());
      }
    };
    document.addEventListener('visibilitychange', check);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', check));
  }
}
