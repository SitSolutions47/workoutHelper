import { Component, computed, inject } from '@angular/core';
import { CurrentDay } from '../../../core/date/current-day';
import { saveFile } from '../../../core/files/save-file';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { buildCalendar } from '../model/calendar-file';
import { itemsOn, weekdayOf } from '../model/plan-item';
import { PlanDialog } from '../plan-dialog/plan-dialog';
import { PlannedTraining, WeeklyPlan } from '../services/weekly-plan';

const REMINDER_MINUTES = [0, 10, 30, 60, 120] as const;

/** The trainings of every week, by day, and a way to be reminded of them. */
@Component({
  selector: 'app-plan-page',
  imports: [Icon, PageHeader, PlanDialog, SelectField],
  template: `
    <app-page-header [heading]="t().plan.heading" backLink="/" />
    <app-plan-dialog #dialog />

    <main class="page">
      <p class="hint">{{ t().plan.hint }}</p>
      @for (day of days(); track $index) {
        <section
          class="card day"
          [class.day--today]="day.isToday"
          [attr.aria-labelledby]="'day-' + $index"
          [attr.aria-current]="day.isToday ? 'date' : null"
        >
          <div class="day-header">
            <h2 class="day-name" [id]="'day-' + $index">
              {{ day.name }}
              @if (day.isToday) {
                <span class="today">{{ t().plan.today }}</span>
              }
            </h2>
            <button
              type="button"
              class="icon-button"
              [disabled]="plan.isFull()"
              [attr.aria-label]="t().plan.addFor(day.name)"
              (click)="dialog.add($index)"
            >
              <app-icon name="add" />
            </button>
          </div>
          @if (day.trainings.length > 0) {
            <ul class="trainings" role="list">
              @for (training of day.trainings; track training.item.id) {
                <li class="training">
                  <button
                    type="button"
                    class="training-main"
                    aria-haspopup="dialog"
                    (click)="dialog.edit(training.item)"
                  >
                    <span class="entry-title">{{ training.title }}</span>
                    <span class="entry-meta">{{ facts(training) }}</span>
                  </button>
                  @if (training.start; as start) {
                    <button
                      type="button"
                      class="icon-button start"
                      [attr.aria-label]="t().common.start(training.title)"
                      (click)="start()"
                    >
                      <app-icon name="play" />
                    </button>
                  }
                </li>
              }
            </ul>
          }
        </section>
      }

      @if (plan.items().length > 0) {
        <section class="card reminders" aria-labelledby="reminders-heading">
          <h2 id="reminders-heading" class="section-heading">{{ t().plan.reminders }}</h2>
          <p class="hint">{{ t().plan.remindersHint }}</p>
          <app-select-field
            [(value)]="plan.reminderMinutes"
            [label]="t().plan.remindMe"
            [options]="reminderOptions()"
          />
          <button
            type="button"
            class="button button--secondary"
            [disabled]="timed().length === 0"
            aria-describedby="reminders-missing"
            (click)="exportCalendar()"
          >
            <app-icon name="calendar" />
            {{ t().plan.toCalendar }}
          </button>
          <p id="reminders-missing" class="hint">{{ missingText() }}</p>
        </section>
      }
    </main>
  `,
  styleUrl: './plan-page.scss',
})
export class PlanPage {
  protected readonly plan = inject(WeeklyPlan);
  private readonly currentDay = inject(CurrentDay);
  protected readonly t = inject(I18n).t;

  protected readonly days = computed(() => {
    const today = weekdayOf(this.currentDay.date());
    return this.t().plan.days.map((name, day) => ({
      name,
      isToday: day === today,
      trainings: itemsOn(this.plan.items(), day).map((item) => this.plan.describe(item)),
    }));
  });

  protected readonly reminderOptions = computed<SelectOption<number>[]>(() =>
    REMINDER_MINUTES.map((value) => ({ value, label: this.t().plan.reminderText(value) })),
  );
  protected readonly timed = computed(() => this.plan.items().filter((item) => item.time !== ''));
  protected readonly missingText = computed(() => {
    const missing = this.plan.items().length - this.timed().length;
    return missing > 0 ? this.t().plan.withoutTime(missing) : '';
  });

  protected facts({ item, seconds }: PlannedTraining): string {
    const t = this.t();
    return [item.time && t.plan.at(item.time), seconds > 0 && t.units.roughDuration(seconds)]
      .filter(Boolean)
      .join(' · ');
  }

  protected exportCalendar(): void {
    const calendar = buildCalendar(
      this.timed().map((item) => {
        const { title, seconds } = this.plan.describe(item);
        return { id: item.id, day: item.day, time: item.time, title, seconds };
      }),
      {
        now: new Date(),
        reminderMinutes: this.plan.reminderMinutes(),
        url: document.baseURI,
      },
    );
    const name = `${this.t().plan.heading}.ics`;
    saveFile(new File([calendar], name, { type: 'text/calendar' }));
  }
}
