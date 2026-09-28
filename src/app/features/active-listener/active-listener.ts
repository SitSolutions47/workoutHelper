import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { SoundPlayer } from '../../core/audio/sound-player';
import { formatClock } from '../../core/format/format-clock';
import { I18n } from '../../core/i18n/i18n';
import { SpeechRecognizer } from '../../core/speech/speech-recognizer';
import { ScreenWakeLock } from '../../core/wake-lock/screen-wake-lock';
import { Icon } from '../../shared/icon/icon';
import { PageHeader } from '../../shared/page-header/page-header';
import { parseSpokenDuration, tokenize } from './model/spoken-duration';
import { VoiceCommand, parseVoiceCommand } from './model/voice-command';
import { ListenerClock } from './services/listener-clock';

interface Feedback {
  /** What was heard; absent for taps on the on-screen controls. */
  readonly heard?: string;
  readonly message: string;
  readonly understood: boolean;
}

/** A timer and stopwatch controlled by voice commands. Leaving the page stops both. */
@Component({
  selector: 'app-active-listener',
  imports: [Icon, PageHeader],
  providers: [ListenerClock],
  templateUrl: './active-listener.html',
  styleUrl: './active-listener.scss',
})
export class ActiveListener {
  private readonly i18n = inject(I18n);
  private readonly player = inject(SoundPlayer);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly recognizer = inject(SpeechRecognizer);
  protected readonly clock = inject(ListenerClock);
  protected readonly t = this.i18n.t;

  protected readonly supported = this.recognizer.supported;
  protected readonly listening = this.recognizer.listening;
  protected readonly error = this.recognizer.error;
  protected readonly feedback = signal<Feedback | undefined>(undefined);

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
        return t.withRound(t.stopwatch, this.clock.round());
      case 'timer':
        return this.clock.phase() === 'rest' ? t.rest : t.withRound(t.timer, this.clock.round());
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
      t.programRound(formatClock(program.workSeconds)),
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

  /** The time last spoken by the app, which the microphone may pick up again. */
  private spokenSeconds: number | undefined;

  constructor() {
    // Browsers stop recognition and throttle timers once the screen locks.
    effect(() => {
      const keepAwake = this.listening() || this.clock.status() === 'running';
      void (keepAwake ? this.wakeLock.request() : this.wakeLock.release());
    });
    inject(DestroyRef).onDestroy(() => {
      this.recognizer.stop();
      void this.wakeLock.release();
    });
  }

  protected toggleListening(): void {
    if (this.listening()) {
      this.recognizer.stop();
      return;
    }
    this.clock.prepare();
    this.feedback.set(undefined);
    this.recognizer.start(this.i18n.locale(), (alternatives) => this.hear(alternatives));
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

  private control(command: VoiceCommand): void {
    this.clock.prepare();
    this.feedback.set({ message: this.execute(command), understood: true });
  }

  /** Runs the first alternative transcript that reads as a command. */
  private hear(alternatives: readonly string[]): void {
    for (const heard of alternatives) {
      const command = parseVoiceCommand(heard);
      if (command) {
        this.feedback.set({ heard, message: this.execute(command), understood: true });
        return;
      }
    }
    if (this.isOwnSpeech(alternatives)) {
      return;
    }
    this.feedback.set({
      heard: alternatives[0],
      message: this.t().listener.notUnderstood,
      understood: false,
    });
  }

  /** Carries out a command and describes the outcome. */
  private execute(command: VoiceCommand): string {
    const t = this.t().listener.feedback;
    const duration = this.t().units.duration;
    const clock = this.clock;
    switch (command.kind) {
      case 'timer': {
        const started = clock.startTimer({
          workSeconds: command.seconds,
          restSeconds: command.restSeconds,
          switchSeconds: command.switchSeconds,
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
      case 'time':
        return this.announceTime();
    }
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
      t.timer(duration(program.workSeconds)),
      program.restSeconds > 0 ? t.withRest(duration(program.restSeconds)) : '',
      program.switchSeconds > 0 ? t.withSwitch(duration(program.switchSeconds)) : '',
    ]
      .filter((part) => part !== '')
      .join(', ');
  }

  /** Speaks what's left of a countdown, or the stopwatch's round time. */
  private announceTime(): string {
    const clock = this.clock;
    if (clock.status() === 'idle') {
      return this.t().listener.feedback.nothingRunning;
    }
    const seconds =
      clock.mode() === 'timer' ? Math.ceil(clock.remaining() - 0.001) : Math.floor(clock.elapsed());
    // Only the duration, without command words, so hearing itself can't trigger a command.
    const text = this.t().units.duration(seconds);
    this.player.speak(text, this.i18n.locale());
    this.spokenSeconds = seconds;
    return text;
  }

  /** Whether the phrase is the echo of the time the app just spoke, which isn't worth a reply. */
  private isOwnSpeech(alternatives: readonly string[]): boolean {
    const spoken = this.spokenSeconds;
    this.spokenSeconds = undefined;
    return (
      spoken !== undefined &&
      alternatives.some((heard) => parseSpokenDuration(tokenize(heard)) === spoken)
    );
  }
}
