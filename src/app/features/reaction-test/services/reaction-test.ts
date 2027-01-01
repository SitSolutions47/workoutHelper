import { Service, computed, inject, signal } from '@angular/core';
import { ATTEMPTS, MIN_REACTION_MS, ReactionMode } from '../model/reaction-session';
import { ReactionHistory } from './reaction-history';

/**
 * `waiting` is the time before the signal and `signal` the time after it, `early` and `time` show
 * how an attempt went, and `done` shows the result.
 */
export type ReactionStage = 'idle' | 'waiting' | 'signal' | 'early' | 'time' | 'done';

/** The signal comes at any time in this range, so it can't be anticipated. */
const MIN_WAIT_MS = 1500;
const MAX_WAIT_MS = 5000;
/** How long the outcome of an attempt is shown. */
const PAUSE_MS = 1300;

/** Runs a reaction test of several attempts. Starting too early repeats the attempt. */
@Service()
export class ReactionTest {
  private readonly history = inject(ReactionHistory);

  private readonly _stage = signal<ReactionStage>('idle');
  private readonly _times = signal<readonly number[]>([]);
  readonly stage = this._stage.asReadonly();
  /** Reaction times of this test, in milliseconds. */
  readonly times = this._times.asReadonly();
  /** The number of the current attempt, from 1. */
  readonly attempt = computed(() =>
    Math.min(ATTEMPTS, this._times().length + (this._stage() === 'time' ? 0 : 1)),
  );

  private mode: ReactionMode = 'tap';
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** When the signal could be seen, as for `performance.now()`. */
  private signalAt: number | undefined;

  start(mode: ReactionMode): void {
    this.mode = mode;
    this._times.set([]);
    this.wait();
  }

  stop(): void {
    clearTimeout(this.timer);
    this._stage.set('idle');
  }

  /** Call this once the signal is on the screen. */
  signalShown(at: number): void {
    this.signalAt = at;
  }

  /** `at` is when the tap or the hit was, as for `performance.now()`. */
  react(at: number): void {
    const stage = this._stage();
    if (stage === 'waiting') {
      this.tooEarly();
      return;
    }
    if (stage !== 'signal') {
      return;
    }
    const time = at - (this.signalAt ?? at);
    if (time >= MIN_REACTION_MS) {
      this._times.update((times) => [...times, Math.round(time)]);
      this._stage.set('time');
      this.timer = setTimeout(() => this.proceed(), PAUSE_MS);
    } else if (this.mode === 'tap') {
      this.tooEarly();
    }
    // The microphone may just have heard the signal itself.
  }

  private tooEarly(): void {
    clearTimeout(this.timer);
    this._stage.set('early');
    this.timer = setTimeout(() => this.wait(), PAUSE_MS);
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.signalAt = undefined;
    this._stage.set('waiting');
    const delay = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
    this.timer = setTimeout(() => this._stage.set('signal'), delay);
  }

  private proceed(): void {
    if (this._times().length < ATTEMPTS) {
      this.wait();
    } else {
      this.history.add({ at: Date.now(), mode: this.mode, times: this._times() });
      this._stage.set('done');
    }
  }
}
