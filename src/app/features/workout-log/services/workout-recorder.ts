import { Service, computed, effect, inject, signal } from '@angular/core';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import { LocalStorage } from '../../../core/storage/local-storage';
import {
  BuiltInSound,
  ROUND_END_SOUND,
  SOUNDS_BY_ID,
  toPlayableSound,
} from '../../sound-timer/sounds/sound-catalog';
import { TrainingLog } from '../../training-log/services/training-log';
import {
  ActiveWorkout,
  addNote,
  beginExercise,
  beginSet,
  changeLastSet,
  createWorkout,
  endSet,
  finishWorkout,
  isAbandoned,
  lastSet,
  parseActiveWorkout,
  phaseOf,
  previousValues,
  removeLastSet,
  renameExercise,
  withExercises,
} from '../model/active-workout';
import { LoggedExercise, SetKind, SetValues } from '../model/logged-exercise';

export const ACTIVE_WORKOUT_KEY = 'active-workout.v1';

const MAX_UNDO_STEPS = 30;
/** Goals passed longer ago than this, e.g. while the phone was locked, stay silent. */
const LATE_TOLERANCE_MS = 2000;

const REST_OVER_SOUND = SOUNDS_BY_ID.get('signals.whistle') ?? ROUND_END_SOUND;

interface FinishedWorkout {
  readonly workout: ActiveWorkout;
  readonly entryId: string;
  /** Epoch milliseconds. */
  readonly endedAt: number;
}

/**
 * Logs a workout set by set while it's done. Every change is stored right away, so it goes on after
 * leaving the page or closing the app. The times follow from when something is said or tapped.
 */
@Service()
export class WorkoutRecorder {
  private readonly storage = inject(LocalStorage);
  private readonly log = inject(TrainingLog);
  private readonly player = inject(SoundPlayer);
  private readonly i18n = inject(I18n);

  private readonly _active = signal<ActiveWorkout | undefined>(
    parseActiveWorkout(this.storage.read(ACTIVE_WORKOUT_KEY)),
  );
  private readonly _finished = signal<FinishedWorkout | undefined>(undefined);
  private undoSteps: (ActiveWorkout | undefined)[] = [];

  /** The workout that is being logged. */
  readonly active = this._active.asReadonly();
  /** The one that was ended last, since the app was opened. */
  readonly finished = this._finished.asReadonly();
  readonly phase = computed(() => {
    const active = this._active();
    return active && phaseOf(active);
  });
  /** The set that is going on, or the last one. */
  readonly lastSet = computed(() => {
    const active = this._active();
    return active && lastSet(active);
  });
  readonly currentExercise = computed(() => {
    const active = this._active();
    return active && active.current >= 0 ? active.exercises.at(active.current) : undefined;
  });
  private readonly goal = computed(() => this._active()?.goal);

  constructor() {
    effect((onCleanup) => {
      const goal = this.goal();
      const active = this._active();
      if (!goal || !active) {
        return;
      }
      const sound = phaseOf(active) === 'rest' ? REST_OVER_SOUND : ROUND_END_SOUND;
      const delay = active.startedAt + (goal.from + goal.seconds) * 1000 - Date.now();
      if (delay > -LATE_TOLERANCE_MS) {
        const handle = setTimeout(() => this.play(sound), Math.max(0, delay));
        onCleanup(() => clearTimeout(handle));
      }
    });
  }

  /** Call this directly from a tap, so that the signals can be heard later. */
  prepare(): void {
    this.player.unlock();
    const language = this.i18n.language();
    void this.player.preload(
      [REST_OVER_SOUND, ROUND_END_SOUND].map((sound) => toPlayableSound(sound, language)),
    );
  }

  /** Returns whether a new workout was started; one that is going on stays. */
  start(title = ''): boolean {
    const active = this._active();
    if (active && !isAbandoned(active, secondsSince(active))) {
      return false;
    }
    if (active) {
      this.finish();
    }
    this.change(() => createWorkout(Date.now(), title));
    return true;
  }

  beginExercise(name: string): void {
    this.changeActive((active, now) => beginExercise(active, name, now));
  }

  renameExercise(name: string): void {
    this.changeActive((active) => renameExercise(active, name));
  }

  removeCurrentExercise(): void {
    this.changeActive((active) =>
      withExercises(
        active,
        active.exercises.filter((_, index) => index !== active.current),
      ),
    );
  }

