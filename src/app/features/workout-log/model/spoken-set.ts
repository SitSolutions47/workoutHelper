import { createPhraseFinder } from '../../voice-control/model/phrase-finder';
import {
  SpokenNumber,
  findSpokenDurations,
  readNumber,
} from '../../voice-control/model/spoken-duration';
import { SetNumber, SetValues, WeightUnit, validNumber } from './logged-exercise';

const KILOGRAMS = ['kg', 'kgs', 'kilo', 'kilos', 'kilogramm', 'kilogram', 'kilograms'];
const POUNDS = ['lb', 'lbs', 'pfund', 'pound', 'pounds'];
const WEIGHTS: ReadonlyMap<string, WeightUnit> = new Map([
  ...KILOGRAMS.map((word) => [word, 'kg'] as const),
  ...POUNDS.map((word) => [word, 'lb'] as const),
]);

/** Meters per unit. */
const DISTANCES: ReadonlyMap<string, number> = new Map([
  ...['meter', 'metern', 'meters', 'metre', 'metres'].map((word) => [word, 1] as const),
  ...['km', 'kilometer', 'kilometern', 'kilometers', 'kilometre', 'kilometres'].map(
    (word) => [word, 1000] as const,
  ),
  ...['meile', 'meilen', 'mile', 'miles'].map((word) => [word, 1609.344] as const),
  ...['yard', 'yards'].map((word) => [word, 0.9144] as const),
]);

const CALORIES: ReadonlySet<string> = new Set([
  ...['kalorie', 'kalorien', 'kcal', 'cal', 'cals', 'calorie', 'calories'],
]);

const REPS: ReadonlySet<string> = new Set([
  ...['wiederholung', 'wiederholungen', 'wdh', 'wdhs', 'rep', 'reps', 'repetition', 'repetitions'],
  // How German recognizers write "reps".
  ...['raps', 'rips', 'repps'],
]);

const TIMES: ReadonlySet<string> = new Set(['x', 'mal', 'times', 'by']);

const findEfforts = createPhraseFinder({
  rir: [
    ...['rir', 'r i r', 'rier', 'reps in reserve', 'rep in reserve', 'repetitions in reserve'],
    ...['wiederholungen in reserve', 'wiederholung in reserve', 'in reserve', 'reserve'],
    ...['im tank', 'in tank', 'left in tank', 'übrig', 'left'],
  ],
  rpe: ['rpe', 'r p e'],
  failure: ['bis zum versagen', 'bis zum muskelversagen', 'muskelversagen', 'to failure'],
  sameWeight: [
    ...['gleiches gewicht', 'gleichem gewicht', 'gleichen gewicht', 'selbes gewicht'],
    ...['selben gewicht', 'same weight'],
  ],
});

/** Words around the numbers that don't add anything to them. */
const SOFT_WORDS: ReadonlySet<string> = new Set([
  ...TIMES,
  ...['mit', 'bei', 'auf', 'à', 'a', 'an', 'je', 'von', 'in', 'und', 'für', 'noch', 'dann', 'mal'],
  ...[
    'ein',
    'eine',
    'einen',
    'einem',
    'jetzt',
    'nur',
    'war',
    'waren',
    'es',
    'ist',
    'sind',
    'gewicht',
  ],
  ...[
    'körpergewicht',
    'eigengewicht',
    'zusatzgewicht',
    'zusätzlich',
    'plus',
    'nummer',
    'okay',
    'ok',
  ],
  ...[
    'with',
    'at',
    'of',
    'for',
    'and',
    'then',
    'now',
    'only',
    'just',
    'it',
    'was',
    'were',
    'weight',
  ],
  ...['bodyweight', 'body', 'number', 'did', 'i', 'ich', 'habe', 'gemacht'],
  ...['start', 'starte', 'starten', 'begin', 'beginne', 'beginnen', 'los', 'go'],
]);

export interface SpokenSet {
  readonly values: SetValues;
  /** Whether the weight of the set before should be used. */
  readonly hasSameWeight: boolean;
  /** Whether a unit or sign says what the numbers mean, so they can't just be any numbers. */
  readonly isExplicit: boolean;
  /** Ranges of tokens that weren't understood. */
  readonly unknown: readonly { readonly start: number; readonly end: number }[];
}

/**
 * Reads what was done in a set, in any order: "10 x 45 kg", "5 mal 55 Kilo, 2 RIR", "12 reps at 20
 * kilos", "45 Sekunden", "400 Meter in 1:30". `nextSet` is the number the set would have, since "Satz
 * 3" alone names the set and not its repetitions.
 */
