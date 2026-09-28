import { SpokenDuration, findSpokenDurations, tokenize } from './spoken-duration';

export type ClockMode = 'timer' | 'stopwatch';

export type VoiceCommand =
  /**
   * Counts a round down; without a length, the last timer is reused. With a break, rounds and
   * breaks alternate endlessly; with a switch length, a signal splits each round into sections.
   */
  | {
      readonly kind: 'timer';
      readonly seconds: number | undefined;
      readonly restSeconds?: number;
      readonly switchSeconds?: number;
    }
  /** Counts a single break down. */
  | { readonly kind: 'rest'; readonly seconds: number }
  | { readonly kind: 'stopwatch'; readonly switchSeconds?: number }
  /** Adds switch signals to what's running, or changes their spacing. */
  | { readonly kind: 'switch'; readonly seconds: number }
  /** Starts over; without a target, whatever is on the clock. */
  | { readonly kind: 'restart'; readonly target: ClockMode | undefined }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'new-round' }
  | { readonly kind: 'reset' }
  /** Asks for the time on the clock. */
  | { readonly kind: 'time' };

type Keyword =
  | ClockMode
  | 'reset'
  | 'restart'
  | 'pause'
  | 'break'
  | 'round'
  | 'work'
  | 'switch'
  | 'resume'
  | 'start'
  | 'time';

/**
 * German and English wording per keyword, in normalized spelling (see `tokenize`). Both languages
 * are always understood, whichever language the recognizer listens in. Where phrases overlap, the
 * longest one wins, so "stop watch" is the stopwatch and "Pause beenden" resumes.
 */
