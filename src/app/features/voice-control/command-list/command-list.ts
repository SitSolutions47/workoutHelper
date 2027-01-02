import { Component, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';

export interface CommandGroup {
  readonly heading: string;
  readonly commands: readonly { readonly say: string; readonly does: string }[];
}

/** Everything that can be said on a page. */
@Component({
  selector: 'app-command-list',
  template: `
    <section class="card" aria-labelledby="commands-heading">
      <h2 id="commands-heading" class="section-heading">{{ t().listener.commandsHeading }}</h2>
      @for (group of groups(); track group.heading) {
        <h3 class="commands-heading">{{ group.heading }}</h3>
        <dl class="commands">
          @for (command of group.commands; track command.say) {
            <div>
              <dt class="command-say">{{ command.say }}</dt>
              <dd class="command-does">{{ command.does }}</dd>
            </div>
          }
        </dl>
      }
    </section>
  `,
  styles: `
    .commands {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      margin: 0.75rem 0 0;
    }

    // Sets the groups of commands apart.
    .commands-heading {
      margin: 1.5rem 0 0;
      color: var(--color-text-muted);
      font-size: 0.9375rem;
      font-weight: 600;

      &:first-of-type {
        margin-top: 0.75rem;
      }
    }

    .command-say {
      font-weight: 700;
      overflow-wrap: anywhere;
    }

    .command-does {
      margin: 0;
      color: var(--color-text-muted);
    }
  `,
})
export class CommandList {
  readonly groups = input.required<readonly CommandGroup[]>();

  protected readonly t = inject(I18n).t;
}
