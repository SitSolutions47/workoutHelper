import { editDistance, soundOf } from './sound-alike';
import { findSpokenDurations, numberValue, tokenize } from './spoken-duration';

/** Words that ask to start something: "Starte Sparring", "Sparring starten". */
const START_WORDS: ReadonlySet<string> = new Set([
  'start',
  'starte',
  'starten',
  'startet',
  'begin',
  'beginne',
  'beginnen',
]);

/** What can be started. Naming it is a request as well: "Timer Sparring", "Workout Tabata". */
const TIMER_WORDS: ReadonlySet<string> = new Set(['timer', 'favorit', 'favoriten', 'favorite']);
const WORKOUT_WORDS: ReadonlySet<string> = new Set(['workout', 'training', 'programm', 'program']);

/** Other words that may stand around a name. */
const FRAME_WORDS: ReadonlySet<string> = new Set([
  ...START_WORDS,
  ...TIMER_WORDS,
  ...WORKOUT_WORDS,
  ...['der', 'die', 'das', 'den', 'dem', 'ein', 'eine', 'einen', 'mein', 'meine', 'meinen'],
  ...['bitte', 'mal', 'jetzt', 'mit', 'namen', 'namens', 'the', 'a', 'my', 'please', 'now'],
  ...['called', 'named'],
]);

/** "3 mal 3" and "3 x 3" say the same as the name "3 × 3". */
const TIMES_WORDS: ReadonlySet<string> = new Set(['mal', 'x', 'times', 'by']);

/** How sure a match has to be, from 0 to 1. Recognizers often misspell names. */
const MIN_SCORE = 0.7;
/** Shorter endings are just other forms of the verb. */
const MIN_GLUED_LETTERS = 3;
/** A number counts as much as this many letters. */
const NUMBER_WEIGHT = 4;
/** Two names this close to what was heard can't be told apart. */
const TOO_CLOSE = 0.05;
/** Saying only a part of a name is fine, but the whole name of something else is better. */
const PART_SCORE = 0.85;
/** From here on, a name wins over a command that the same words could mean. */
export const CERTAIN_SCORE = 0.95;

export interface Startable {
  readonly name: string;
  readonly kind: 'timer' | 'workout';
}

export interface NameMatch<T> {
  /** What was said may fit several names equally well, otherwise it's just one. */
  readonly items: readonly T[];
  readonly score: number;
  /** The transcript it was found in. */
  readonly heard: string;
}

/** A name in a form that can be compared: numbers need to be the same, words only similar. */
interface NameForm {
  readonly words: readonly string[];
  /** Plain numbers, and durations in seconds: "12 × 3:00" has the number 12 and 180 seconds. */
  readonly numbers: readonly { readonly value: number; readonly isDuration: boolean }[];
}

/**
 * Finds the timer or workout that one of the transcripts asks for, e.g. "Starte Sparring",
 * "Timer Sparring starten" or "Starte mein Workout Profi zwölf mal drei". Of equally named ones, the
 * first counts, unless the phrase says which kind is meant.
 */
export function findSpokenName<T extends Startable>(
  transcripts: readonly string[],
  items: readonly T[],
): NameMatch<T> | undefined {
  const names = items.map((item) => ({ item, form: toForm(tokenize(item.name)) }));
  let best: NameMatch<T> | undefined;
  for (const heard of transcripts) {
    const tokens = tokenize(heard);
    const spans = [tokens, ...withoutGluedStart(tokens)].flatMap(nameSpans).map((span) => ({
      form: toForm(span),
      // "Timer" alone is hardly a part of a name.
      isSpecific: span.some((token) => !FRAME_WORDS.has(token)),
    }));
    if (spans.length === 0) {
      continue;
    }
    const scored = names.map(({ item, form }) => ({
      item,
      form,
      score: Math.max(
        ...spans.map((span) =>
          Math.max(similarity(span.form, form), span.isSpecific ? partOf(span.form, form) : 0),
        ),
      ),
    }));
    const score = Math.max(...scored.map((candidate) => candidate.score));
    if (score < MIN_SCORE || (best && score <= best.score)) {
      continue;
    }
    const closest = scored.filter((candidate) => candidate.score === score);
    const rivals = scored.filter((candidate) => score - candidate.score < TOO_CLOSE);
    const sameName = rivals.every(({ form }) => similarity(form, closest[0].form) === 1);
    const isCertain = score === 1;
    best = {
      items:
        sameName || isCertain
          ? [preferredKind(closest, tokens).item]
          : rivals.map((candidate) => candidate.item),
      score,
      heard,
    };
  }
  return best;
}

