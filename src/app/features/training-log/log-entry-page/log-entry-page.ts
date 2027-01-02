import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { FormField, applyEach, form, max, maxLength, min, validate } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Stepper } from '../../../shared/stepper/stepper';
import { PunchChart } from '../../punch-counter/punch-chart/punch-chart';
import { ExerciseList } from '../../workout-log/exercise-list/exercise-list';
import { ExportMenu } from '../../workout-log/export-menu/export-menu';
import { LoggedExercise } from '../../workout-log/model/logged-exercise';
import { EFFORTS, Effort, LOG_LIMITS, LogDetail, LogEntry } from '../model/log-entry';
import { TrainingLog } from '../services/training-log';

interface EntryModel {
  title: string;
  /** Local time as `yyyy-mm-ddThh:mm`, the format of the browser's date field. */
  startedAt: string;
  minutes: number;
  rounds: number;
  note: string;
  details: LogDetail[];
}

const NEW_ENTRY_MINUTES = 60;

/**
 * Shows and edits a training in the log. Changes are saved right away; a new training is added
 * with the first change, so just looking at the page leaves nothing behind.
 */
@Component({
  selector: 'app-log-entry-page',
  imports: [ExerciseList, ExportMenu, FormField, Icon, PageHeader, PunchChart, Stepper],
  templateUrl: './log-entry-page.html',
  styleUrl: './log-entry-page.scss',
})
export class LogEntryPage {
  /** Route parameter; undefined for a new training. */
  readonly id = input<string>();
  /** Query parameter with the title of a new training, e.g. a planned one. */
  readonly training = input<string>();

  private readonly log = inject(TrainingLog);
  private readonly router = inject(Router);
  private readonly backNavigation = inject(BackNavigation);
  private readonly toaster = inject(Toaster);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(I18n).t;
  protected readonly limits = LOG_LIMITS;
  protected readonly efforts = EFFORTS;

  /** Set once a new training was added. */
  private readonly entryId = linkedSignal(() => this.id());
  private readonly initial = linkedSignal(() => toModel(this.findInitial(), this.training()));
  private readonly model = linkedSignal(() => this.initial());
  protected readonly effort = linkedSignal(() => this.findInitial()?.effort);
  private readonly initialEffort = linkedSignal(() => this.findInitial()?.effort);

  protected readonly entryForm = form(this.model, (path) => {
    maxLength(path.title, LOG_LIMITS.title);
    validate(path.startedAt, ({ value }) =>
      Number.isNaN(Date.parse(value())) ? { kind: 'date' } : undefined,
    );
    min(path.minutes, LOG_LIMITS.minutes.min);
    max(path.minutes, LOG_LIMITS.minutes.max);
    min(path.rounds, LOG_LIMITS.rounds.min);
    max(path.rounds, LOG_LIMITS.rounds.max);
    maxLength(path.note, LOG_LIMITS.note);
    applyEach(path.details, (detail) => {
      maxLength(detail.label, LOG_LIMITS.detailLabel);
      maxLength(detail.value, LOG_LIMITS.detailValue);
    });
  });
  protected readonly canAddDetail = computed(
    () => this.model().details.length < LOG_LIMITS.details,
  );
  protected readonly punches = computed(() => this.log.find(this.entryId() ?? '')?.punches);
  protected readonly exercises = computed(() => this.log.find(this.entryId() ?? '')?.exercises);
  protected readonly isSaved = computed(() => this.entryId() !== undefined);
  protected readonly noteCount = computed(() =>
    this.t().common.characterCount(this.model().note.length, LOG_LIMITS.note),
  );
  protected readonly detailLabels = this.log.detailLabels;

  constructor() {
    effect(() => {
      const model = this.model();
      const effort = this.effort();
      untracked(() => {
        if (model !== this.initial() || effort !== this.initialEffort()) {
          this.save();
        }
      });
    });
  }

  protected addDetail(): void {
    this.changeDetails((details) => [...details, { label: '', value: '' }]);
    this.focusAfterRender('.detail:last-of-type input');
  }

  protected removeDetail(index: number): void {
    this.changeDetails((details) => details.filter((_, i) => i !== index));
    this.focusAfterRender('#details-heading');
  }

  protected changeExercises(exercises: readonly LoggedExercise[]): void {
    this.log.update(this.entryId() ?? '', { exercises });
  }

  protected openExport(menu: ExportMenu): void {
    const entry = this.log.find(this.entryId() ?? '');
    if (entry) {
      menu.open([entry]);
    }
  }

  protected done(): void {
    if (!this.isSaved()) {
      this.save();
    }
    this.backNavigation.back('/log');
  }

  protected remove(): void {
    const entry = this.log.find(this.entryId() ?? '');
    if (!entry) {
      return;
    }
    void this.router.navigate(['/log'], { replaceUrl: true }).then(() => {
      this.log.remove(entry.id);
      this.toaster.show({
        message: this.t().log.deleted,
        action: { label: this.t().common.undo, run: () => this.log.restore(entry) },
      });
    });
  }

  private save(): void {
    const model = this.model();
    const initial = this.initial();
    const entry = this.log.find(this.entryId() ?? '');
    const startedAt = Date.parse(model.startedAt);
    const changes = {
      title: model.title.trim(),
      // The fields only show whole minutes; untouched ones keep the exact time.
      startedAt:
        entry && (model.startedAt === initial.startedAt || Number.isNaN(startedAt))
          ? entry.startedAt
          : startedAt || Date.now(),
      seconds: entry && model.minutes === initial.minutes ? entry.seconds : model.minutes * 60,
      rounds: model.rounds,
      effort: this.effort(),
      note: model.note,
      // Without the marks the form puts on list items.
      details: model.details.map(({ label, value }) => ({ label, value })),
    };
    if (entry) {
      this.log.update(entry.id, changes);
    } else {
      this.entryId.set(this.log.add({ ...changes, source: 'manual', plannedRounds: 0 }).id);
    }
  }

  private findInitial(): LogEntry | undefined {
    const id = this.id();
    return id === undefined ? undefined : untracked(() => this.log.find(id));
  }

  private changeDetails(change: (details: LogDetail[]) => LogDetail[]): void {
    this.model.update((model) => ({ ...model, details: change(model.details) }));
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.element.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }

  protected selectEffort(effort: Effort | undefined): void {
    this.effort.set(effort);
  }
}

function toModel(entry: LogEntry | undefined, title = ''): EntryModel {
  return {
    title: entry?.title ?? title.slice(0, LOG_LIMITS.title),
    startedAt: toLocalDateTime(new Date(entry?.startedAt ?? Date.now())),
    minutes: entry ? Math.max(1, Math.round(entry.seconds / 60)) : NEW_ENTRY_MINUTES,
    rounds: entry?.rounds ?? 0,
    note: entry?.note ?? '',
    details: (entry?.details ?? []).map((detail) => ({ ...detail })),
  };
}

function toLocalDateTime(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