  beginSet(values: SetValues = {}, kind?: SetKind): void {
    this.changeActive((active, now) => beginSet(active, { kind, values }, now));
  }

  /** Values of the last set of this exercise. */
  previous(): { readonly kind: SetKind; readonly values: SetValues } | undefined {
    const active = this._active();
    const previous = active && previousValues(active);
    if (!previous) {
      return undefined;
    }
    const { kind, reps, weight, unit, seconds, meters, calories } = previous;
    const values = { reps, weight, unit, seconds, meters, calories };
    const known = Object.entries(values).filter(([, value]) => value !== undefined);
    return { kind, values: Object.fromEntries(known) };
  }

  changeLastSet(values: SetValues): void {
    this.changeActive((active, now) => changeLastSet(active, values, now));
  }

  /** Ends the set. The pause starts on its own; with a length, a signal tells when it's over. */
  rest(seconds?: number): void {
    this.changeActive((active, now) => {
      const ended = endSet(active, now);
      return seconds === undefined ? ended : { ...ended, goal: { from: now, seconds } };
    });
  }

  addNote(text: string): void {
    this.changeActive((active, now) => addNote(active, text, now));
  }

  removeLastSet(): void {
    this.changeActive(removeLastSet);
  }

  /** Takes over what was changed by hand. */
  setExercises(exercises: readonly LoggedExercise[]): void {
    this.changeActive((active) => withExercises(active, exercises));
  }

  /** Takes the last change back. Returns whether there was one. */
  undo(): boolean {
    if (this.undoSteps.length === 0) {
      return false;
    }
    this.setActive(this.undoSteps.pop());
    return true;
  }

  /** Moves the workout to the training log. Without any set, nothing is kept. */
  finish(): string | undefined {
    const active = this._active();
    if (!active) {
      return undefined;
    }
    const { exercises, seconds } = finishWorkout(active, secondsSince(active));
    const known = active.entryId && this.log.find(active.entryId) ? active.entryId : undefined;
    let entryId = known;
    if (exercises.length > 0) {
      const title = active.title || this.i18n.t().workoutLog.defaultTitle;
      if (known) {
        this.log.update(known, { exercises, seconds });
      } else {
        entryId = this.log.add({
          startedAt: active.startedAt,
          source: 'listener',
          title,
          seconds,
          rounds: 0,
          plannedRounds: 0,
          note: '',
          details: [],
          exercises,
        }).id;
      }
    }
    this.undoSteps = [];
    this.setActive(undefined);
    this._finished.set(entryId ? { workout: active, entryId, endedAt: Date.now() } : undefined);
    return entryId;
  }

  /** Goes on with the workout that was ended last. Returns whether there is one. */
  reopen(): boolean {
    const finished = this._finished();
    const entry = finished && this.log.find(finished.entryId);
    if (!finished || !entry || this._active()) {
      return false;
    }
    const exercises = entry.exercises ?? [];
    this.setActive({
      ...withExercises(finished.workout, exercises),
      // The pause went on meanwhile.
      changedAt: secondsSince(finished.workout),
      goal: undefined,
      entryId: entry.id,
    });
    this._finished.set(undefined);
    return true;
  }

  /** Forgets the workout. Returns how to get it back. */
  discard(): () => void {
    const active = this._active();
    this.undoSteps = [];
    this.setActive(undefined);
    return () => this.setActive(active);
  }

  private changeActive(change: (active: ActiveWorkout, now: number) => ActiveWorkout): void {
    const active = this._active();
    if (active) {
      this.change(() => change(active, Math.max(active.changedAt, secondsSince(active))));
    }
  }

  /** Saves right away: the app may be closed the moment something was said. */
  private setActive(active: ActiveWorkout | undefined): void {
    this._active.set(active);
    this.storage.write(ACTIVE_WORKOUT_KEY, active ?? null);
  }

  private change(change: () => ActiveWorkout): void {
    this.undoSteps = [...this.undoSteps, this._active()].slice(-MAX_UNDO_STEPS);
    this._finished.set(undefined);
    this.setActive(change());
  }

  private play(sound: BuiltInSound): void {
    this.player.play(toPlayableSound(sound, this.i18n.language()), 'signals');
  }
}

function secondsSince({ startedAt }: ActiveWorkout): number {
  return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
}
