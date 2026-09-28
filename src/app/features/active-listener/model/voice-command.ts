import { parseSpokenDuration, tokenize } from './spoken-duration';

export type ClockMode = 'timer' | 'stopwatch';

export type VoiceCommand =
  /** Counts a round down; without a length, the last round's length is reused. */
  | { readonly kind: 'timer'; readonly seconds: number | undefined }
  /** Counts a break down. */
  | { readonly kind: 'rest'; readonly seconds: number }
  | { readonly kind: 'stopwatch' }
  /** Starts over; without a target, whatever is on the clock. */
  | { readonly kind: 'restart'; readonly target: ClockMode | undefined }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'new-round' }
  | { readonly kind: 'reset' }
  /** Asks for the time on the clock. */
  | { readonly kind: 'time' };

type Keyword =
  ClockMode | 'reset' | 'restart' | 'pause' | 'break' | 'round' | 'resume' | 'start' | 'time';

/**
 * German and English wording per keyword, in normalized spelling (see `tokenize`). Both languages
 * are always understood, whichever language the recognizer listens in. Where phrases overlap, the
 * longest one wins, so "stop watch" is the stopwatch and "Pause beenden" resumes.
 */
const KEYWORD_PHRASES: Readonly<Record<Keyword, readonly string[]>> = {
  stopwatch: ['stopwatch', 'stop watch', 'stoppuhr', 'stopp uhr', 'stop uhr', 'stopuhr'],
  timer: ['timer', 'countdown', 'count down'],
  reset: [
    'reset',
    'zurücksetzen',
    'zurück setzen',
    'setz zurück',
    'setze zurück',
    'beenden',
    'beende',
    'end',
    'cancel',
    'abbrechen',
    'brich ab',
    'clear',
  ],
  restart: [
    'restart',
    'neustart',
    'neustarten',
    'neu',
    'neu starten',
    'nochmal',
    'noch mal',
    'noch einmal',
    'von vorne',
    'von vorn',
    'again',
    'start over',
  ],
  pause: [
    'stop',
    'stopp',
    'stoppen',
    'stoppe',
    'halt',
    'anhalten',
    'halte an',
    'hold',
    'freeze',
    'pausieren',
    'pausiere',
    'timeout',
    'time out',
  ],
  // Pauses the clock; with a length, starts a break ("Pause 1 Minute").
  break: ['pause', 'break', 'rest', 'erholung', 'pausentimer'],
  round: ['round', 'runde', 'lap'],
  resume: [
    'resume',
    'continue',
    'unpause',
    'weiter',
    'weitermachen',
    'mach weiter',
    'fortsetzen',
    'fortfahren',
    'go on',
    'carry on',
    'keep going',
    'pause beenden',
    'pause aufheben',
    'end pause',
    'end break',
  ],
  start: ['start', 'starte', 'starten', 'startet', 'go', 'los', 'begin', 'beginne', 'beginnen'],
  time: ['time', 'zeit', 'restzeit', 'wie lange', 'how long', 'status'],
};

interface Phrase {
  readonly words: readonly string[];
  readonly keyword: Keyword;
}

/** Phrases by first word, longest first. */
const PHRASES_BY_FIRST_WORD: ReadonlyMap<string, readonly Phrase[]> = (() => {
  const map = new Map<string, Phrase[]>();
  for (const [keyword, phrases] of Object.entries(KEYWORD_PHRASES) as [Keyword, string[]][]) {
    for (const phrase of phrases) {
      const words = phrase.split(' ');
      map.set(words[0], [...(map.get(words[0]) ?? []), { words, keyword }]);
    }
  }
  for (const phrases of map.values()) {
    phrases.sort((a, b) => b.words.length - a.words.length);
  }
  return map;
})();

/**
 * Reads a command from one recognized phrase, e.g. "Timer 3 Minuten", "start stopwatch",
 * "neue Runde" or "pause". Returns `undefined` for anything else, so conversation, and the app's
 * own spoken time, is ignored.
 */
export function parseVoiceCommand(transcript: string): VoiceCommand | undefined {
  const tokens = tokenize(transcript);
  const keywords = findKeywords(tokens);
  const has = (keyword: Keyword) => keywords.has(keyword);
  const seconds = parseSpokenDuration(tokens);
  const target: ClockMode | undefined = has('stopwatch')
    ? 'stopwatch'
    : has('timer')
      ? 'timer'
      : undefined;

  if (has('reset')) {
    return { kind: 'reset' };
  }
  if (has('restart')) {
    return seconds !== undefined && target !== 'stopwatch'
      ? { kind: 'timer', seconds }
      : { kind: 'restart', target };
  }
  if (seconds !== undefined && !has('pause')) {
    if (has('break')) {
      return { kind: 'rest', seconds };
    }
    // A length alone is not enough: the app's own spoken time must not start a timer.
    if (target === 'timer' || has('start')) {
      return { kind: 'timer', seconds };
    }
  }
  if (has('pause') || has('break')) {
    return { kind: 'pause' };
  }
  if (has('round')) {
    return { kind: 'new-round' };
  }
  if (has('resume')) {
    return { kind: 'resume' };
  }
  if (target === 'stopwatch') {
    return { kind: 'stopwatch' };
  }
  if (target === 'timer') {
    // "Timer 3" lacks a unit; rather than guess, leave it unrecognized.
    return tokens.some((token) => /^\d/.test(token))
      ? undefined
      : { kind: 'timer', seconds: undefined };
  }
  if (has('start')) {
    return { kind: 'resume' };
  }
  if (has('time')) {
    return { kind: 'time' };
  }
  return undefined;
}

function findKeywords(tokens: readonly string[]): Set<Keyword> {
  const found = new Set<Keyword>();
  for (let i = 0; i < tokens.length;) {
    const phrase = PHRASES_BY_FIRST_WORD.get(tokens[i])?.find((candidate) =>
      candidate.words.every((word, offset) => tokens[i + offset] === word),
    );
    if (phrase) {
      found.add(phrase.keyword);
      i += phrase.words.length;
    } else {
      i++;
    }
  }
  return found;
}
