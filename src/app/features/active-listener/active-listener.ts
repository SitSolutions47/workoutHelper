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
    const t = this.t().listener;
    const clock = this.clock;
    switch (clock.status()) {
      case 'idle':
        return t.idleHint;
      case 'finished':
        return clock.phase() === 'work' ? t.timeUp : t.restOver;
      case 'paused':
        return t.paused;
    }
    if (clock.mode() === 'timer') {
      return t.of(formatClock(clock.duration()));
    }
    return clock.laps().length > 0 ? t.total(formatClock(Math.floor(clock.total()))) : '';
  });

  /** Announces the end of a countdown, which, unlike commands, happens without user action. */
  protected readonly endAnnouncement = computed(() =>
    this.clock.status() === 'finished' ? this.detail() : '',
  );

  protected readonly progressTransform = computed(() => {
    const duration = this.clock.duration();
    return this.clock.mode() === 'timer' && duration > 0
      ? `scaleX(${Math.min(1, this.clock.elapsed() / duration)})`
      : undefined;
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
      case 'timer':
        return clock.startTimer(command.seconds)
          ? t.timer(duration(clock.duration()))
          : t.needsDuration;
      case 'rest':
        clock.startRest(command.seconds);
        return t.rest(duration(command.seconds));
      case 'stopwatch':
        clock.startStopwatch();
        return t.stopwatch;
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
