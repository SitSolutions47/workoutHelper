import { Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { formatClock } from '../../core/format/format-clock';
import { I18n } from '../../core/i18n/i18n';
import { ScreenWakeLock } from '../../core/wake-lock/screen-wake-lock';
import { Icon } from '../../shared/icon/icon';
import { PageHeader } from '../../shared/page-header/page-header';
import { CommandList } from '../voice-control/command-list/command-list';
import { ListenCard } from '../voice-control/listen-card/listen-card';
import { ClockCommand, VoiceControl } from '../voice-control/services/voice-control';
import { WorkoutRecorder } from '../workout-log/services/workout-recorder';
import { ListenerModes } from './listener-modes/listener-modes';
import { ListenerClock } from './services/listener-clock';

/**
 * A timer and stopwatch controlled by voice commands. Leaving the page stops both, but saved timers
 * and workouts can be started from here as well, which are then controlled by voice, too.
 */
@Component({
  selector: 'app-active-listener',
  imports: [CommandList, Icon, ListenCard, ListenerModes, PageHeader],
  providers: [ListenerClock],
  templateUrl: './active-listener.html',
  styleUrl: './active-listener.scss',
})
export class ActiveListener {
  private readonly i18n = inject(I18n);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly router = inject(Router);
  private readonly recorder = inject(WorkoutRecorder);
  protected readonly voice = inject(VoiceControl);
  protected readonly clock = inject(ListenerClock);
  protected readonly t = this.i18n.t;

  /** Names of what can be started by voice. */
  protected readonly ownNames = computed(() => this.startableNames(false));
  protected readonly templateNames = computed(() => this.startableNames(true));

  protected readonly tone = computed(() => {
    switch (this.clock.status()) {
      case 'idle':
        return 'idle';
      case 'finished':
        return 'done';
      default:
        return this.clock.phase();
    }
  });

  protected readonly label = computed(() => {
    const t = this.t().listener;
    switch (this.clock.mode()) {
      case 'stopwatch':
        return `${t.stopwatch} · ${this.roundText()}`;
      case 'timer':
        return this.clock.phase() === 'rest' ? t.rest : `${t.timer} · ${this.roundText()}`;
      default:
        return t.idle;
    }
  });

  protected readonly clockText = computed(() =>
    this.clock.mode() === 'timer'
      ? // Rounded up so a countdown shows 3:00 at its start and 0:00 only when it's over.
        formatClock(Math.ceil(this.clock.remaining() - 0.001))
      : formatClock(Math.floor(this.clock.elapsed())),
  );

  protected readonly detail = computed(() => {
    const t = this.t();
    const clock = this.clock;
    switch (clock.status()) {
      case 'idle':
        return t.listener.idleHint;
      case 'finished':
        return clock.phase() === 'work' ? t.listener.timeUp : t.listener.restOver;
      case 'paused':
        return t.listener.paused;
    }
    if (clock.phase() === 'rest') {
      return clock.cycling() ? t.listener.upNext(clock.round() + 1) : '';
    }
    const section = clock.section();
    const untilSwitch = section?.untilSwitch;
    return [
      section?.count !== undefined ? t.run.intervalOf(section.index, section.count) : '',
      untilSwitch !== undefined
        ? t.run.nextSwitch(formatClock(Math.ceil(untilSwitch - 0.001)))
        : '',
      clock.mode() === 'stopwatch' && clock.laps().length > 0
        ? t.listener.total(formatClock(Math.floor(clock.total())))
        : '',
    ]
      .filter((part) => part !== '')
      .join(' · ');
  });

  /** The timer as understood, e.g. "Runde 3:00 · Pause 1:00 · Wechsel alle 0:30". */
  protected readonly programSummary = computed(() => {
    const clock = this.clock;
    const program = clock.program();
    if (clock.mode() !== 'timer' || !program || (clock.phase() === 'rest' && !clock.cycling())) {
      return '';
    }
    const t = this.t().listener;
    return [
      program.rounds > 0
        ? t.programRounds(program.rounds, formatClock(program.workSeconds))
        : t.programRound(formatClock(program.workSeconds)),
      program.restSeconds > 0 ? t.programRest(formatClock(program.restSeconds)) : '',
      program.switchSeconds > 0 ? t.programSwitch(formatClock(program.switchSeconds)) : '',
    ]
      .filter((part) => part !== '')
      .join(' · ');
  });

  /**
   * Announces what happens without a command: the end of a countdown, and each round and break of
   * a timer that goes on by itself.
   */
  protected readonly announcement = computed(() => {
    if (this.clock.status() === 'finished') {
      return this.detail();
    }
    return this.clock.cycling() ? this.label() : '';
  });

  protected readonly progressTransform = computed(() => {
    const duration = this.clock.duration();
    return this.clock.mode() === 'timer' && duration > 0
      ? `scaleX(${Math.min(1, this.clock.elapsed() / duration)})`
      : undefined;
  });

  /** Positions of the switches on the progress bar, in percent. */
  protected readonly switchMarks = computed(() => {
    const every = this.clock.switchSeconds();
    const duration = this.clock.duration();
    if (this.clock.mode() !== 'timer' || this.clock.phase() !== 'work' || every <= 0) {
      return [];
    }
    return Array.from(
      { length: Math.ceil(duration / every) - 1 },
      (_, i) => (((i + 1) * every) / duration) * 100,
    );
  });

  /** Changes with every switch, to replay the flash that marks it. */
  protected readonly switchFlash = computed(() => {
    const section = this.clock.section();
    return section && section.index > 1 ? [section.index] : [];
  });

  protected readonly laps = computed(() =>
    this.clock.laps().map((seconds, index) => ({
      round: index + 1,
      time: formatClock(Math.floor(seconds)),
    })),
  );

  constructor() {
    const disconnect = this.voice.connect({
      strict: false,
      execute: (command) => this.execute(command),
    });
    // Browsers throttle timers once the screen locks.
    effect(() => {
      const isRunning = this.clock.status() === 'running';
      void (isRunning ? this.wakeLock.request(this) : this.wakeLock.release(this));
    });
    inject(DestroyRef).onDestroy(() => {
      disconnect();
      void this.wakeLock.release(this);
    });
  }

  protected togglePause(): void {
    this.control({ kind: this.clock.status() === 'paused' ? 'resume' : 'pause' });
  }

  protected newRound(): void {
    this.control({ kind: 'new-round' });
  }

  protected reset(): void {
    this.control({ kind: 'reset' });
  }

  private control(command: ClockCommand): void {
    this.clock.prepare();
    this.voice.show(this.execute(command) ?? '');
  }

  private startableNames(templates: boolean): string {
    return this.voice
      .startables()
      .filter((item) => item.isTemplate === templates)
      .map((item) => item.name)
      .join(' · ');
  }

  /** E.g. "Runde 3", or "Runde 3 von 6" if the number of rounds is set. */
  private roundText(): string {
    const round = this.clock.round();
    const rounds = this.clock.program()?.rounds ?? 0;
    return this.clock.mode() === 'timer' && round <= rounds
      ? this.t().run.roundOf(round, rounds)
      : this.t().listener.lap(round);
  }

  /** Carries out a command and describes the outcome; `undefined` if it means nothing here. */
  private execute(command: ClockCommand): string | undefined {
    const t = this.t().listener.feedback;
    const duration = this.t().units.duration;
    const clock = this.clock;
    switch (command.kind) {
      case 'timer': {
        const started = clock.startTimer({
          workSeconds: command.seconds,
          restSeconds: command.restSeconds,
          switchSeconds: command.switchSeconds,
          rounds: command.rounds,
        });
        return started ? this.describeTimer() : t.needsDuration;
      }
      case 'rest':
        clock.startRest(command.seconds);
        return t.rest(duration(command.seconds));
      case 'stopwatch': {
        clock.startStopwatch(command.switchSeconds);
        const every = clock.switchSeconds();
        return every > 0 ? `${t.stopwatch}, ${t.withSwitch(duration(every))}` : t.stopwatch;
      }
      case 'switch':
        return clock.setSwitch(command.seconds)
          ? t.switch(duration(command.seconds))
          : t.nothingRunning;
      case 'restart':
        if (clock.restart(command.target)) {
          return t.restart;
        }
        return command.target === 'timer' ? t.needsDuration : t.nothingRunning;
      case 'pause':
        return clock.pause() || clock.status() === 'paused' ? t.paused : t.nothingRunning;
      case 'resume':
        if (clock.resume()) {
          return t.resumed;
        }
        return clock.status() === 'running' ? t.alreadyRunning : t.nothingRunning;
      case 'new-round':
        if (clock.newRound()) {
          return t.round(clock.round());
        }
        // A break was started before any round, so the round length is unknown.
        return clock.mode() ? t.needsDuration : t.nothingRunning;
      case 'reset':
        clock.reset();
        return t.reset;
      case 'skip':
        return clock.skip() ? this.label() : t.nothingRunning;
      case 'extend':
        return clock.extend(command.seconds)
          ? this.t().voice.extended(duration(command.seconds))
          : this.t().voice.onlyCountdowns;
      case 'which-round':
        return clock.round() > 0 ? this.voice.say(this.roundText()) : t.nothingRunning;
      case 'time':
        return this.announceTime(
          clock.mode() === 'timer' ? Math.ceil(clock.remaining() - 0.001) : clock.elapsed(),
        );
      case 'total':
        return this.announceTime(
          clock.mode() === 'timer'
            ? Math.ceil((clock.totalRemaining() ?? clock.remaining()) - 0.001)
            : clock.total(),
        );
      case 'next-part':
        return undefined;
      case 'log':
        return this.openLog(command.starts);
    }
  }

  /** "Workout starten" continues a paused clock, and otherwise logs a workout. */
  private openLog(starts: boolean): string {
    const t = this.t().workoutLog;
    if (starts && this.clock.resume()) {
      return this.t().listener.feedback.resumed;
    }
    if (starts && this.clock.status() === 'running') {
      return this.t().listener.feedback.alreadyRunning;
    }
    if (starts) {
      this.voice.confirm('high');
      this.recorder.start();
    }
    void this.router.navigateByUrl('/listen/log', { replaceUrl: true });
    return starts ? t.feedback.started : t.heading;
  }

  /** Repeats the started timer as understood, e.g. "Timer: 3 Minuten, Pause 1 Minute". */
  private describeTimer(): string {
    const program = this.clock.program();
    if (!program) {
      return '';
    }
    const t = this.t().listener.feedback;
    const duration = this.t().units.duration;
    return [
      program.rounds > 0
        ? t.timerRounds(program.rounds, duration(program.workSeconds))
        : t.timer(duration(program.workSeconds)),
      program.restSeconds > 0 ? t.withRest(duration(program.restSeconds)) : '',
      program.switchSeconds > 0 ? t.withSwitch(duration(program.switchSeconds)) : '',
    ]
      .filter((part) => part !== '')
      .join(', ');
  }

  /** Speaks what's left of a countdown, or the stopwatch's time. */
  private announceTime(seconds: number): string {
    return this.clock.status() === 'idle'
      ? this.t().listener.feedback.nothingRunning
      : this.voice.say(this.t().units.duration(Math.floor(seconds)));
  }
}
