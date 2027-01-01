import { SpokenDuration, findSpokenDurations, numberValue, tokenize } from './spoken-duration';

export type ClockMode = 'timer' | 'stopwatch';

export type VoiceCommand =
  /**
   * Counts a round down; without a length, the last timer is reused. With a break, rounds and
   * breaks alternate, endlessly unless a number of rounds is said; with a switch length, a signal
   * splits each round into sections.
   */
  | {
      readonly kind: 'timer';
      readonly seconds: number | undefined;
      readonly restSeconds?: number;
      readonly switchSeconds?: number;
      readonly rounds?: number;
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
  /** Ends the current round or break early. */
  | { readonly kind: 'skip' }
  /** Goes on with the next timer or break of a workout. */
  | { readonly kind: 'next-part' }
  /** Makes what is counted down right now longer. */
  | { readonly kind: 'extend'; readonly seconds: number }
  /** Asks for the time on the clock. */
  | { readonly kind: 'time' }
  /** Asks for the time until everything is over. */
  | { readonly kind: 'total' }
  | { readonly kind: 'which-round' }
  | { readonly kind: 'louder' }
  | { readonly kind: 'quieter' }
  /** Starts a saved timer or workout; `name` is what was said, as far as it was recognized. */
  | { readonly kind: 'start'; readonly name: string }
  | { readonly kind: 'start-last' }
  | { readonly kind: 'stop-listening' };

type Keyword =
  | ClockMode
  | 'reset'
  | 'restart'
  | 'pause'
  | 'break'
  | 'round'
  | 'next-round'
  | 'which-round'
  | 'work'
  | 'switch'
  | 'resume'
  | 'start'
  | 'go'
  | 'last-timer'
  | 'skip'
  | 'next-part'
  | 'extend'
  | 'time'
  | 'total'
  | 'louder'
  | 'quieter'
  | 'stop-listening';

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
  'next-round': ['neue runde', 'nächste runde', 'nächsten runde', 'new round', 'next round'],
  'which-round': [
    'welche runde',
    'welcher runde',
    'wievielte runde',
    'wie viele runden',
    'wieviele runden',
    'which round',
    'what round',
    'how many rounds',
  ],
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
  start: ['start', 'starte', 'starten', 'startet', 'begin', 'beginne', 'beginnen'],
  // Starts something, but never by name: "Los geht's" isn't about a timer called "geht's".
  go: ['go', 'los'],
  'last-timer': [
    'letzter timer',
    'letzten timer',
    'last timer',
    'schnellstart',
    'quickstart',
    'quick start',
  ],
  skip: ['überspringen', 'überspringe', 'überspring', 'skip'],
  'next-part': [
    'nächster teil',
    'nächsten teil',
    'nächster abschnitt',
    'nächsten abschnitt',
    'nächste übung',
    'next part',
    'next section',
    'next exercise',
  ],
  // Only with a duration: "30 Sekunden länger", "add 30 seconds".
  extend: [
    'länger',
    'mehr',
    'plus',
    'dazu',
    'verlängern',
    'verlängere',
    'verlänger',
    'longer',
    'more',
    'add',
    'extend',
  ],
  time: [
    'time',
    'zeit',
    'restzeit',
    'wie lange',
    'wie viel zeit',
    'wieviel zeit',
    'how long',
    'how much time',
    'status',
  ],
  total: ['insgesamt', 'gesamt', 'gesamtzeit', 'total', 'total time', 'overall'],
  louder: ['lauter', 'louder', 'volume up', 'turn it up', 'turn up'],
  quieter: ['leiser', 'quieter', 'softer', 'volume down', 'turn it down', 'turn down'],
  'stop-listening': [
    'zuhören beenden',
    'zuhören stoppen',
    'nicht mehr zuhören',
    'hör auf zuzuhören',
    'mikrofon aus',
    'mikrofon ausschalten',
    'sprachsteuerung aus',
    'sprachsteuerung ausschalten',
    'sprachsteuerung beenden',
    'stop listening',
    'microphone off',
  ],
};