export function readSpokenSet(spoken: readonly string[], nextSet?: number): SpokenSet {
  // "m" is short for minutes elsewhere, but recognizers write meters like that.
  const tokens = spoken.map((token, index) =>
    token === 'm' && /^\d/.test(spoken[index - 1] ?? '') ? 'meter' : token,
  );
  const used = new Set<number>();
  const values: { -readonly [Key in keyof SetValues]: SetValues[Key] } = {};
  let isExplicit = false;
  let hasSameWeight = false;
  let repsEnd = Infinity;

  const take = (start: number, end: number) => {
    for (let index = start; index < end; index++) {
      used.add(index);
    }
  };
  const set = (key: SetNumber, value: number, start: number, end: number): boolean => {
    const valid = validNumber(key, value);
    if (valid === undefined) {
      return false;
    }
    values[key] = valid;
    take(start, end);
    repsEnd = key === 'reps' ? end : repsEnd;
    return true;
  };
  const numbers = findNumbers(tokens);
  const isFree = ({ start }: { readonly start: number }) => !used.has(start);

  for (const { keyword, start, end } of findEfforts(tokens)) {
    take(start, end);
    isExplicit = true;
    if (keyword === 'failure') {
      values.rir = 0;
    } else if (keyword === 'sameWeight') {
      hasSameWeight = true;
    } else {
      const before = numbers.find((number) => number.end === start && isFree(number));
      const after = numbers.find((number) => number.start === end && isFree(number));
      // In "2 RIR 5 mal 55 Kilo", the 5 belongs to what follows.
      const isNext = after && !hasUnit(tokens, after);
      const number = isNext ? after : before;
      if (number) {
        set(keyword, number.value, number.start, number.end);
      }
    }
  }

  for (const number of numbers.filter(isFree)) {
    const { value, start, end } = number;
    const unit = tokens[end];
    const weight = WEIGHTS.get(unit);
    const meters = DISTANCES.get(unit);
    let isTaken = false;
    if (number.seconds) {
      // "5er Satz" has five repetitions.
      isTaken = set('reps', value, start, end);
    } else if (weight) {
      isTaken = set('weight', value, start, end + 1);
      values.unit = isTaken ? weight : values.unit;
    } else if (meters !== undefined) {
      isTaken = set('meters', Math.round(value * meters), start, end + 1);
    } else if (CALORIES.has(unit)) {
      isTaken = set('calories', value, start, end + 1);
    } else if (REPS.has(unit) || TIMES.has(unit)) {
      isTaken = set('reps', value, start, end + 1);
    }
    isExplicit ||= isTaken;
  }

  const [duration] = findSpokenDurations(
    tokens.map((token, index) => (used.has(index) ? '' : token)),
  );
  if (duration && set('seconds', duration.seconds, duration.start, duration.end)) {
    isExplicit = true;
  }

  const bare = numbers.filter(isFree);
  const isCounted = [values.seconds, values.meters, values.calories].some(
    (value) => value !== undefined,
  );
  if (values.reps === undefined && !isCounted) {
    // "Satz 2 10 55": with more numbers than needed, the first one is the set's.
    const needed = values.weight === undefined ? 2 : 1;
    const first = bare.length > needed ? bare.splice(0, 2)[1] : bare.shift();
    const isSetNumber =
      first?.start === 0 && first.value === nextSet && values.weight === undefined && !bare.length;
    if (first && !isSetNumber) {
      set('reps', first.value, first.start, first.end);
    }
  }
  // In "Satz 3 10 Wiederholungen", the 3 comes too early to be the weight.
  const weight = bare.find(({ start }) => start >= repsEnd);
  if (weight && values.weight === undefined) {
    set('weight', weight.value, weight.start, weight.end);
  }

  const unknown: { start: number; end: number }[] = [];
  tokens.forEach((token, index) => {
    const isNumber = numbers.some(({ start, end }) => index >= start && index < end);
    if (used.has(index) || isNumber || SOFT_WORDS.has(token)) {
      return;
    }
    const last = unknown.at(-1);
    if (last?.end === index) {
      last.end++;
    } else {
      unknown.push({ start: index, end: index + 1 });
    }
  });
  return { values, hasSameWeight, isExplicit, unknown };
}

interface PlacedNumber extends SpokenNumber {
  readonly start: number;
}

/** The numbers among the words, without articles ("ein Satz"). */
function findNumbers(tokens: readonly string[]): PlacedNumber[] {
  const numbers: PlacedNumber[] = [];
  for (let start = 0; start < tokens.length;) {
    const number = readNumber(tokens, start);
    if (number && !number.article) {
      numbers.push({ ...number, start });
    }
    start = number?.end ?? start + 1;
  }
  return numbers;
}

function hasUnit(tokens: readonly string[], { end }: PlacedNumber): boolean {
  const unit = tokens[end];
  return (
    WEIGHTS.has(unit) ||
    DISTANCES.has(unit) ||
    CALORIES.has(unit) ||
    REPS.has(unit) ||
    TIMES.has(unit) ||
    findSpokenDurations(tokens.slice(end - 1, end + 1)).length > 0
  );
}
