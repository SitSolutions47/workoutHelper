import { de } from '../../../core/i18n/de';
import { en } from '../../../core/i18n/en';
import { SOUNDS_BY_ID } from '../sounds/sound-catalog';
import { parseWorkout, totalRounds, workoutSoundIds } from './workout';
import { workoutTemplates } from './workout-templates';

describe('workoutTemplates', () => {
  it('only contain what the app can store and play', () => {
    for (const workout of [...workoutTemplates(de), ...workoutTemplates(en)]) {
      expect(parseWorkout(JSON.parse(JSON.stringify(workout)))).toEqual(workout);
      expect(workoutSoundIds(workout).filter((id) => !SOUNDS_BY_ID.has(id))).toEqual([]);
    }
  });

  it('have the rounds their name promises', () => {
    const rounds = Object.fromEntries(
      workoutTemplates(de).map((workout) => [workout.name, totalRounds(workout)]),
    );
    // Warm-up and cool-down count as one round each.
    expect(rounds).toMatchObject({ 'Amateur 3 × 3': 5, 'Profi 12 × 3': 14, Tabata: 18 });
  });
});
