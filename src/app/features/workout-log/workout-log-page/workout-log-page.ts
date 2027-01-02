import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { Icon } from '../../../shared/icon/icon';
import { NameDialog } from '../../../shared/name-dialog/name-dialog';
import { PageHeader } from '../../../shared/page-header/page-header';
import { ListenerModes } from '../../active-listener/listener-modes/listener-modes';
import { TrainingLog } from '../../training-log/services/training-log';
import { CommandList } from '../../voice-control/command-list/command-list';
import { ListenCard } from '../../voice-control/listen-card/listen-card';
import { VoiceControl } from '../../voice-control/services/voice-control';
import { phaseStart } from '../model/active-workout';
import {
  describeTotals,
  describeValues,
  exerciseLabel,
  nextSetLabel,
  setLabel,
} from '../model/describe-set';
import { LogCommand } from '../model/log-command';
import { SET_LIMITS } from '../model/logged-exercise';
import { ExerciseList } from '../exercise-list/exercise-list';
import { ExportMenu } from '../export-menu/export-menu';
import { LogCommands } from '../services/log-commands';
import { WorkoutRecorder } from '../services/workout-recorder';

const TICK_MS = 200;

/** What the clock shows: the time of the set or pause that is going on. */
interface ClockDisplay {
  readonly tone: 'idle' | 'work' | 'rest' | 'done';
  readonly label: string;
  readonly clock: string;
  readonly detail: string;
}

/** The Active Listener's log mode: writes down exercises, sets and pauses while they're done. */
@Component({
  selector: 'app-workout-log-page',
  imports: [
    CommandList,
    ExerciseList,
    ExportMenu,
    Icon,
    ListenCard,
    ListenerModes,
    NameDialog,
    PageHeader,
    RouterLink,
  ],
  templateUrl: './workout-log-page.html',
  styleUrl: './workout-log-page.scss',
})
export class WorkoutLogPage {
  protected readonly recorder = inject(WorkoutRecorder);
  private readonly commands = inject(LogCommands);
  private readonly voice = inject(VoiceControl);
  private readonly log = inject(TrainingLog);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(I18n).t;
  protected readonly nameLimit = SET_LIMITS.exerciseName;
  protected readonly exerciseNames = this.log.exerciseNames;

  private readonly time = signal(Date.now());
  /** Seconds since the workout started. */
  private readonly now = computed(() => {
    const startedAt = this.recorder.active()?.startedAt ?? this.time();
    return Math.max(0, (this.time() - startedAt) / 1000);
  });
  /** Until the planned end of the set or pause; negative after that, undefined without one. */
  private readonly remaining = computed(() => {
    const goal = this.recorder.active()?.goal;
    return goal && goal.from + goal.seconds - this.now();
  });
  private readonly isGoalOver = computed(() => (this.remaining() ?? 1) <= 0);

  protected readonly display = computed<ClockDisplay>(() => {
    const t = this.t().workoutLog;
    const active = this.recorder.active();
    const last = this.recorder.lastSet();
    if (!active) {
      return { tone: 'idle', label: this.t().listener.idle, clock: '0:00', detail: t.idleHint };
    }
    const exercise = this.recorder.currentExercise();
    const name = exercise ? exerciseLabel(exercise, active.current, this.t()) : '';
    if (!last) {
      const clock = formatClock(Math.floor(this.now()));
      return { tone: 'idle', label: name || t.running, clock, detail: t.readyHint };
    }
    const isSet = last.set.to === undefined;
    const remaining = this.remaining();
    const isOver = this.isGoalOver();
    const clock = formatClock(
      remaining === undefined || isOver
        ? Math.floor(this.now() - phaseStart(active))
        : // Rounded up like any countdown, so that it reaches 0:00 at the end.
          Math.ceil(remaining - 0.001),
    );
    if (isSet) {
      const label = setLabel(active.exercises[last.exercise].sets, last.index, this.t());
      const values = describeValues(last.set, this.t());
      const detail = [label, isOver ? t.timeUp : values].filter(Boolean).join(' · ');
      return { tone: isOver ? 'done' : 'work', label: name, clock, detail };
    }
    const next = nextSetLabel(exercise?.sets ?? [], 'work', this.t());
    return {
      tone: isOver ? 'done' : 'rest',
      label: isOver ? t.restOver : t.rest,
      clock,
      detail: t.nextUp([name, next].filter(Boolean).join(', ')),
    };
  });

  protected readonly total = computed(() =>
    this.recorder.lastSet()
      ? this.t().workoutLog.total(formatClock(Math.floor(this.now())))
      : undefined,
  );

  /** What happens without a command. */
  protected readonly announcement = computed(() => {
    const t = this.t().workoutLog;
    if (!this.isGoalOver()) {
      return '';
    }
    return this.recorder.phase() === 'set' ? t.timeUp : t.restOver;
  });

  protected readonly saved = computed(() => {
    const entry = this.log.find(this.recorder.finished()?.entryId ?? '');
    return (
      entry && {
        id: entry.id,
        title: entry.title,
        facts: [formatClock(entry.seconds), describeTotals(entry.exercises ?? [], this.t())].join(
          ' · ',
        ),
        entry,
      }
    );
  });

  private readonly nameDialog = viewChild.required(NameDialog);

  constructor() {
    const disconnect = this.voice.connect({
      strict: false,
      busy: () => (this.recorder.active() ? this.t().workoutLog.feedback.busy : undefined),
      interpret: (transcripts) => {
        const outcome = this.commands.interpret(transcripts);
        if (outcome?.toClock) {
          void this.router.navigateByUrl('/listen', { replaceUrl: true });
        }
        return outcome;
      },
      // Commands for the clock mean nothing here.
      execute: () => undefined,
    });
    effect((onCleanup) => {
      if (this.recorder.active()) {
        this.time.set(Date.now());
        const handle = setInterval(() => this.time.set(Date.now()), TICK_MS);
        onCleanup(() => clearInterval(handle));
      }
    });
    // Browsers hold timers back once the screen locks, and with them the signal at the end.
    effect(() => {
      const isCounting = this.recorder.active()?.goal !== undefined && !this.isGoalOver();
      void (isCounting ? this.wakeLock.request(this) : this.wakeLock.release(this));
    });
    inject(DestroyRef).onDestroy(() => {
      disconnect();
      void this.wakeLock.release(this);
    });
  }

  /** Does what a button stands for, just like the voice command. */
  protected run(command: LogCommand): void {
    this.recorder.prepare();
    this.voice.show(this.commands.run(command) ?? '');
  }

  protected start(): void {
    this.run({ kind: 'start', title: '' });
    this.focusAfterRender('.controls .button');
  }

  protected end(): void {
    this.run({ kind: 'end' });
    this.focusAfterRender('#saved-heading, .controls .button');
  }

  protected nameExercise(): void {
    const t = this.t().workoutLog;
    this.nameDialog().open({
      title: t.newExercise,
      label: t.exerciseName,
      required: t.exerciseNameRequired,
    });
  }

  protected discard(): void {
    const undo = this.recorder.discard();
    const t = this.t();
    this.toaster.show({
      message: t.workoutLog.discarded,
      action: { label: t.common.undo, run: undo },
      focusAction: true,
    });
  }

  /** The button that was used is gone. */
  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => {
        const elements = this.element.nativeElement.querySelectorAll<HTMLElement>(selector);
        elements[elements.length - 1]?.focus();
      },
      { injector: this.injector },
    );
  }
}
