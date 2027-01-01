import { Service, computed, effect, inject, signal, untracked } from '@angular/core';
import { SessionPart } from '../../sound-timer/model/session-program';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { VoiceControl } from '../../voice-control/services/voice-control';
import { RoundPunches } from '../model/punches';
import { HitListener } from './hit-listener';
import { PunchSettings } from './punch-settings';

/**
 * Counts the hits in the rounds of a training and adds them to its log entry. Voice control needs
 * the microphone for itself, so nothing is counted while it listens.
 */
@Service()
export class TrainingPunches {
  private readonly session = inject(TimerSession);
  private readonly listener = inject(HitListener);
  private readonly voice = inject(VoiceControl);
  private readonly settings = inject(PunchSettings);

  /** Hits by part and round, and the training they belong to. Each start has its own parts. */
  private readonly all = signal<{
    readonly training: readonly SessionPart[];
    readonly rounds: ReadonlyMap<string, RoundPunches>;
  }>({ training: [], rounds: new Map() });
  private readonly counted = computed<ReadonlyMap<string, RoundPunches>>(() =>
    this.all().training === this.session.parts() ? this.all().rounds : new Map(),
  );
  readonly rounds = computed(() => [...this.counted().values()]);

  /** The round and its second that were reached last. */
  private position: { readonly round?: string; readonly seconds: number } = { seconds: 0 };

  /** A training of another device is counted there. */
  readonly isOn = computed(() => this.settings.isOn() && !this.session.isMirror());
  /** Why nothing is counted right now, although it's turned on. */
  readonly problem = computed<'denied' | 'unsupported' | 'voice' | undefined>(() => {
    const status = this.listener.status();
    return status === 'denied' || status === 'unsupported'
      ? status
      : this.voice.listening()
        ? 'voice'
        : undefined;
  });

  private readonly round = computed(() => {
    const phase = this.session.phase();
    return phase?.kind === 'work' ? `${this.session.partIndex()}-${phase.round}` : undefined;
  });
  /** Hits in the current round, or in the one before the break. */
  readonly current = computed<RoundPunches | undefined>(() => {
    const round = this.round();
    return round === undefined ? this.rounds().at(-1) : this.counted().get(round);
  });

  private readonly isActive = computed(() => {
    const status = this.session.status();
    return status === 'running' || status === 'paused';
  });

  constructor() {
    this.session.logAlso(() => {
      const punches = this.rounds();
      return punches.some(({ count }) => count > 0) ? { punches } : {};
    });
    effect(() => {
      const isListening = this.isActive() && this.isOn() && !this.voice.listening();
      untracked(() => {
        if (isListening) {
          void this.listener.start({ hit: () => this.count() });
        } else {
          this.listener.stop();
        }
      });
    });
    const wholeSeconds = computed(() => {
      const phase = this.session.phase();
      return phase ? Math.floor(phase.end - phase.start - this.session.phaseRemaining()) : 0;
    });
    effect(() => {
      const seconds = wholeSeconds();
      const round = this.round();
      untracked(() => this.follow(round, seconds));
    });
  }

  /** Only the time in which hits could be heard counts for the pace. */
  private follow(round: string | undefined, seconds: number): void {
    const before = this.position.round === round ? this.position.seconds : 0;
    this.position = { round, seconds };
    if (round === undefined || seconds === before) {
      return;
    }
    if (seconds < before) {
      // The user went back to do this round again.
      this.change(round, () => ({ count: 0, seconds: 0 }));
    } else if (this.listener.status() === 'on') {
      this.change(round, (punches) => ({
        ...punches,
        seconds: punches.seconds + seconds - before,
      }));
    }
  }

  private count(): void {
    const round = this.round();
    if (round !== undefined && this.session.status() === 'running') {
      this.change(round, (punches) => ({ ...punches, count: punches.count + 1 }));
    }
  }

  private change(round: string, change: (punches: RoundPunches) => RoundPunches): void {
    const counted = this.counted();
    this.all.set({
      training: this.session.parts(),
      rounds: new Map(counted).set(round, change(counted.get(round) ?? { count: 0, seconds: 0 })),
    });
  }
}
