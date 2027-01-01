import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import {
  DOCUMENT,
  Component,
  Injector,
  afterNextRender,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { I18n } from './core/i18n/i18n';
import { RestoreNotice } from './core/storage/restore-notice';
import { Toaster } from './core/toast/toaster';
import { AppUpdate } from './core/update/app-update';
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

  private readonly appUpdate = inject(AppUpdate);
  private readonly toaster = inject(Toaster);
  private readonly t = inject(I18n).t;

  constructor() {
    const document = inject(DOCUMENT);
    const injector = inject(Injector);
    const router = inject(Router);
    const updateResult = this.appUpdate.takeResult();
    const wasRestored = inject(RestoreNotice).take();
    const { toaster, t } = this;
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
        if (isFirstPage && updateResult) {
          toaster.show({ message: t().settings.updateStatus[updateResult] });
        } else if (isFirstPage && wasRestored) {
          toaster.show({ message: t().backup.restored });
        }
        isFirstPage = false;
      });

    // Loaded separately, so it doesn't hold up the start of the app.
    afterNextRender(() => {
      import('./features/sound-timer/services/starter-workouts')
        .then(({ StarterWorkouts }) => injector.get(StarterWorkouts).addOnce())
        .catch(() => undefined);
      import('./features/sound-timer/services/sound-downloads')
        .then(({ SoundDownloads }) => injector.get(SoundDownloads).start())
        .catch(() => undefined);
    });

    const offer = effect(() => {
      // Never during a training or while setting one up, and not in place of another message.
      if (this.appUpdate.isReady() && this.showNav() && !toaster.toast()) {
        offer.destroy();
        toaster.show({
          message: t().settings.updateReady,
          action: { label: t().settings.updateNow, run: () => void this.update() },
        });
      }
    });
  }

  private async update(): Promise<void> {
    await this.appUpdate.update();
    if (this.appUpdate.status() === 'failed') {
      this.toaster.show({ message: this.t().settings.updateStatus.failed });
    }
  }
}

function activePage(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  return route.firstChild ? activePage(route.firstChild) : route;
}
