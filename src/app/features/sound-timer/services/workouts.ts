import { Service, effect, inject, signal } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { LocalStorage } from '../../../core/storage/local-storage';
import { parseList } from '../../../core/storage/parse';
import { Workout, WorkoutStep, parseWorkout, workoutWithoutSound } from '../model/workout';

const WORKOUTS_KEY = 'sound-timer.workouts.v1';

/** Stores the user's workouts. Every change is saved right away. */
@Service()
export class Workouts {
  private readonly storage = inject(LocalStorage);

  private readonly _all = signal(parseList(this.storage.read(WORKOUTS_KEY), parseWorkout));
  readonly all = this._all.asReadonly();

  constructor() {
    effect(() => this.storage.write(WORKOUTS_KEY, this._all()));
  }

  find(id: string): Workout | undefined {
    return this._all().find((workout) => workout.id === id);
  }

  create(name: string): Workout {
    const workout: Workout = { id: createId(), name, description: '', steps: [] };
    this.add(workout);
    return workout;
  }

  add(workout: Workout, index = 0): void {
    this._all.update((all) => [...all.slice(0, index), workout, ...all.slice(index)]);
  }

  update(id: string, changes: Partial<Omit<Workout, 'id'>>): void {
    this._all.update((all) =>
      all.map((workout) => (workout.id === id ? { ...workout, ...changes } : workout)),
    );
  }

  updateStep(id: string, step: WorkoutStep): void {
    const steps = this.find(id)?.steps.map((current) => (current.id === step.id ? step : current));
    if (steps) {
      this.update(id, { steps });
    }
  }

  /** Returns the removed workout's index, so it can be added back there, or -1 if not found. */
  remove(id: string): number {
    const index = this._all().findIndex((workout) => workout.id === id);
    if (index >= 0) {
      this._all.update((all) => all.filter((workout) => workout.id !== id));
    }
    return index;
  }

  /** Takes a deleted sound out of every workout. */
  forgetSound(soundId: string): void {
    this._all.update((all) => all.map((workout) => workoutWithoutSound(workout, soundId)));
  }
}
