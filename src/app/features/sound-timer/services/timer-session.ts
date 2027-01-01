import { Service, computed, effect, inject, signal } from '@angular/core';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { SoundChannel } from '../../../core/audio/volume';
import { I18n } from '../../../core/i18n/i18n';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { MediaState, TrainingMedia } from '../../music/services/training-media';
import { LogEntry } from '../../training-log/model/log-entry';
import { TrainingLog } from '../../training-log/services/training-log';
import { StationPosition } from '../model/round-layout';
import { SessionPart, SessionProgram, buildSessionParts } from '../model/session-program';
import {
  CueKind,
  TimerCue,
  TimerPlan,
  intervalAt,
  lengthenPhase,
  phaseAt,
  turnAt,
} from '../model/timer-plan';
import { settingsTitle } from '../model/timer-summary';
import { SPOKEN_TITLE } from '../sounds/sound-catalog';
import { SoundLibrary } from './sound-library';
import { StepTitles } from './step-titles';

const TICK_MS = 50;
/** Cues overdue by more than this (e.g. after the browser throttled the page) are skipped. */
const LATE_TOLERANCE_SECONDS = 1.5;
/** Going back this soon after something started leads to what was before it, as in music apps. */
const GO_BACK_SECONDS = 3;

/** Everything else is said, or stands in for something said. */
const SIGNAL_CUES: readonly CueKind[] = [
  'round-start',
  'interval',
  'countdown',
  'round-end',
  'finish',
];

export type SessionStatus = 'idle' | 'loading' | 'running' | 'paused' | 'finished';

/**
 * Runs a timer or a whole workout: tracks the elapsed time of the current part against its plan,
 * plays the cues, moves on to the next part, and records the training in the log at the end.
 */
@Service()
export class TimerSession {
  private readonly player = inject(SoundPlayer);
  private readonly library = inject(SoundLibrary);
  private readonly stepTitles = inject(StepTitles);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly log = inject(TrainingLog);
  private readonly media = inject(TrainingMedia);
  private readonly i18n = inject(I18n);

  private readonly _status = signal<SessionStatus>('idle');
  private readonly _program = signal<SessionProgram | undefined>(undefined);
  private readonly _parts = signal<readonly SessionPart[]>([]);
  private readonly _partIndex = signal(0);
  /** Seconds since the current part began. */
  private readonly _elapsed = signal(0);
  private readonly _lastCallout = signal<TimerCue | undefined>(undefined);
  private readonly _logEntry = signal<LogEntry | undefined>(undefined);

  readonly status = this._status.asReadonly();
  readonly program = this._program.asReadonly();
  readonly parts = this._parts.asReadonly();
  readonly partIndex = this._partIndex.asReadonly();
  readonly part = computed<SessionPart | undefined>(() => this._parts()[this._partIndex()]);
  readonly nextPart = computed<SessionPart | undefined>(() => this._parts()[this._partIndex() + 1]);
  readonly plan = computed(() => this.part()?.plan);
  /** The most recent callout of the current round, for on-screen display. */
  readonly lastCallout = this._lastCallout.asReadonly();
  /** The entry this training got in the log, once it's over; undefined when it was too short. */
  readonly logEntry = this._logEntry.asReadonly();
  private measured: () => Pick<LogEntry, 'punches'> = () => ({});
  readonly phase = computed(() => {
    const plan = this.plan();
    return plan && phaseAt(plan, this._elapsed());
  });
  readonly phaseRemaining = computed(() => {
    const phase = this.phase();
    return phase ? phase.end - this._elapsed() : 0;
  });
  /** 0 at phase start, 1 at phase end. */
  readonly phaseProgress = computed(() => {
    const phase = this.phase();
    return phase ? (this._elapsed() - phase.start) / (phase.end - phase.start) : 1;
  });
  readonly totalRemaining = computed(
    () =>
      this._parts()
        .slice(this._partIndex())
        .reduce((total, part) => total + part.plan.duration, 0) - this._elapsed(),
  );
  /** Position within the round's intervals, while a round with intervals is running. */
  readonly interval = computed(() => {
    const plan = this.plan();
    const phase = this.phase();
    return plan && phase ? intervalAt(plan, phase, this._elapsed()) : undefined;
  });
  /** Whose turn it is in a round of two partners. */
  readonly turn = computed(() => {
    const plan = this.plan();
    return plan && turnAt(plan, this._elapsed());
  });
  /** Whole seconds left while the end of the current phase is being counted down. */
  readonly countdown = computed(() => {
    const countdownSeconds = this.plan()?.countdownSeconds ?? 0;
    // Rounded up like the clock, so the value changes exactly when a countdown cue plays.
    const secondsLeft = Math.ceil(this.phaseRemaining() - 0.001);
    return this.phase() && secondsLeft >= 1 && secondsLeft <= countdownSeconds
      ? secondsLeft
      : undefined;
  });

