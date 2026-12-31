import { Component, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { InstallPrompt } from '../../../core/install/install-prompt';
import { Icon } from '../../../shared/icon/icon';

/** Explains how to install the app on iOS, where browsers can't offer it themselves. */
@Component({
  selector: 'app-install-hint',
  imports: [Icon],
  template: `
    @if (install.showIosHint()) {
      <section class="card" aria-labelledby="install-heading">
        <div class="header">
          <h2 id="install-heading" class="section-heading">{{ t().install.heading }}</h2>
          <button
            type="button"
            class="icon-button"
            [attr.aria-label]="t().common.dismiss"
            (click)="install.dismiss()"
          >
            <app-icon name="close" />
          </button>
        </div>
        <ol>
          <li>{{ t().install.share }} <app-icon name="ios-share" /></li>
          <li>{{ t().install.addToHomeScreen }}</li>
          <li>{{ t().install.confirm }}</li>
        </ol>
      </section>
    }
  `,
  styles: `
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .icon-button {
      margin: -0.5rem -0.5rem -0.5rem 0;
    }
    ol {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0.75rem 0 0;
      padding-left: 1.5rem;
    }
    li app-icon {
      width: 1.25rem;
      height: 1.25rem;
      color: var(--color-accent);
      vertical-align: text-bottom;
    }
  `,
})
export class InstallHint {
  protected readonly install = inject(InstallPrompt);
  protected readonly t = inject(I18n).t;
}
