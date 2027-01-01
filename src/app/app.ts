import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { DOCUMENT, Component, Injector, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { BottomNav } from './shared/bottom-nav/bottom-nav';
import { ToastOutlet } from './shared/toast-outlet/toast-outlet';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, BottomNav, ToastOutlet],
  template: `
    <router-outlet />
    @if (showNav()) {
      <app-bottom-nav />
    }
    <app-toast-outlet />
  `,
})
export class App {
  /** Only the start pages of the main areas have the navigation, see their route data. */
  protected readonly showNav = signal(false);

  constructor() {
    const document = inject(DOCUMENT);
    const injector = inject(Injector);
    const router = inject(Router);
    let isFirstPage = true;
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.showNav.set(activePage(router.routerState.snapshot.root).data['mainPage'] === true);
        if (!isFirstPage) {
          // Move focus to the new page's heading so screen readers announce the page change.
          afterNextRender(() => document.querySelector<HTMLElement>('h1')?.focus(), { injector });
        }
        isFirstPage = false;
      });
  }
}

function activePage(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  return route.firstChild ? activePage(route.firstChild) : route;
}