  private readonly mediaState = computed<MediaState>(() => {
    switch (this._status()) {
      case 'running':
        return this.phase()?.kind === 'rest' || this.part()?.kind === 'break' ? 'break' : 'round';
      case 'paused':
        return 'paused';
      default:
        return 'off';
    }
  });

  private elapsedBeforeResume = 0;
  private resumedAt = 0;
  private nextCueIndex = 0;
  private tickHandle: ReturnType<typeof setInterval> | undefined;
  /** Incremented on stop, so a start still waiting for sounds to load is abandoned. */
  private runId = 0;

  // What the log records.
  private startedAt = 0;
  private trainedBeforeResume = 0;
  private trainingResumedAt = 0;
  private roundsDone = 0;

  constructor() {
    effect(() => this.media.follow(this.mediaState()));
  }

  /**
   * Starts a new training. Call this directly from a tap handler: mobile browsers only allow audio
   * that was unlocked by a user gesture. Without one, `fromTap` has to be false: the training then
   * waits paused if the browser would keep it silent.
   */
  async start(program: SessionProgram, { fromTap = true } = {}): Promise<void> {
    this.stop();
    this.player.unlock();
    this.media.unlock({
      play: () => {
        if (this._status() === 'paused') {
          this.togglePause();
        }
      },
      pause: () => this.pause(),
      next: () => this.skipPhase(),
      previous: () => this.goBack(),
    });
    const runId = this.runId;
    const parts = buildSessionParts(program, (step) => this.stepTitles.of(step));
    this._program.set(program);
    this._parts.set(parts);
    this._status.set('loading');
    this._logEntry.set(undefined);

    await this.player.preload(this.soundsFor(parts));
    const isAudible = fromTap || (await this.player.isAudible());
    if (runId !== this.runId) {
      return;
    }
    this.startedAt = Date.now();
    if (isAudible) {
      this.resume();
    } else {
      this._status.set('paused');
    }
  }

  restart(): void {
    const program = this._program();
    if (program) {
      void this.start(program);
    }
  }

  pause(): void {
    if (this._status() !== 'running') {
      return;
    }
    this.elapsedBeforeResume = this.currentElapsed();
    this.trainedBeforeResume = this.trainedSeconds();
    this.clearTick();
    this._status.set('paused');
    this.player.silence();
  }

  resume(): void {
    const status = this._status();
    if (status !== 'paused' && status !== 'loading') {
      return;
    }
    this.resumedAt = performance.now();
    this.trainingResumedAt = this.resumedAt;
    this._status.set('running');
    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
    void this.wakeLock.request(this);
    this.tick();
  }

  togglePause(): void {
    if (this._status() === 'running') {
      this.pause();
    } else {
      // This tap may be the first one, see `start`.
      this.player.unlock();
      this.resume();
    }
  }

  /** Asks for what else belongs in the log entry at the moment a training ends. */
  logAlso(measured: () => Pick<LogEntry, 'punches'>): void {
    this.measured = measured;
  }

