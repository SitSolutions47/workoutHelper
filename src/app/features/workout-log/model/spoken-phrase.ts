import { tokenize } from '../../voice-control/model/spoken-duration';

/** Say nothing, and stand between words that belong together: "beende das Workout". */
const SKIPPED: ReadonlySet<string> = new Set([
  ...['der', 'die', 'das', 'den', 'dem', 'the'],
  ...['mein', 'meine', 'meinen', 'meines', 'my', 'bitte', 'please'],
]);

/** A transcript as comparable words that still know where they come from. */
export interface SpokenPhrase {
  readonly tokens: readonly string[];
  /** What was said between two tokens, with its capital letters. */
  readonly textOf: (start: number, end: number) => string;
}

export function readPhrase(transcript: string): SpokenPhrase {
  // Otherwise "10 × 45" would lose its sign when the words are read one by one.
  const words = transcript
    .replace(/(\d)\s*[x×*]\s*(?=\d)/gi, '$1 x ')
    .split(/\s+/)
    .filter((word) => word !== '');
  const tokens = words.flatMap((word, source) =>
    tokenize(word)
      .filter((token) => !SKIPPED.has(token))
      .map((token) => ({ token, source })),
  );
  return {
    tokens: tokens.map(({ token }) => token),
    textOf: (start, end) =>
      start < end && start < tokens.length
        ? words
            .slice(tokens[start].source, tokens[end - 1].source + 1)
            .join(' ')
            .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')
        : '',
  };
}
