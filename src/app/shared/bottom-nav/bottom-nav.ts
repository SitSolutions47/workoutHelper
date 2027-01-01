import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Translations } from '../../core/i18n/de';
import { I18n } from '../../core/i18n/i18n';
import { Icon, IconName } from '../icon/icon';

interface Tab {
  readonly path: string;
  readonly label: Exclude<keyof Translations['nav'], 'label'>;
  readonly icon: IconName;
}

const TABS: readonly Tab[] = [
  { path: '/', label: 'timer', icon: 'timer' },
  { path: '/workouts', label: 'workouts', icon: 'fitness' },
  { path: '/log', label: 'log', icon: 'log' },
  { path: '/settings', label: 'settings', icon: 'settings' },
];

/** Switches between the main areas of the app. Only shown on their start pages. */
@Component({
  selector: 'app-bottom-nav',
  imports: [RouterLink, RouterLinkActive, Icon],
  template: `
    <nav [attr.aria-label]="t().nav.label">
      @for (tab of tabs; track tab.path) {
        <a
          [routerLink]="tab.path"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page"
        >
          <span class="icon"><app-icon [name]="tab.icon" /></span>
          {{ t().nav[tab.label] }}
        </a>
      }
    </nav>
  `,
  styles: `
    :host {
      position: fixed;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 10;
      padding-bottom: env(safe-area-inset-bottom, 0px);
      border-top: 1px solid var(--color-border);
      background: var(--color-surface);
    }
    nav {
      display: flex;
      max-width: 40rem;
      height: var(--nav-height);
      margin: 0 auto;
    }
    a {
      display: flex;
      // Longer labels get more room, or they wouldn't fit on small phones.
      flex: 1 1 auto;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.1875rem;
      min-width: 0;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.2;
      text-align: center;
      hyphens: auto;
      text-decoration: none;

      &:focus-visible {
        outline-offset: -3px;
      }
    }
    .icon {
      display: inline-flex;
      padding: 0.125rem min(0.875rem, 3vw);
      border-radius: var(--radius-small);
      transition: background-color 120ms ease;
    }
    .active {
      color: var(--color-accent);
      font-weight: 700;

      .icon {
        background: var(--color-accent-soft);
      }
    }
  `,
})
export class BottomNav {
  protected readonly t = inject(I18n).t;
  protected readonly tabs = TABS;
}