const KEYWORD_PHRASES: Readonly<Record<Keyword, readonly string[]>> = {
  stopwatch: ['stopwatch', 'stop watch', 'stoppuhr', 'stopp uhr', 'stop uhr', 'stopuhr'],
  timer: [
    'timer',
    'countdown',
    'count down',
    'intervalltimer',
    'intervall timer',
    'interval timer',
  ],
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
  // Pauses the clock; with a length, it's a break ("Pause 1 Minute").
  break: ['pause', 'break', 'rest', 'erholung', 'pausentimer'],
  round: ['round', 'runde', 'lap'],
  // Names the round length: "3 Minuten Runden", "3 minutes work".
  work: [
    'runden',
    'rounds',
    'arbeit',
    'work',
    'belastung',
    'intervall',
    'intervalle',
    'interval',
    'intervals',
  ],
  // Names the section length within a round: "30er Wechsel", "switch every 30 seconds".
  switch: [
    'wechsel',
    'wechseln',
    'seitenwechsel',
    'switch',
    'switches',
    'change',
    'changes',
    'abschnitt',
    'abschnitte',
  ],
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

type DurationRole = 'work' | 'rest' | 'switch';

/** Keywords that say what a duration next to them is for. */
const DURATION_ROLES: Partial<Record<Keyword, DurationRole>> = {
  timer: 'work',
  round: 'work',
  work: 'work',
  break: 'rest',
  switch: 'switch',
};

/**
 * Words that may stand between a keyword and its duration: "Pause von 1 Minute". Not "mit" or
 * "und", which start the next part: in "Timer mit 30er Wechsel", the 30 belongs to the switch.
 */
const FILLERS: ReadonlySet<string> = new Set([
  'von',
  'of',
  'je',
  'alle',
  'jede',
  'jeder',
  'every',
  'each',
  'für',
  'for',
  'auf',
  'at',
  'à',
  'zu',
  'der',
  'die',
  'das',
  'den',
  'dem',
  'the',
]);

interface Phrase {
  readonly words: readonly string[];
  readonly keyword: Keyword;
}

interface KeywordMatch {
  readonly keyword: Keyword;
  /** Index of the first token. */
  readonly start: number;
  /** Index of the first token after the phrase. */
  readonly end: number;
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
 * Reads a command from one recognized phrase, e.g. "Timer 3 Minuten", "Timer 3 Minuten, 1 Minute
 * Pause, mit 30er Wechsel", "start stopwatch", "neue Runde" or "pause". Returns `undefined` for
 * anything else, so conversation, and the app's own spoken time, is ignored.
 */
export function parseVoiceCommand(transcript: string): VoiceCommand | undefined {
  const tokens = tokenize(transcript);
  const matches = findKeywords(tokens);
  const has = (keyword: Keyword) => matches.some((match) => match.keyword === keyword);
  const lengths = assignRoles(tokens, findSpokenDurations(tokens), matches);
  const { work, rest } = lengths;
  const switchSeconds = lengths.switch;
  const target: ClockMode | undefined = has('stopwatch')
    ? 'stopwatch'
    : has('timer')
      ? 'timer'
      : undefined;

  if (has('reset')) {
    return { kind: 'reset' };
  }
  if (has('restart')) {
    return work !== undefined && target !== 'stopwatch'
      ? { kind: 'timer', seconds: work, restSeconds: rest, switchSeconds }
      : { kind: 'restart', target };
  }
  if (!has('pause')) {
    if (target === 'stopwatch') {
      if (switchSeconds !== undefined) {
        return { kind: 'stopwatch', switchSeconds };
      }
    } else if (work !== undefined) {
      // A length alone is not enough: the app's own spoken time must not start a timer.
      const intended =
        target === 'timer' ||
        has('start') ||
        has('work') ||
        has('round') ||
        rest !== undefined ||
        switchSeconds !== undefined;
      if (intended) {
        return { kind: 'timer', seconds: work, restSeconds: rest, switchSeconds };
      }
    } else if (target === 'timer' && (rest !== undefined || switchSeconds !== undefined)) {
      // "Timer mit 30er Wechsel": the last round length, with these changes
      return { kind: 'timer', seconds: undefined, restSeconds: rest, switchSeconds };
    } else if (rest !== undefined) {
      return { kind: 'rest', seconds: rest };
    } else if (switchSeconds !== undefined) {
      return has('start')
        ? { kind: 'timer', seconds: undefined, switchSeconds }
        : { kind: 'switch', seconds: switchSeconds };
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

function findKeywords(tokens: readonly string[]): KeywordMatch[] {
  const matches: KeywordMatch[] = [];
  for (let i = 0; i < tokens.length;) {
    const phrase = PHRASES_BY_FIRST_WORD.get(tokens[i])?.find((candidate) =>
      candidate.words.every((word, offset) => tokens[i + offset] === word),
    );
    if (phrase) {
      matches.push({ keyword: phrase.keyword, start: i, end: i + phrase.words.length });
      i += phrase.words.length;
    } else {
      i++;
    }
  }
  return matches;
}

/**
 * Gives each duration a role from a keyword right before it ("Timer 3 Minuten", "Pause 1 Minute",
 * "Wechsel alle 30 Sekunden"), or else right after it ("1 Minute Pause", "30er Wechsel"). Each
 * keyword serves one duration, and each role takes the first duration offered. A duration without
 * a keyword is the round length.
 */
function assignRoles(
  tokens: readonly string[],
  durations: readonly SpokenDuration[],
  matches: readonly KeywordMatch[],
): Partial<Record<DurationRole, number>> {
  const lengths: Partial<Record<DurationRole, number>> = {};
  const used = new Set<KeywordMatch>();
  const freeRole = (match: KeywordMatch | undefined) => {
    const role = match && !used.has(match) ? DURATION_ROLES[match.keyword] : undefined;
    return role !== undefined && lengths[role] === undefined ? role : undefined;
  };

  for (const duration of durations) {
    let before = duration.start - 1;
    while (before >= 0 && FILLERS.has(tokens[before])) {
      before--;
    }
    const preceding = matches.find((match) => match.end === before + 1);
    const following = matches.find((match) => match.start === duration.end);
    const match = [preceding, following].find((candidate) => freeRole(candidate) !== undefined);
    const role = match ? freeRole(match) : lengths.work === undefined ? 'work' : undefined;
    if (match) {
      used.add(match);
    }
    if (role) {
      lengths[role] = duration.seconds;
    }
  }
  return lengths;
}
