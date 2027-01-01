import { DestroyRef, Service, computed, inject, signal } from '@angular/core';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import {
  ROUND_END_SOUND,
  ROUND_START_SOUND,
  SOUNDS_BY_ID,
  toPlayableSound,
} from '../../sound-timer/sounds/sound-catalog';
import { ClockMode } from '../../voice-control/model/voice-command';

const TICK_MS = 100;
/** Signals overdue by more than this (e.g. after the browser throttled the page) stay silent. */
const LATE_TOLERANCE_SECONDS = 1.5;

export type ClockStatus = 'idle' | 'running' | 'paused' | 'finished';
/** A countdown is either a round or the break after it. */
export type ClockPhase = 'work' | 'rest';

/** What the timer counts: rounds, optionally with breaks between them and switches within. */
export interface TimerProgram {
  readonly workSeconds: number;
  /** Break after every round, after which the next round starts by itself; 0 for none. */
  readonly restSeconds: number;
  /** A switch signal every this many seconds within a round; 0 for none. */
  readonly switchSeconds: number;
  /** After this many rounds, the timer is over; 0 to go on until told otherwise. */
  readonly rounds: number;
}

/** Position within the sections a round is split into by switches. */
export interface RoundSection {
  /** Starting at 1. */
  readonly index: number;
  /** Sections per round; `undefined` for the stopwatch, whose rounds have no set length. */
  readonly count: number | undefined;
  /** Seconds until the next switch; `undefined` in a countdown's last section. */
  readonly untilSwitch: number | undefined;
}

/** Sound ids per clock event, from the callout timer's catalog. */
const EVENT_SOUNDS = {
  roundStart: ROUND_START_SOUND.id,
  restStart: ROUND_END_SOUND.id,
  switch: 'signals.double-beep',
  timeUp: ROUND_END_SOUND.id,
  restOver: 'signals.whistle',
  pause: 'signals.beep-low',
  resume: 'signals.beep-high',
  reset: 'signals.beep',
} as const;

type ClockEvent = keyof typeof EVENT_SOUNDS;

