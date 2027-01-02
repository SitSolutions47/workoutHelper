import { editDistance, soundOf } from '../../voice-control/model/sound-alike';
import { tokenize } from '../../voice-control/model/spoken-duration';

/** From here on, a name is taken for a known one that the recognizer misspelled. */
const MIN_SCORE = 0.86;

/** Common exercises in German and English, to recognize their names and spell them right. */
const COMMON_EXERCISES: readonly string[] = [
  ...['Kniebeugen', 'Frontkniebeugen', 'Bulgarische Kniebeugen', 'Ausfallschritte', 'Beinpresse'],
  ...['Beinstrecker', 'Beinbeuger', 'Wadenheben', 'Hüftstoßen', 'Beckenheben', 'Kreuzheben'],
  ...['Rumänisches Kreuzheben', 'Sumo-Kreuzheben', 'Rückenstrecker', 'Bankdrücken'],
  ...['Schrägbankdrücken', 'Negativbankdrücken', 'Enges Bankdrücken', 'Kurzhantelbankdrücken'],
  ...['Liegestütze', 'Dips', 'Butterfly', 'Reverse Butterfly', 'Schulterdrücken', 'Nackendrücken'],
  ...['Seitheben', 'Frontheben', 'Aufrechtes Rudern', 'Klimmzüge', 'Latzug', 'Latziehen'],
  ...['Langhantelrudern', 'Kurzhantelrudern', 'Kabelrudern', 'T-Bar-Rudern', 'Überzüge', 'Shrugs'],
  ...['Bizepscurls', 'Hammercurls', 'Konzentrationscurls', 'Trizepsdrücken', 'Trizepsstrecken'],
  ...['Unterarmstütz', 'Seitstütz', 'Beinheben', 'Crunches', 'Sit-ups', 'Russian Twists'],
  ...['Seilspringen', 'Laufen', 'Laufband', 'Rudern', 'Rudergerät', 'Radfahren', 'Crosstrainer'],
  ...['Schlitten schieben', 'Schlitten ziehen', 'Standwaage', 'Wandsitzen', 'Sprints', 'Burpees'],

  ...['Squat', 'Squats', 'Back Squat', 'Front Squat', 'Goblet Squat', 'Split Squat', 'Hack Squat'],
  ...['Bulgarian Split Squat', 'Lunges', 'Walking Lunges', 'Step-ups', 'Leg Press', 'Leg Curl'],
  ...['Leg Extension', 'Back Extension', 'Calf Raises', 'Hip Thrust', 'Glute Bridge', 'Deadlift'],
  ...['Romanian Deadlift', 'Sumo Deadlift', 'Trap Bar Deadlift', 'Good Mornings', 'Bench Press'],
  ...['Incline Bench Press', 'Decline Bench Press', 'Close-Grip Bench Press', 'Chest Press'],
  ...['Dumbbell Bench Press', 'Floor Press', 'Push-ups', 'Chest Fly', 'Cable Fly', 'Reverse Fly'],
  ...['Overhead Press', 'Military Press', 'Push Press', 'Shoulder Press', 'Arnold Press'],
  ...['Landmine Press', 'Lateral Raises', 'Front Raises', 'Upright Row', 'Face Pulls'],
  ...['Barbell Row', 'Dumbbell Row', 'Bent-over Row', 'Pendlay Row', 'T-Bar Row', 'Cable Row'],
  ...['Seated Row', 'Lat Pulldown', 'Pull-ups', 'Chin-ups', 'Pullover', 'Biceps Curls'],
  ...['Hammer Curls', 'Preacher Curls', 'Triceps Extension', 'Triceps Pushdown', 'Skull Crushers'],
  ...['Plank', 'Side Plank', 'Leg Raises', 'Hanging Leg Raises', 'Ab Wheel', 'Wall Sit'],
  ...['Power Clean', 'Clean and Jerk', 'Clean', 'Snatch', 'Thruster', 'Kettlebell Swings'],
  ...['Farmers Walk', 'Farmers Carry', 'Sled Push', 'Sled Pull', 'Wall Balls', 'Battle Ropes'],
  ...['Box Jumps', 'Jump Rope', 'Rowing', 'Running', 'Treadmill', 'Assault Bike', 'Muscle-ups'],
];

export interface ExerciseMatch {
  readonly name: string;
  /** 1 for a known exercise, 0 for one nobody heard of. */
  readonly score: number;
}

/**
 * The exercise a spoken name stands for. Recognizers split and misspell names ("Over head Press",
 * "Bank drücken"), so close ones count as the same. `used` are the user's own names; they come first.
 */
export function findExercise(spoken: string, used: readonly string[]): ExerciseMatch {
  const key = toKey(spoken);
  let best: ExerciseMatch | undefined;
  for (const name of [...used, ...COMMON_EXERCISES]) {
    const other = toKey(name);
    const score = 1 - editDistance(key, other) / Math.max(key.length, other.length, 1);
    if (score >= MIN_SCORE && score > (best?.score ?? 0)) {
      best = { name, score };
    }
  }
  return best ?? { name: capitalize(spoken), score: 0 };
}

/** Whether two names mean the same exercise, however they are spelled. */
export function isSameExercise(a: string, b: string): boolean {
  return toKey(a) === toKey(b);
}

function toKey(name: string): string {
  return tokenize(name).map(soundOf).join('');
}

function capitalize(name: string): string {
  return name.slice(0, 1).toUpperCase() + name.slice(1);
}