  /** Jumps to the next phase. Callouts in the skipped part stay silent; bells at the boundary play. */
  skipPhase(): void {
    const plan = this.plan();
    const phase = this.phase();
    if (!plan || !phase || !this.isActive()) {
      return;
    }
    if (phase.end >= plan.duration && this.nextPart()) {
      this.skipPart();
      return;
    }
    this.skipTo(phase.end, plan);
  }

  /** Starts the current round or break again or, right at its start, the one before it. */
  goBack(): void {
    const plan = this.plan();
    const phase = this.phase();
    if (!plan || !phase || !this.isActive()) {
      return;
    }
    const isAtStart = this._elapsed() - phase.start < GO_BACK_SECONDS;
    const previous = isAtStart ? plan.phases[plan.phases.indexOf(phase) - 1] : undefined;
    const start = (previous ?? phase).start;
    this.player.silence();
    this.nextCueIndex = 0;
    this.skipTo(start, plan);
  }

  /** Jumps to the start of the next round. Returns `false` if this is the last one. */
  skipToRound(): boolean {
    const plan = this.plan();
    const round = plan?.phases.find(
      ({ kind, start }) => kind === 'work' && start > this._elapsed(),
    );
    if (!plan || !round || !this.isActive()) {
      return false;
    }
    this.skipTo(round.start, plan);
    return true;
  }

  /**
   * Makes the current break, or the time before the first round, longer. Returns `false` during a
   * round: its callouts are laid out for its length.
   */
  lengthenBreak(seconds: number): boolean {
    const part = this.part();
    const phase = this.phase();
    if (!part || !phase || phase.kind === 'work' || !this.isActive()) {
      return false;
    }
    const plan = lengthenPhase(part.plan, phase, seconds);
    this._parts.update((parts) =>
      parts.map((other) => (other === part ? { ...part, plan } : other)),
    );
    const nextCue = plan.cues.findIndex((cue) => cue.at > this._elapsed());
    this.nextCueIndex = nextCue < 0 ? plan.cues.length : nextCue;
    return true;
  }

  /** Jumps to the next timer or break of a workout. */
  skipPart(): void {
    if (!this.nextPart() || !this.isActive()) {
      return;
    }
    this.player.silence();
    this._partIndex.update((index) => index + 1);
    this.nextCueIndex = 0;
    this.jumpTo(0);
    if (this._status() === 'running') {
      this.tick();
    }
  }

  /** Ends the training. What was done until now still goes into the log. */
  stop(): void {
    this.runId++;
    if (this.isActive()) {
      this.recordTraining();
    }
    this.clearTick();
    this.player.silence();
    this.elapsedBeforeResume = 0;
    this.trainedBeforeResume = 0;
    this.roundsDone = 0;
    this.nextCueIndex = 0;
    this._elapsed.set(0);
    this._lastCallout.set(undefined);
    this._parts.set([]);
    this._partIndex.set(0);
    this._status.set('idle');
    void this.wakeLock.release(this);
  }

  private isActive(): boolean {
    const status = this._status();
    return status === 'running' || status === 'paused';
  }

  /** Bells at that moment play, everything before it stays silent. */
  private skipTo(seconds: number, plan: TimerPlan): void {
    this.jumpTo(seconds);
    while (this.nextCueIndex < plan.cues.length && plan.cues[this.nextCueIndex].at < seconds) {
      this.nextCueIndex++;
    }
    if (this._status() === 'running' || seconds >= plan.duration) {
      this.tick();
    }
  }

  private jumpTo(seconds: number): void {
    this.elapsedBeforeResume = seconds;
    this.resumedAt = performance.now();
    this._elapsed.set(seconds);
    this._lastCallout.set(undefined);
  }

  private tick(): void {
    let part = this.part();
    while (part) {
      const { plan } = part;
      const current = this.currentElapsed();
      const elapsed = Math.min(current, plan.duration);
      this.countRounds(part, elapsed);
      this._elapsed.set(elapsed);
      this.playDueCues(part, elapsed);
      if (elapsed < plan.duration) {
        return;
      }
      if (!this.nextPart()) {
        this.finish(plan.duration, current - plan.duration);
        return;
      }
      // The time beyond the end already belongs to the next part, so the workout never drifts.
      this._partIndex.update((index) => index + 1);
      this.nextCueIndex = 0;
      this.jumpTo(current - plan.duration);
      part = this.part();
    }
  }

