import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { totalPunches } from '../../punch-counter/model/punches';
import { ExportMenu } from '../../workout-log/export-menu/export-menu';
import { describeTotals } from '../../workout-log/model/describe-set';
import {
  EFFORTS,
  LogEntry,
  groupByMonth,
  startOfWeek,
  sumEntries,
  weekDays,
} from '../model/log-entry';
import { TrainingLog } from '../services/training-log';

/** Start page of the training log: this week at a glance, then every training by month. */
@Component({
  selector: 'app-log-page',
  imports: [ExportMenu, Icon, PageHeader, RouterLink],
  templateUrl: './log-page.html',
  styleUrl: './log-page.scss',
})
export class LogPage {
  private readonly log = inject(TrainingLog);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly efforts = EFFORTS;

  private readonly formats = computed(() => {
    const locale = this.i18n.locale();
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, options);
    return {
      shortDay: format({ weekday: 'short' }),
      longDay: format({ weekday: 'long' }),
      month: format({ month: 'long', year: 'numeric' }),
      date: format({ weekday: 'short', day: 'numeric', month: 'short' }),
      time: format({ hour: 'numeric', minute: '2-digit' }),
    };
  });

  protected readonly week = computed(() => {
    const now = new Date();
    const monday = startOfWeek(now);
    const entries = this.log.entries().filter((entry) => entry.startedAt >= monday.getTime());
    const totals = sumEntries(entries);
    const t = this.t();
    const { shortDay, longDay } = this.formats();
    return {
      days: weekDays(entries, monday, now).map((day) => {
        const name = longDay.format(day.date);
        return {
          ...day,
          label: shortDay.format(day.date).slice(0, 2),
          text: day.trained ? t.log.dayTrained(name) : t.log.dayFree(name),
        };
      }),
      trainings: totals.trainings,
      duration: t.units.roughDuration(totals.seconds),
      rounds: totals.rounds,
    };
  });

  protected readonly months = computed(() => {
    const { month } = this.formats();
    return groupByMonth(this.log.entries()).map((group) => ({
      key: group.month.getTime(),
      name: month.format(group.month),
      entries: group.entries.map((entry) => this.describe(entry)),
    }));
  });

  /** Trainings with exercises, which can be exported. */
  protected readonly workoutLogs = computed(() =>
    this.log.entries().filter((entry) => entry.exercises?.length),
  );

  private describe(entry: LogEntry) {
    const t = this.t();
    const { date, time } = this.formats();
    const rounds =
      entry.rounds < entry.plannedRounds
        ? t.log.roundsOf(entry.rounds, entry.plannedRounds)
        : entry.rounds > 0
          ? t.units.rounds(entry.rounds)
          : '';
    const hits = totalPunches(entry.punches ?? []);
    const punches = hits > 0 ? `${hits} ${t.punches.hits(hits)}` : '';
    const sets = entry.exercises?.length
      ? describeTotals(entry.exercises, t, { isShort: true })
      : '';
    return {
      id: entry.id,
      title: entry.title || t.log.untitled,
      when: `${date.format(entry.startedAt)}, ${time.format(entry.startedAt)}`,
      facts: [t.units.roughDuration(entry.seconds), rounds, punches, sets]
        .filter(Boolean)
        .join(' · '),
      effort: entry.effort,
      effortText: entry.effort ? t.log.effortText(t.log.effortOptions[entry.effort]) : '',
      note: entry.note,
      details: entry.details
        .filter((detail) => detail.value.trim() !== '')
        .map((detail) => [detail.label.trim(), detail.value.trim()].filter(Boolean).join(': ')),
    };
  }
}