/**
 * The voice-controlled clock: a countdown for rounds and breaks, or a stopwatch with rounds.
 * A timer with a break alternates rounds and breaks, for a number of rounds or until told otherwise,
 * and switch signals can split rounds into sections. Every change is confirmed with a sound, since the user may not be
 * looking at the screen. Provided by the page, so leaving the page stops the clock.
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
  private readonly _program = signal<TimerProgram | undefined>(undefined);
  private readonly _cycling = signal(false);
  private readonly _switchSeconds = signal(0);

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
  /** The last timer started, kept after a reset for the next "timer". */
  readonly program = this._program.asReadonly();
  /** Whether rounds and breaks follow each other by themselves. */
  readonly cycling = this._cycling.asReadonly();
  /** Spacing of the switch signals in the running rounds, 0 for none. */
  readonly switchSeconds = this._switchSeconds.asReadonly();
  readonly remaining = computed(() => Math.max(0, this._duration() - this._elapsed()));
  /** Stopwatch time over all rounds. */
  readonly total = computed(
    () => this._laps().reduce((sum, lap) => sum + lap, 0) + this._elapsed(),
  );
  /** Time until all rounds are over; `undefined` if they go on endlessly. */
  readonly totalRemaining = computed(() => {
    const program = this._program();
    if (this._mode() !== 'timer' || !program || program.rounds === 0) {
      return undefined;
    }
    const roundsLeft = Math.max(0, program.rounds - this._round());
    // During a break, that one is already counted.
    const breaksLeft = Math.max(0, roundsLeft - (this._phase() === 'rest' ? 1 : 0));
    return this.remaining() + roundsLeft * program.workSeconds + breaksLeft * program.restSeconds;
  });
  /** Where the current round is between its switches; `undefined` without switches. */
  readonly section = computed<RoundSection | undefined>(() => {
    const every = this._switchSeconds();
    if (every <= 0 || this._phase() !== 'work' || this._status() === 'idle') {
      return undefined;
    }
    const elapsed = this._elapsed();
    const index = Math.floor(elapsed / every) + 1;
    if (this._mode() === 'stopwatch') {
      return { index, count: undefined, untilSwitch: index * every - elapsed };
    }
    const count = Math.ceil(this._duration() / every);
    const current = Math.min(index, count);
    return {
      index: current,
      count,
      untilSwitch: current < count ? current * every - elapsed : undefined,
    };
  });

  private elapsedBeforeResume = 0;
  private resumedAt = 0;
  /** Switches signaled in the current round. */
  private switchesDone = 0;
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
   * Starts a timer. With a round length, it's a new program; without one, the last program runs
   * again with the given changes. Following a finished round or a break, this is the next round.
   * Returns `false` if no round length is known yet.
   */
  startTimer(changes: Partial<TimerProgram> = {}): boolean {
    const last = this._program();
    const program: TimerProgram =
      changes.workSeconds !== undefined
        ? {
            workSeconds: changes.workSeconds,
            restSeconds: changes.restSeconds ?? 0,
            switchSeconds: changes.switchSeconds ?? 0,
            rounds: changes.rounds ?? 0,
          }
        : {
            workSeconds: last?.workSeconds ?? 0,
            restSeconds: changes.restSeconds ?? last?.restSeconds ?? 0,
            switchSeconds: changes.switchSeconds ?? last?.switchSeconds ?? 0,
            rounds: changes.rounds ?? last?.rounds ?? 0,
          };
    if (program.workSeconds <= 0) {
      return false;
    }
    const nextRound =
      this._mode() === 'timer' && (this._phase() === 'rest' || this._status() === 'finished');
    // A set number of rounds is always counted from the first one.
    const round =
      this._mode() !== 'timer' || program.rounds > 0
        ? 1
        : nextRound
          ? this._round() + 1
          : Math.max(1, this._round());
    this._program.set(program);
    this._cycling.set(program.restSeconds > 0 || program.rounds > 1);
    this._switchSeconds.set(program.switchSeconds);
    this._laps.set([]);
    this.begin('timer', 'work', program.workSeconds, round, 'roundStart');
    return true;
  }

  /** Counts a break down now. In a program with breaks, the next round follows it. */
  startRest(seconds: number): boolean {
    if (seconds <= 0) {
      return false;
    }
    const inTimer = this._mode() === 'timer';
    this._cycling.set(inTimer && this._cycling());
    this._laps.set([]);
    this.begin('timer', 'rest', seconds, inTimer ? this._round() : 0, 'restStart');
    return true;
  }

  /** Starts the stopwatch from zero, or resumes it if it's paused. */
  startStopwatch(switchSeconds?: number): void {
    if (this._mode() === 'stopwatch') {
      if (switchSeconds !== undefined) {
        this.setSwitch(switchSeconds);
      }
      this.resume();
      return;
    }
    this._cycling.set(false);
    this._switchSeconds.set(switchSeconds ?? 0);
    this._laps.set([]);
    this.begin('stopwatch', 'work', 0, 1, 'roundStart');
  }

  /** Splits the running rounds by a switch signal every `seconds`. */
  setSwitch(seconds: number): boolean {
    if (this._status() === 'idle' || seconds <= 0) {
      return false;
    }
    this._switchSeconds.set(seconds);
    this.switchesDone = Math.floor(this.currentElapsed() / seconds);
    const program = this._program();
    if (this._mode() === 'timer' && program) {
      this._program.set({ ...program, switchSeconds: seconds });
    }
    return true;
  }

  /** Starts the next round: a new countdown, or the next stopwatch lap. */
  newRound(): boolean {
    switch (this._mode()) {
      case 'stopwatch':
        this._laps.update((laps) => [...laps, this.currentElapsed()]);
        this.begin('stopwatch', 'work', 0, this._round() + 1, 'roundStart');
        return true;
      case 'timer': {
        const workSeconds = this._program()?.workSeconds ?? 0;
        if (workSeconds <= 0) {
          return false;
        }
        this.begin('timer', 'work', workSeconds, this._round() + 1, 'roundStart');
        return true;
      }
      default:
        return false;
    }
  }

  /** Ends the current round or break early. Returns `false` if nothing is counted down. */
  skip(): boolean {
    if (this._mode() !== 'timer' || !this.isActive()) {
      return false;
    }
    this.nextPhase(0);
    return true;
  }

  /**
   * Makes the current countdown longer; one that is over goes on. Returns `false` if there is
   * none.
   */
  extend(seconds: number): boolean {
    if (this._mode() !== 'timer' || seconds <= 0) {
      return false;
    }
    this._duration.update((duration) => duration + seconds);
    if (this._status() === 'finished') {
      this.run();
    }
    return true;
  }

  /**
   * Starts over: the stopwatch from zero, or the current countdown from its full length. Returns
   * `false` if there's nothing to restart.
   */
  restart(target = this._mode()): boolean {
    if (target === 'stopwatch') {
      if (this._mode() !== 'stopwatch') {
        this._cycling.set(false);
        this._switchSeconds.set(0);
      }
      this._laps.set([]);
      this.begin('stopwatch', 'work', 0, 1, 'roundStart');
      return true;
    }
    // Once all of a set number of rounds are over, it's about all of them.
    const isOver = this._status() === 'finished' && (this._program()?.rounds ?? 0) > 0;
    if (target === 'timer' && this._mode() === 'timer' && !isOver) {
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

  /** Stops and clears the clock. The last timer is kept for the next "timer". */
  reset(): boolean {
    if (this._status() === 'idle') {
      return false;
    }
    this.clearTick();
    this._mode.set(undefined);
    this._status.set('idle');
    this._cycling.set(false);
    this._switchSeconds.set(0);
    this._laps.set([]);
    this.enter('work', 0, 0, 0);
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
    this.enter(phase, duration, round, 0);
    this.run();
    this.play(event);
  }

  /** Switches to a phase, `carry` seconds into it. */
  private enter(phase: ClockPhase, duration: number, round: number, carry: number): void {
    this._phase.set(phase);
    this._duration.set(duration);
    this._round.set(round);
    this._elapsed.set(carry);
    this.elapsedBeforeResume = carry;
    this.resumedAt = performance.now();
    this.switchesDone = 0;
  }

  private run(): void {
    this.resumedAt = performance.now();
    this._status.set('running');
    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    let elapsed = this.currentElapsed();
    // A loop, since a throttled page may wake up several phases later.
    while (this._mode() === 'timer' && elapsed >= this._duration()) {
      if (!this.nextPhase(elapsed - this._duration())) {
        return;
      }
      elapsed = this.currentElapsed();
    }
    this._elapsed.set(elapsed);
    this.signalSwitch(elapsed);
  }

  /** Follows a countdown that ran out with a break or the next round. `false` once finished. */
  private nextPhase(overflow: number): boolean {
    const program = this._program();
    const late = overflow > LATE_TOLERANCE_SECONDS;
    const isLast = !!program && program.rounds > 0 && this._round() >= program.rounds;
    if (!this._cycling() || !program || isLast) {
      this.clearTick();
      this.elapsedBeforeResume = this._duration();
      this._elapsed.set(this._duration());
      this._status.set('finished');
      this.play(this._phase() === 'work' ? 'timeUp' : 'restOver', late);
      return false;
    }
    if (this._phase() === 'work' && program.restSeconds > 0) {
      this.enter('rest', program.restSeconds, this._round(), overflow);
      this.play('timeUp', late);
    } else {
      this.enter('work', program.workSeconds, this._round() + 1, overflow);
      this.play('roundStart', late);
    }
    return true;
  }

  private isActive(): boolean {
    return this._status() === 'running' || this._status() === 'paused';
  }

  private signalSwitch(elapsed: number): void {
    const every = this._switchSeconds();
    if (every <= 0 || this._phase() !== 'work') {
      return;
    }
    const switches = Math.floor(elapsed / every);
    if (switches > this.switchesDone) {
      this.switchesDone = switches;
      this.play('switch', elapsed - switches * every > LATE_TOLERANCE_SECONDS);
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

  private play(event: ClockEvent, silent = false): void {
    const sound = this.sound(event);
    if (sound && !silent) {
      this.player.play(sound, 'signals');
    }
  }

  private sound(event: ClockEvent): PlayableSound | undefined {
    const sound = SOUNDS_BY_ID.get(EVENT_SOUNDS[event]);
    return sound && toPlayableSound(sound, this.i18n.language());
  }
}
