import { Service } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import {
  WORKOUT_LIMITS,
  Workout,
  WorkoutStep,
  copyWorkout,
  parseWorkout,
  workoutWithoutSound,
} from '../model/workout';
import { GroupedList } from './grouped-list';

export const WORKOUTS_KEY = 'sound-timer.workouts.v1';

/** Stores the user's workouts. */
@Service()
export class Workouts extends GroupedList<Workout> {
  constructor() {
    super(
      {
        items: WORKOUTS_KEY,
        groups: 'sound-timer.workout-groups.v1',
        maxNameLength: WORKOUT_LIMITS.name,
      },
      parseWorkout,
    );
  }

  create(name: string): Workout {
    const workout: Workout = { id: createId(), name, description: '', steps: [] };
    this.add(workout);
    return workout;
  }

  updateStep(id: string, step: WorkoutStep): void {
    const steps = this.find(id)?.steps.map((current) => (current.id === step.id ? step : current));
    if (steps) {
      this.update(id, { steps });
    }
  }

  /** Takes a deleted sound out of every workout. */
  forgetSound(soundId: string): void {
    this.updateAll((workout) => workoutWithoutSound(workout, soundId));
  }

  protected copy(workout: Workout, name: string): Workout {
    return copyWorkout(workout, name);
  }
}
