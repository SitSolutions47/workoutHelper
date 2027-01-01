import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { WeeklyPlan } from '../services/weekly-plan';

/** What is planned for today. Renders nothing when there is nothing. */
@Component({
  selector: 'app-today-plan',
  imports: [Icon, RouterLink],
  template: `
    @if (plan.today().length > 0) {
      <section aria-labelledby="today-heading">
        <div class="section-header">
          <h2 id="today-heading" class="section-heading">{{ t().plan.todayHeading }}</h2>
          <a class="text-button" routerLink="/plan">{{ t().plan.heading }}</a>
        </div>
        <ul class="list" role="list">
          @for (training of plan.today(); track training.item.id) {
            <li class="entry">
              <div class="entry-main">
                <span class="entry-title">{{ training.title }}</span>
                <span class="entry-meta">
                  {{ training.item.time && t().plan.at(training.item.time) }}
                  @if (training.item.time && training.seconds) {
                    ·
                  }
                  {{ training.seconds ? t().units.roughDuration(training.seconds) : '' }}
                </span>
              </div>
              @if (training.isDone) {
                <p class="done">
                  <app-icon name="check" />
                  {{ t().plan.done }}
                </p>
              } @else if (training.start) {
                <button
                  type="button"
                  class="entry-play"
                  [attr.aria-label]="t().common.start(training.title)"
                  (click)="training.start()"
                >
                  <app-icon name="play" />
                </button>
              } @else {
                <a
                  class="text-button log"
                  routerLink="/log/new"
                  [queryParams]="{ training: training.title }"
                  [attr.aria-label]="t().plan.logLabel(training.title)"
                >
                  {{ t().plan.log }}
                </a>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .done {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      padding-right: 1rem;
      font-weight: 600;
    }
    .log {
      align-self: center;
      margin-right: 0.25rem;
    }
  `,
})
export class TodayPlan {
  protected readonly plan = inject(WeeklyPlan);
  protected readonly t = inject(I18n).t;
}