  /** Counts rounds that ended since the last tick; skipped ones don't count. */
  private countRounds({ plan }: SessionPart, elapsed: number): void {
    const before = this._elapsed();
    this.roundsDone += plan.phases.filter(
      (phase) => phase.kind === 'work' && phase.end > before && phase.end <= elapsed,
    ).length;
  }

  private playDueCues({ plan, title }: SessionPart, elapsed: number): void {
    while (this.nextCueIndex < plan.cues.length && plan.cues[this.nextCueIndex].at <= elapsed) {
      const cue = plan.cues[this.nextCueIndex++];
      if (elapsed - cue.at > LATE_TOLERANCE_SECONDS) {
        continue;
      }
      if (cue.soundId === SPOKEN_TITLE) {
        this.player.speak(title, this.i18n.locale());
        continue;
      }
      const sounds = this.playables(cue);
      if (cue.station && !this.library.findRecording(cue.station.name)) {
        this.player.speak(this.stationText(cue, cue.station), this.i18n.locale());
      } else if (sounds.length > 0) {
        this.player.playSequence(sounds, channelOf(cue));
        this._lastCallout.set(cue.kind === 'callout' ? cue : undefined);
      }
    }
  }

  /** `overdue` is how long ago the end really was, e.g. when the phone was locked. */
  private finish(duration: number, overdue: number): void {
    this.recordTraining(overdue);
    this.clearTick();
    this.elapsedBeforeResume = duration;
    this._status.set('finished');
    void this.wakeLock.release(this);
  }

  private recordTraining(overdue = 0): void {
    const program = this._program();
    if (!program) {
      return;
    }
    const plannedRounds = this._parts().reduce((total, part) => total + part.plan.rounds, 0);
    const title =
      program.kind === 'workout'
        ? program.workout.name
        : (program.name ?? settingsTitle(program.settings, this.i18n.t()));
    this._logEntry.set(
      this.log.record({
        startedAt: this.startedAt,
        source: program.kind,
        title,
        seconds: this.trainedSeconds() - overdue,
        // Going back repeats rounds.
        rounds: Math.min(this.roundsDone, plannedRounds),
        plannedRounds,
        ...this.measured(),
      }),
    );
  }

  private currentElapsed(): number {
    return this._status() === 'running'
      ? this.elapsedBeforeResume + (performance.now() - this.resumedAt) / 1000
      : this.elapsedBeforeResume;
  }

  /** Time the training was running: pauses and skipped parts don't count. */
  private trainedSeconds(): number {
    return this._status() === 'running'
      ? this.trainedBeforeResume + (performance.now() - this.trainingResumedAt) / 1000
      : this.trainedBeforeResume;
  }

  private clearTick(): void {
    clearInterval(this.tickHandle);
    this.tickHandle = undefined;
  }

  private soundsFor(parts: readonly SessionPart[]) {
    const sounds = parts.flatMap((part) => part.plan.cues.flatMap((cue) => this.playables(cue)));
    return [...new Map(sounds.map((sound) => [sound.url, sound])).values()];
  }

  /** E.g. "Als Nächstes: Medizinball", for the device's voice. */
  private stationText({ soundId }: TimerCue, { name, station }: StationPosition): string {
    const intro = this.library.find(soundId);
    return [intro && this.library.label(intro), name.trim() || this.i18n.t().run.station(station)]
      .filter(Boolean)
      .join(': ');
  }

  private playables({ soundId, nextSoundId, station }: TimerCue): PlayableSound[] {
    return [soundId, nextSoundId, station && this.library.findRecording(station.name)?.id]
      .map((id) => id && this.library.playable(id))
      .filter((sound) => typeof sound === 'object');
  }
}

function channelOf(cue: TimerCue): SoundChannel {
  return SIGNAL_CUES.includes(cue.kind) ? 'signals' : 'callouts';
}
