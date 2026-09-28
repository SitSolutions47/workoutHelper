import { DestroyRef, Service, computed, inject, signal } from '@angular/core';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import {
  ROUND_END_SOUND,
  ROUND_START_SOUND,
  SOUNDS_BY_ID,
  toPlayableSound,
} from '../../sound-timer/sounds/sound-catalog';
import { ClockMode } from '../model/voice-command';

const TICK_MS = 100;

export type ClockStatus = 'idle' | 'running' | 'paused' | 'finished';
/** A countdown is either a round or the break after it. */
export type ClockPhase = 'work' | 'rest';

/** Sound ids per clock event, from the callout timer's catalog. */
const EVENT_SOUNDS = {
  roundStart: ROUND_START_SOUND.id,
  restStart: 'signals.beep',
  timeUp: ROUND_END_SOUND.id,
  restOver: 'signals.whistle',
  pause: 'signals.beep-low',
  resume: 'signals.beep-high',
  reset: 'signals.double-beep',
} as const;

type ClockEvent = keyof typeof EVENT_SOUNDS;

/**
 * The voice-controlled clock: a countdown for rounds and breaks, or a stopwatch with rounds.
 * Every change is confirmed with a sound, since the user may not be looking at the screen.
 * Provided by the page, so leaving the page stops the clock.
 */
@Service({ autoProvided: false })
export class ListenerClock {
  private readonly player = inject(SoundPlayer);
  private readonly i18n = inject(I18n);

  private readonly _mode = signal<ClockMode | undefined>(undefined);
  private readonly _phase = signal<ClockPhase>('work');
  private readonly _status = signal<ClockStatus>('idle');
  private readonly _duration = signal(0);
  private readonly _elapsed = signal(0);
  private readonly _round = signal(0);
  private readonly _laps = signal<readonly number[]>([]);

  /** `undefined` while idle. */
  readonly mode = this._mode.asReadonly();
  readonly phase = this._phase.asReadonly();
  readonly status = this._status.asReadonly();
  /** Length of the current countdown, in seconds. */
  readonly duration = this._duration.asReadonly();
  /** Seconds into the current round or break. */
  readonly elapsed = this._elapsed.asReadonly();
  /** Current round, starting at 1; 0 during a break that doesn't follow a round. */
  readonly round = this._round.asReadonly();
  /** Times of the finished stopwatch rounds, in seconds. */
  readonly laps = this._laps.asReadonly();
  readonly remaining = computed(() => Math.max(0, this._duration() - this._elapsed()));
  /** Stopwatch time over all rounds. */
  readonly total = computed(
    () => this._laps().reduce((sum, lap) => sum + lap, 0) + this._elapsed(),
  );