/** Recognizers like to join "Starte" and an unusual name: "Startetechnik", "Startsandsack". */
function withoutGluedStart(tokens: readonly string[]): string[][] {
  return tokens.flatMap((token, index) =>
    [...START_WORDS]
      .filter((verb) => token.startsWith(verb) && token.length >= verb.length + MIN_GLUED_LETTERS)
      .map((verb) => [
        ...tokens.slice(0, index),
        verb,
        token.slice(verb.length),
        ...tokens.slice(index + 1),
      ]),
  );
}

/**
 * What may be the name in the phrase: without the words around it, but names can contain the same
 * words ("Mein Workout"), so every way to cut them off counts. Empty if nothing should be started.
 */
function nameSpans(tokens: readonly string[]): string[][] {
  const first = tokens.findIndex((token) => !FRAME_WORDS.has(token));
  const last =
    tokens.length - 1 - [...tokens].reverse().findIndex((token) => !FRAME_WORDS.has(token));
  const spans: string[][] = [];
  for (let start = 0; start <= (first < 0 ? tokens.length - 1 : first); start++) {
    for (let end = Math.max(first < 0 ? 0 : last, start) + 1; end <= tokens.length; end++) {
      const around = [...tokens.slice(0, start), ...tokens.slice(end)];
      if (around.some(isRequest)) {
        spans.push(tokens.slice(start, end));
      }
    }
  }
  return spans;
}

function isRequest(token: string): boolean {
  return START_WORDS.has(token) || TIMER_WORDS.has(token) || WORKOUT_WORDS.has(token);
}

function preferredKind<C extends { readonly item: Startable }>(
  candidates: readonly C[],
  tokens: readonly string[],
): C {
  const kind = tokens.some((token) => WORKOUT_WORDS.has(token))
    ? 'workout'
    : tokens.some((token) => TIMER_WORDS.has(token))
      ? 'timer'
      : undefined;
  return candidates.find(({ item }) => item.kind === kind) ?? candidates[0];
}

function toForm(tokens: readonly string[]): NameForm {
  const durations = findSpokenDurations(tokens);
  const words: string[] = [];
  const numbers: NameForm['numbers'][number][] = [];
  for (let i = 0; i < tokens.length;) {
    const duration = durations.find(({ start }) => start === i);
    const value = numberValue(tokens[i]);
    if (duration) {
      numbers.push({ value: duration.seconds, isDuration: true });
    } else if (value !== undefined) {
      numbers.push({ value, isDuration: false });
    } else if (!(numbers.length > 0 && TIMES_WORDS.has(tokens[i]))) {
      words.push(soundOf(tokens[i]));
    }
    i = duration?.end ?? i + 1;
  }
  return { words, numbers };
}

/** 1 for the same name, 0 for entirely different ones. */
function similarity(spoken: NameForm, name: NameForm): number {
  const numbers = compareNumbers(spoken.numbers, name.numbers);
  // Without spaces, as recognizers also split and join words: "Sandsack Runden", "Warmup".
  const a = spoken.words.join('');
  const b = name.words.join('');
  // The same numbers are a good sign, even if the words are hard to recognize.
  const length = Math.max(a.length, b.length) + NUMBER_WEIGHT * name.numbers.length;
  return numbers * (length === 0 ? 1 : 1 - editDistance(a, b) / length);
}

/** Whether only a part of the name was said, e.g. "Sparring" for "Sparring am Montag". */
function partOf(spoken: NameForm, name: NameForm): number {
  const isPart =
    spoken.words.some((word) => word.length > 2) &&
    spoken.words.every((word) => name.words.some((other) => areSimilar(word, other))) &&
    spoken.numbers.every((number) =>
      name.numbers.some((other) => compareNumbers([number], [other]) > 0),
    );
  return isPart ? PART_SCORE : 0;
}

function areSimilar(a: string, b: string): boolean {
  return editDistance(a, b) / Math.max(a.length, b.length) <= 1 - PART_SCORE;
}

/** "3" may stand for "3:00", but any other difference means something else. */
function compareNumbers(a: NameForm['numbers'], b: NameForm['numbers']): number {
  if (a.length !== b.length) {
    return 0;
  }
  return Math.min(
    1,
    ...a.map((number, index) => {
      const other = b[index];
      if (number.isDuration === other.isDuration) {
        return number.value === other.value ? 1 : 0;
      }
      const [plain, duration] = number.isDuration ? [other, number] : [number, other];
      return plain.value * 60 === duration.value ? 0.9 : 0;
    }),
  );
}