type DurationRole = 'work' | 'rest' | 'switch';

/** Keywords that say what a duration next to them is for. */
const DURATION_ROLES: Partial<Record<Keyword, DurationRole>> = {
  timer: 'work',
  round: 'work',
  'next-round': 'work',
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

/** Words around a command that don't change what it means. */
const SOFT_WORDS: ReadonlySet<string> = new Set([
  ...FILLERS,
  ...['bitte', 'mal', 'jetzt', 'mach', 'mache', 'und', 'mit', 'um', 'in', 'noch', 'bis'],
  ...['ein', 'eine', 'einen', 'einer', 'mein', 'meine', 'meinen', 'training', 'workout', 'ton'],
  ...['es', 'ist', 'sind', 'wir', 'ich', 'habe', 'haben', 'geht', 'dauert'],
  ...['please', 'now', 'and', 'with', 'by', 'it', 'a', 'an', 'my', 'until', 'sound'],
  ...['is', 'are', 'we', 'i', 'do', 'have', 'left', 'remaining'],
]);

/** What follows the number of rounds: "6 Runden", and right before a duration "6 mal 3 Minuten". */
const ROUNDS_WORDS: ReadonlySet<string> = new Set(['runden', 'rounds']);
const TIMES_WORDS: ReadonlySet<string> = new Set(['mal', 'x', 'times']);
const MAX_ROUNDS = 99;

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
 *
 * `strict` is for a training, where people also talk about rounds and breaks: then the phrase may
 * hold nothing but the command, and "Runde" alone is none.
 */
export function parseVoiceCommand(
  transcript: string,
  { strict = false } = {},
): VoiceCommand | undefined {
  const tokens = tokenize(transcript);
  const durations = findSpokenDurations(tokens);
  const foundRounds = findRounds(tokens, durations);
  const rounds = foundRounds?.count;
  const matches = findKeywords(tokens);
  if (foundRounds && !matches.some(({ end }) => end === foundRounds.match.end)) {
    // In "6 mal 3 Minuten", the duration is the round length.
    matches.push(foundRounds.match);
  }
  const has = (keyword: Keyword) => matches.some((match) => match.keyword === keyword);
  const isFree = (index: number) =>
    !SOFT_WORDS.has(tokens[index]) &&
    !matches.some(({ start, end }) => index >= start && index < end);
  const unknown = tokens.filter(
    (token, index) =>
      isFree(index) &&
      numberValue(token) === undefined &&
      !durations.some(({ start, end }) => index >= start && index < end),
  );
  // Numbers and everything else in between belong to the name: "Profi 12 mal 3".
  const free = tokens.flatMap((_, index) => (isFree(index) ? [index] : []));
  const name = tokens.slice(free.at(0) ?? 0, (free.at(-1) ?? -1) + 1).join(' ');
  const named: VoiceCommand = { kind: 'start', name: asSaid(name, transcript) };
  if (strict && unknown.length > 0) {
    return has('start') ? named : undefined;
  }

  if (has('stop-listening')) {
    return { kind: 'stop-listening' };
  }
  if (has('last-timer')) {
    return { kind: 'start-last' };
  }
  if (has('skip')) {
    return { kind: 'skip' };
  }
  if (has('next-part')) {
    return { kind: 'next-part' };
  }
  if (has('which-round')) {
    return { kind: 'which-round' };
  }
  if (has('extend')) {
    // "30 more seconds" has the keyword in the middle.
    const seconds = (durations[0] ?? findSpokenDurations(withoutKeyword(tokens, matches)).at(0))
      ?.seconds;
    if (seconds !== undefined) {
      return { kind: 'extend', seconds };
    }
  }
  if (has('louder') || has('quieter')) {
    return { kind: has('louder') ? 'louder' : 'quieter' };
  }
  if (has('total')) {
    return { kind: 'total' };
  }

  const lengths = assignRoles(tokens, separateBreaks(tokens, durations, matches), matches);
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
      ? { kind: 'timer', seconds: work, restSeconds: rest, switchSeconds, rounds }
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
        has('go') ||
        has('work') ||
        has('round') ||
        has('next-round') ||
        rounds !== undefined ||
        rest !== undefined ||
        switchSeconds !== undefined;
      if (intended) {
        return { kind: 'timer', seconds: work, restSeconds: rest, switchSeconds, rounds };
      }
    } else if (
      (rounds !== undefined && (target === 'timer' || has('start'))) ||
      (target === 'timer' && (rest !== undefined || switchSeconds !== undefined))
    ) {
      // "Timer mit 30er Wechsel": the last round length, with these changes
      return { kind: 'timer', seconds: undefined, restSeconds: rest, switchSeconds, rounds };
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
  if (has('next-round') || (has('round') && !strict)) {
    return { kind: 'new-round' };
  }
  if (has('resume')) {
    return { kind: 'resume' };
  }
  if (target === 'stopwatch') {
    return { kind: 'stopwatch' };
  }
  if (unknown.length > 0 && (has('start') || target === 'timer')) {
    return named;
  }
  if (target === 'timer') {
    // "Timer 3" lacks a unit; rather than guess, leave it unrecognized.
    return tokens.some((token) => /^\d/.test(token))
      ? undefined
      : { kind: 'timer', seconds: undefined };
  }
  if (has('start') || has('go')) {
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

function withoutKeyword(tokens: readonly string[], matches: readonly KeywordMatch[]): string[] {
  return tokens.filter(
    (_, index) => !matches.some(({ start, end }) => index >= start && index < end),
  );
}

/** With the capital letters of the transcript, if the name is in there as it is. */
function asSaid(name: string, transcript: string): string {
  const start = transcript.toLowerCase().indexOf(name);
  return start < 0 ? name : transcript.slice(start, start + name.length);
}

/** The number of rounds: "6 Runden", or "6 mal 3 Minuten" right before a duration. */
function findRounds(
  tokens: readonly string[],
  durations: readonly SpokenDuration[],
): { readonly count: number; readonly match: KeywordMatch } | undefined {
  for (let i = 0; i < tokens.length - 1; i++) {
    const count = numberValue(tokens[i]);
    const isCount =
      ROUNDS_WORDS.has(tokens[i + 1]) ||
      (TIMES_WORDS.has(tokens[i + 1]) && durations.some(({ start }) => start === i + 2));
    if (
      isCount &&
      count !== undefined &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= MAX_ROUNDS &&
      !durations.some(({ start, end }) => i >= start && i < end)
    ) {
      return { count, match: { keyword: 'work', start: i, end: i + 2 } };
    }
  }
  return undefined;
}

/**
 * Recognizers leave out commas, so "Timer 3 Minuten, 30 Sekunden Pause" first reads as one duration
 * of 3:30. With the break named after it and the round before it, those are two.
 */
function separateBreaks(
  tokens: readonly string[],
  durations: readonly SpokenDuration[],
  matches: readonly KeywordMatch[],
): SpokenDuration[] {
  return durations.flatMap((duration) => {
    const { start, end } = duration;
    const preceding = matches.find((match) => match.end === skipFillers(tokens, start - 1) + 1);
    const following = matches.find((match) => match.start === end);
    if (
      following?.keyword !== 'break' ||
      !preceding ||
      DURATION_ROLES[preceding.keyword] !== 'work'
    ) {
      return [duration];
    }
    for (let split = start + 1; split < end; split++) {
      const [work, rest] = [tokens.slice(start, split), tokens.slice(split, end)].map(
        (part) => findSpokenDurations(part).find((found) => found.end === part.length)?.seconds,
      );
      if (work !== undefined && rest !== undefined && work + rest === duration.seconds) {
        return [
          { seconds: work, start, end: split },
          { seconds: rest, start: split, end },
        ];
      }
    }
    return [duration];
  });
}

/** Index of the last word up to `index` that says something. */
function skipFillers(tokens: readonly string[], index: number): number {
  while (index >= 0 && FILLERS.has(tokens[index])) {
    index--;
  }
  return index;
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
    const before = skipFillers(tokens, duration.start - 1);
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