  /** Length of the last round countdown, reused by "new round". */
  private workSeconds = 0;
  private elapsedBeforeResume = 0;
  private resumedAt = 0;
  private tickHandle: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearTick());
  }

  /** Unlocks and loads the sounds. Call from a tap handler, as browsers require for audio. */
  prepare(): void {
    this.player.unlock();
    const events = Object.keys(EVENT_SOUNDS) as ClockEvent[];
    void this.player.preload(events.flatMap((event) => this.sound(event) ?? []));
  }

  /**
   * Counts a round down, by default as long as the last one. Following a finished round or a break,
   * this is the next round. Returns `false` if no length is known yet.
   */
  startTimer(seconds = this.workSeconds): boolean {
    if (seconds <= 0) {
      return false;
    }
    const nextRound =
      this._mode() === 'timer' && (this._phase() === 'rest' || this._status() === 'finished');
    const round =
      this._mode() !== 'timer' ? 1 : nextRound ? this._round() + 1 : Math.max(1, this._round());
    this.workSeconds = seconds;
    this._laps.set([]);
    this.begin('timer', 'work', seconds, round, 'roundStart');
    return true;
  }

  startRest(seconds: number): boolean {
    if (seconds <= 0) {
      return false;
    }
    const round = this._mode() === 'timer' ? this._round() : 0;
    this._laps.set([]);
    this.begin('timer', 'rest', seconds, round, 'restStart');
    return true;
  }

  /** Starts the stopwatch from zero, or resumes it if it's paused. */
  startStopwatch(): void {
    if (this._mode() === 'stopwatch') {
      this.resume();
      return;
    }
    this._laps.set([]);
    this.begin('stopwatch', 'work', 0, 1, 'roundStart');
  }

  /** Starts the next round: a new countdown, or the next stopwatch lap. */
  newRound(): boolean {
    switch (this._mode()) {
      case 'stopwatch':
        this._laps.update((laps) => [...laps, this.currentElapsed()]);
        this.begin('stopwatch', 'work', 0, this._round() + 1, 'roundStart');
        return true;
      case 'timer':
        if (this.workSeconds <= 0) {
          return false;
        }
        this.begin('timer', 'work', this.workSeconds, this._round() + 1, 'roundStart');
        return true;
      default:
        return false;
    }
  }

  /**
   * Starts over: the stopwatch from zero, or the current countdown from its full length. Returns
   * `false` if there's nothing to restart.
   */
  restart(target = this._mode()): boolean {
    if (target === 'stopwatch') {
      this._laps.set([]);
      this.begin('stopwatch', 'work', 0, 1, 'roundStart');
      return true;
    }
    if (target === 'timer' && this._mode() === 'timer') {
      const phase = this._phase();
      const event = phase === 'work' ? 'roundStart' : 'restStart';
      this.begin('timer', phase, this._duration(), this._round(), event);
      return true;
    }
    return target === 'timer' && this.startTimer();
  }

  pause(): boolean {
    if (this._status() !== 'running') {
      return false;
    }
    this.elapsedBeforeResume = this.currentElapsed();
    this._elapsed.set(this.elapsedBeforeResume);
    this.clearTick();
    this._status.set('paused');
    this.play('pause');
    return true;
  }

  resume(): boolean {
    if (this._status() !== 'paused') {
      return false;
    }
    this.run();
    this.play('resume');
    return true;
  }

  togglePause(): void {
    if (!this.pause()) {
      this.resume();
    }
  }

  /** Stops and clears the clock. The last round length is kept for the next "timer". */
  reset(): boolean {
    if (this._status() === 'idle') {
      return false;
    }
    this.clearTick();
    this.elapsedBeforeResume = 0;
    this._mode.set(undefined);
    this._phase.set('work');
    this._status.set('idle');
    this._duration.set(0);
    this._elapsed.set(0);
    this._round.set(0);
    this._laps.set([]);
    this.play('reset');
    return true;
  }

  private begin(
    mode: ClockMode,
    phase: ClockPhase,
    duration: number,
    round: number,
    event: ClockEvent,
  ): void {
    this.clearTick();
    this._mode.set(mode);
    this._phase.set(phase);
    this._duration.set(duration);
    this._round.set(round);
    this._elapsed.set(0);
    this.elapsedBeforeResume = 0;
    this.run();
    this.play(event);
  }

  private run(): void {
    this.resumedAt = performance.now();
    this._status.set('running');
    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    const elapsed = this.currentElapsed();
    if (this._mode() === 'timer' && elapsed >= this._duration()) {
      this.clearTick();
      this.elapsedBeforeResume = this._duration();
      this._elapsed.set(this._duration());
      this._status.set('finished');
      this.play(this._phase() === 'work' ? 'timeUp' : 'restOver');
    } else {
      this._elapsed.set(elapsed);
    }
  }

  private currentElapsed(): number {
    return this._status() === 'running'
      ? this.elapsedBeforeResume + (performance.now() - this.resumedAt) / 1000
      : this.elapsedBeforeResume;
  }

  private clearTick(): void {
    clearInterval(this.tickHandle);
    this.tickHandle = undefined;
  }

  private play(event: ClockEvent): void {
    const sound = this.sound(event);
    if (sound) {
      this.player.play(sound);
    }
  }

  private sound(event: ClockEvent): PlayableSound | undefined {
    const sound = SOUNDS_BY_ID.get(EVENT_SOUNDS[event]);
    return sound && toPlayableSound(sound, this.i18n.language());
  }
}
