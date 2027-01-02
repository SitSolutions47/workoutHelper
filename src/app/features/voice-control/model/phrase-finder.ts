export interface PhraseMatch<Keyword extends string> {
  readonly keyword: Keyword;
  /** Index of the first token. */
  readonly start: number;
  /** Index of the first token after the phrase. */
  readonly end: number;
}

/**
 * Finds keywords in words by the phrases that stand for them, in normalized spelling (see
 * `tokenize`). Where phrases overlap, the longest one wins.
 */
export function createPhraseFinder<Keyword extends string>(
  phrases: Readonly<Record<Keyword, readonly string[]>>,
): (tokens: readonly string[]) => PhraseMatch<Keyword>[] {
  /** By first word, longest first. */
  const byFirstWord = new Map<string, { words: readonly string[]; keyword: Keyword }[]>();
  for (const [keyword, list] of Object.entries(phrases) as [Keyword, readonly string[]][]) {
    for (const phrase of list) {
      const words = phrase.split(' ');
      byFirstWord.set(words[0], [...(byFirstWord.get(words[0]) ?? []), { words, keyword }]);
    }
  }
  for (const candidates of byFirstWord.values()) {
    candidates.sort((a, b) => b.words.length - a.words.length);
  }

  return (tokens) => {
    const matches: PhraseMatch<Keyword>[] = [];
    for (let i = 0; i < tokens.length;) {
      const found = byFirstWord
        .get(tokens[i])
        ?.find(({ words }) => words.every((word, offset) => tokens[i + offset] === word));
      if (found) {
        matches.push({ keyword: found.keyword, start: i, end: i + found.words.length });
      }
      i += found?.words.length ?? 1;
    }
    return matches;
  };
}
