import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';

/** Switches between the clock and the workout log. Going back still leads to the start page. */
@Component({
  selector: 'app-listener-modes',
  imports: [Icon, RouterLink, RouterLinkActive],
  template: `
    <nav class="modes" [attr.aria-label]="t().workoutLog.modes">
      <a
        class="mode"
        routerLink="/listen"
        routerLinkActive="mode--active"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: true }"
        [replaceUrl]="true"
      >
        <app-icon name="timer" />
        {{ t().workoutLog.clockMode }}
      </a>
      <a
        class="mode"
        routerLink="/listen/log"
        routerLinkActive="mode--active"
        ariaCurrentWhenActive="page"
        [replaceUrl]="true"
      >
        <app-icon name="fitness" />
        {{ t().workoutLog.logMode }}
      </a>
    </nav>
  `,
  styles: `
    .modes {
      display: flex;
      gap: 0.25rem;
      padding: 0.25rem;
      border-radius: var(--radius-small);
      background: var(--color-surface-muted);
    }
    .mode {
      display: flex;
      flex: 1;
      /* With large text, the icon moves above the name. */
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0 0.5rem;
      min-width: 0;
      min-height: 2.75rem;
      padding: 0.25rem 0.5rem;
      border-radius: 0.375rem;
      color: var(--color-text);
      font-weight: 600;
      line-height: 1.2;
      text-align: center;
      text-decoration: none;
    }
    .mode--active {
      background: var(--color-accent);
      color: var(--color-on-accent);
    }
  `,
})
export class ListenerModes {
  protected readonly t = inject(I18n).t;
}
