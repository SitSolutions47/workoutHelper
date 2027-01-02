import { Service, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { TrainingLog } from '../../training-log/services/training-log';
import { Confirmation, VoiceControl } from '../../voice-control/services/voice-control';
import { phaseStart, startsNewSet } from '../model/active-workout';
import { describeValues, exerciseLabel, setLabel } from '../model/describe-set';
import { findExercise } from '../model/exercise-names';
import { LogCommand, readLogCommands } from '../model/log-command';
import { SET_LIMITS, SetKind, SetValues } from '../model/logged-exercise';
import { WorkoutRecorder } from './workout-recorder';

/** People pause after "Neue Übung". What they say within this time is the name. */
const ANSWER_MS = 15_000;
/** After this, a set isn't a sign anymore that the workout was ended by mistake. */
const REOPEN_MS = 10 * 60_000;

const CONFIRMATIONS: Partial<Record<LogCommand['kind'], Confirmation>> = {
  start: 'high',
  next: 'high',
  set: 'high',
  rest: 'low',
  end: 'low',
};

/** Carries out what is said during a workout, and describes what was understood. */
@Service()
export class LogCommands {
  private readonly recorder = inject(WorkoutRecorder);
  private readonly voice = inject(VoiceControl);
  private readonly log = inject(TrainingLog);
  private readonly t = inject(I18n).t;

  /** What the next words are for, if they aren't a command. */
  private expected: { readonly kind: 'name' | 'note'; readonly until: number } | undefined;

  /** Returns `undefined` if the transcripts are no command for the log. */
  interpret(
    transcripts: readonly string[],
  ): { readonly heard: string; readonly message: string; readonly toClock: boolean } | undefined {
    const exercises = this.exerciseNames();
    const sets = this.recorder.currentExercise()?.sets ?? [];
    const nextSet = sets.filter(({ kind }) => kind === 'work').length + 1;
    const found = readLogCommands(transcripts, { exercises, nextSet });
    if (!found) {
      return this.takeAnswer(transcripts, exercises);
    }
    this.expected = undefined;
    const { heard, commands } = found;
    const messages = commands.map((command) => this.run(command));
    if (messages.includes(undefined)) {
      return undefined;
    }
    const last = commands[commands.length - 1].kind;
    this.voice.confirm(CONFIRMATIONS[last] ?? 'middle');
    return {
      heard,
      message: messages.filter(Boolean).join(' · '),
      toClock: last === 'clock',
    };
  }

  /** Carries out a command and describes the outcome; `undefined` if it means nothing right now. */
  run(command: LogCommand): string | undefined {
    const { recorder } = this;
    const t = this.t().workoutLog.feedback;
    switch (command.kind) {
      case 'start':
        return recorder.start(command.title) ? t.started : t.alreadyRunning;
      case 'next':
        if (recorder.phase() === 'set') {
          // "Satz 5 mal 55 Kilo. Los!" is still about the same set.
          return this.describeLastSet();
        }
        return recorder.active() || this.reopensEnded() ? this.beginSet({}) : this.startWorkout();
      case 'exercise':
        this.ensureActive();
        recorder.beginExercise(command.name);
        return command.name ? t.exercise(command.name) : this.ask('name', t.nameExercise);
      case 'set':
        return this.repeatOrBegin(command);
      case 'values':
        return this.takeValues(command.values, command.isCorrection);
      case 'end':
        if (!recorder.active()) {
          return t.startFirst;
        }
        return recorder.finish() ? t.saved : t.nothingSaved;
      case 'reopen':
        return recorder.reopen() ? t.reopened : t.nothingToReopen;
      case 'undo':
        return recorder.undo() || recorder.reopen() ? t.undone : t.nothingToUndo;
      case 'clock':
        return '';
    }
    const active = recorder.active();
    if (!active) {
      return t.startFirst;
    }
    switch (command.kind) {
      case 'rename-exercise':
        if (!recorder.currentExercise()) {
          return t.noExercise;
        }
        recorder.renameExercise(command.name);
        return t.exercise(command.name);
      case 'delete-exercise':
        if (!recorder.currentExercise()) {
          return t.noExercise;
        }
        recorder.removeCurrentExercise();
        return t.exerciseDeleted;
      case 'rest':
        if (recorder.phase() === 'ready') {
          return t.noSet;
        }
        recorder.rest(command.seconds);
        return command.seconds === undefined
          ? this.t().workoutLog.rest
          : t.restFor(this.t().units.duration(command.seconds));
      case 'note':
        if (!recorder.currentExercise()) {
          return t.noExercise;
        }
        if (!command.text) {
          return this.ask('note', t.sayNote);
        }
        recorder.addNote(command.text);
        return t.noted(command.text);
      case 'delete-set':
        if (!recorder.lastSet()) {
          return t.noSet;
        }
        recorder.removeLastSet();
        return t.setDeleted;
      case 'time':
        return this.say((Date.now() - active.startedAt) / 1000 - phaseStart(active));
      case 'total':
        return this.say((Date.now() - active.startedAt) / 1000);
    }
  }

  private startWorkout(): string {
    this.recorder.start();
    return this.t().workoutLog.feedback.started;
  }

  private repeatOrBegin(command: Extract<LogCommand, { readonly kind: 'set' }>): string {
    this.ensureActive();
    const previous = this.recorder.previous();
    const { isRepeated, hasSameWeight, values, setKind } = command;
    const copied = isRepeated
      ? previous?.values
      : hasSameWeight && previous
        ? { weight: previous.values.weight, unit: previous.values.unit }
        : undefined;
    return this.beginSet(
      { ...copied, ...values },
      setKind ?? (isRepeated ? previous?.kind : undefined),
    );
  }

  private beginSet(values: SetValues, kind?: SetKind): string {
    this.recorder.beginSet(values, kind);
    return this.describeLastSet();
  }

  private takeValues(values: SetValues, isCorrection: boolean): string | undefined {
    const active = this.recorder.active();
    if (!active) {
      // Without a workout, it's probably just talk.
      return undefined;
    }
    if (!isCorrection && startsNewSet(active, values)) {
      return this.beginSet(values);
    }
    if (!this.recorder.lastSet()) {
      return this.t().workoutLog.feedback.noSet;
    }
    this.recorder.changeLastSet(values);
    return this.describeLastSet();
  }

  private ensureActive(): void {
    if (!this.recorder.active() && !this.reopensEnded()) {
      this.recorder.start();
    }
  }

  /** Something else was understood as "Ende" if the next set follows right away. */
  private reopensEnded(): boolean {
    const finished = this.recorder.finished();
    return (
      finished !== undefined && Date.now() - finished.endedAt < REOPEN_MS && this.recorder.reopen()
    );
  }

  private describeLastSet(): string {
    const active = this.recorder.active();
    const last = this.recorder.lastSet();
    if (!active || !last) {
      return '';
    }
    const t = this.t();
    const label = setLabel(active.exercises[last.exercise].sets, last.index, t);
    const values = [describeValues(last.set, t), last.set.note].filter(Boolean).join(' · ');
    return values ? `${label}: ${values}` : `${label} ${t.workoutLog.ongoing}`;
  }

  private ask(kind: 'name' | 'note', question: string): string {
    this.expected = { kind, until: Date.now() + ANSWER_MS };
    return question;
  }

  private takeAnswer(transcripts: readonly string[], exercises: readonly string[]) {
    const expected = this.expected;
    this.expected = undefined;
    const active = this.recorder.active();
    if (!expected || Date.now() > expected.until || !active || transcripts.length === 0) {
      return undefined;
    }
    let heard = transcripts[0];
    if (expected.kind === 'note') {
      this.recorder.addNote(heard.slice(0, SET_LIMITS.note));
    } else {
      const matches = transcripts.map((spoken) => ({ spoken, ...findExercise(spoken, exercises) }));
      const best = matches.reduce((a, b) => (b.score > a.score ? b : a));
      heard = best.spoken;
      this.recorder.beginExercise(best.name.slice(0, SET_LIMITS.exerciseName));
    }
    this.voice.confirm('middle');
    const t = this.t();
    const exercise = this.recorder.currentExercise();
    const message =
      expected.kind === 'note' || !exercise
        ? t.workoutLog.feedback.noted(heard)
        : t.workoutLog.feedback.exercise(exerciseLabel(exercise, active.current, t));
    return { heard, message, toClock: false };
  }

  private exerciseNames(): string[] {
    const current = this.recorder.active()?.exercises.map(({ name }) => name) ?? [];
    return [...new Set([...current, ...this.log.exerciseNames()])].filter((name) => name !== '');
  }

  private say(seconds: number): string {
    return this.voice.say(this.t().units.duration(Math.max(0, Math.floor(seconds))));
  }
}
