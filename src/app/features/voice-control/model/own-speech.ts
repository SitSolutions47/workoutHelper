import { editDistance, soundOf } from './sound-alike';
import { findSpokenDurations, numberValue, tokenize } from './spoken-duration';

/** From here on, words count as the ones said. Recognizers turn "Halbzeit" into "Halt, Zeit". */
const MIN_SIMILARITY = 0.8;

/**
 * Takes what the app said itself out of a transcript, since the microphone hears that too: "Runde
 * 3 von 6" must not skip a round, and with "Jab" called meanwhile, "Jab Stopp" still means "Stopp".
 * Everything said counts for one time heard. Returns an empty text if nothing else was heard.
 */
export function withoutOwnSpeech(transcript: string, said: readonly string[]): string {
  const tokens = tokenize(transcript);
  const seconds = onlyDuration(tokens);
  let others = tokens;
  /** Words of which only some were heard. */
  const own: string[] = [];
  for (const text of said) {
    const words = tokenize(text);
    const saidSeconds = onlyDuration(words);
    if (saidSeconds === undefined) {
      const span = findSimilar(others, words);
      if (span) {
        others = [...others.slice(0, span.start), ...others.slice(span.end)];
      } else {
        own.push(...words.map(comparable));
      }
    } else if (saidSeconds === seconds) {
      // A time can be written in many ways: "1 Minute 30 Sekunden", "90 Sekunden", "1:30".
      return '';
    }
    // Otherwise a time stays: it means nothing alone, but a lot in "Timer 1 Minute".
  }
  others = others.filter((token) => {
    const index = own.indexOf(comparable(token));
    if (index >= 0) {
      own.splice(index, 1);
    }
    return index < 0;
  });
  return others.length === tokens.length ? transcript : others.join(' ');
}

/** The words in a row that sound most like the ones said, if any do. */
function findSimilar(
  tokens: readonly string[],
  said: readonly string[],
): { readonly start: number; readonly end: number } | undefined {
  const wanted = said.map(comparable).join('');
  let best: { start: number; end: number } | undefined;
  let bestSimilarity = MIN_SIMILARITY;
  for (let start = 0; start < tokens.length; start++) {
    for (let end = start + 1; end <= tokens.length; end++) {
      const heard = tokens.slice(start, end).map(comparable).join('');
      const similarity = 1 - editDistance(heard, wanted) / Math.max(heard.length, wanted.length);
      if (similarity >= bestSimilarity && !(best && similarity === bestSimilarity)) {
        best = { start, end };
        bestSimilarity = similarity;
      }
    }
  }
  return best;
}

/** The seconds if the words are nothing but one duration. */
function onlyDuration(tokens: readonly string[]): number | undefined {
  const [duration] = findSpokenDurations(tokens);
  return duration?.start === 0 && duration.end === tokens.length ? duration.seconds : undefined;
}

/** Recognizers write numbers as digits or words, and words as they please. */
function comparable(token: string): string {
  return String(numberValue(token) ?? soundOf(token));
}
