import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { REMOTE_ACTIONS, RemoteAction, actionOf } from '../model/remote-keys';
import { RemoteControl } from '../services/remote-control';
import { RemoteSettings } from '../services/remote-settings';

/** Shows which button of a remote does what, and lets the user change it by pressing one. */
@Component({
  selector: 'app-remote-page',
  imports: [Icon, PageHeader],
  template: `
    <app-page-header [heading]="t().remote.heading" backLink="/settings" />

    <main class="page">
      <p class="hint">{{ t().remote.intro }}</p>

      <section class="card stack" aria-labelledby="buttons-heading">
        <h2 id="buttons-heading" class="section-heading">{{ t().remote.buttons }}</h2>
        <p class="hint" role="status">
          @if (pressed(); as key) {
            {{ t().remote.pressed(label(key)) }}
          } @else {
            {{ t().remote.press }}
          }
        </p>
        @if (pressed(); as key) {
          <fieldset class="actions">
            <legend class="visually-hidden">{{ t().remote.actionFor(label(key)) }}</legend>
            @for (action of actions; track action) {
              <label class="action">
                <input
                  type="radio"
                  name="action"
                  [value]="action"
                  [checked]="action === pressedAction()"
                  (change)="assign(key, action)"
                />
                <span>{{ t().remote.actions[action] }}</span>
              </label>
            }
          </fieldset>
        }
      </section>

      @if (assigned().length > 0) {
        <section aria-labelledby="assigned-heading">
          <div class="section-header">
            <h2 id="assigned-heading" class="section-heading">{{ t().remote.assigned }}</h2>
            <button type="button" class="text-button" (click)="settings.reset()">
              {{ t().remote.reset }}
            </button>
          </div>
          <ul class="list" role="list">
            @for (item of assigned(); track item.key) {
              <li class="entry assigned">
                <span class="key">{{ label(item.key) }}</span>
                <span>{{ t().remote.actions[item.action] }}</span>
              </li>
            }
          </ul>
        </section>
      }

      <section class="card stack" aria-labelledby="headset-heading">
        <h2 id="headset-heading" class="section-heading">{{ t().remote.headset }}</h2>
        <label class="toggle-row">
          <span>{{ t().remote.headsetToggle }}</span>
          <input
            #headset
            type="checkbox"
            role="switch"
            class="switch"
            aria-describedby="headset-hint"
            [checked]="settings.headset()"
            (change)="settings.headset.set(headset.checked)"
          />
        </label>
        <p id="headset-hint" class="hint">{{ t().remote.headsetHint }}</p>
      </section>

      <p class="hint limits">
        <app-icon name="volume-up" />
        {{ t().remote.limits }}
      </p>
    </main>
  `,
  styles: `
    .stack {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .actions {
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .action {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3rem;
      cursor: pointer;
    }
    .action input {
      width: 1.375rem;
      height: 1.375rem;
      margin: 0;
      accent-color: var(--color-accent);
    }
    .assigned {
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
      padding: 0.875rem 1rem;
    }
    .key {
      font-weight: 700;
    }
    .limits {
      display: flex;
      gap: 0.75rem;
    }
  `,
})
export class RemotePage {
  protected readonly settings = inject(RemoteSettings);
  protected readonly t = inject(I18n).t;
  protected readonly actions = REMOTE_ACTIONS;

  /** The button pressed last. */
  protected readonly pressed = signal<string | undefined>(undefined);
  protected readonly pressedAction = computed(() => {
    const key = this.pressed();
    return key === undefined ? undefined : actionOf(key, this.settings.keys());
  });
  protected readonly assigned = computed(() =>
    Object.entries(this.settings.keys()).map(([key, action]) => ({ key, action })),
  );

  constructor() {
    const disconnect = inject(RemoteControl).connect((_, key) => {
      this.pressed.set(key);
      return true;
    });
    inject(DestroyRef).onDestroy(disconnect);
  }

  protected assign(key: string, action: RemoteAction): void {
    this.settings.assign(key, action);
  }

  protected label(key: string): string {
    return this.t().remote.keys[key] ?? key;
  }
}
