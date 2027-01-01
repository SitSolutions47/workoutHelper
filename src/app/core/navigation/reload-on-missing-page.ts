import { DOCUMENT, Location } from '@angular/common';
import { inject } from '@angular/core';
import { NavigationError, Router } from '@angular/router';

/** How browsers report a page file that can't be loaded (Chrome/Firefox, Safari). */
const MISSING_MODULE = /dynamically imported module|importing a module script failed/i;

/**
 * A deployment replaces the files of the previous version, so an app that was already open can't
 * load pages it hasn't opened yet, and taps would do nothing. Reloading into the requested page
 * gets the new version.
 */
export function reloadOnMissingPage(event: NavigationError): void {
  const document = inject(DOCUMENT);
  const online = document.defaultView?.navigator.onLine !== false;
  const message = event.error instanceof Error ? event.error.message : '';
  // Never on the first navigation: that page was just loaded, so it would reload in a loop.
  if (inject(Router).navigated && online && MISSING_MODULE.test(message)) {
    document.location.assign(inject(Location).prepareExternalUrl(event.url));
  }
}
