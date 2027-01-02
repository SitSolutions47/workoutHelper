import { PhraseMatch, createPhraseFinder } from '../../voice-control/model/phrase-finder';
import { findSpokenDurations, numberValue } from '../../voice-control/model/spoken-duration';
import { ExerciseMatch, findExercise } from './exercise-names';
import { SET_LIMITS, SetKind, SetValues } from './logged-exercise';
import { SpokenPhrase, readPhrase } from './spoken-phrase';
import { SpokenSet, readSpokenSet } from './spoken-set';

export type LogCommand =
  /** Starts the workout; the title is empty if none was said. */
  | { readonly kind: 'start'; readonly title: string }
  /** The name is empty if it will be said next. */
  | { readonly kind: 'exercise'; readonly name: string }
  | { readonly kind: 'rename-exercise'; readonly name: string }
  | { readonly kind: 'delete-exercise' }
  | {
      readonly kind: 'set';
      /** Undefined if not said, which mostly means a working set. */
      readonly setKind?: SetKind;
      readonly values: SetValues;
      readonly hasSameWeight: boolean;
      /** Whether it's the same as the one before, except for the values said. */
      readonly isRepeated: boolean;
    }
  /** Values without saying what for: they complete or correct a set. */
  | { readonly kind: 'values'; readonly values: SetValues; readonly isCorrection: boolean }
  /** Ends a set. With a length, the pause has a goal. */
  | { readonly kind: 'rest'; readonly seconds?: number }
  /** Goes on with the next set, or starts the workout. */
  | { readonly kind: 'next' }
  /** The text is empty if it will be said next. */
  | { readonly kind: 'note'; readonly text: string }
  | { readonly kind: 'delete-set' }
  | { readonly kind: 'undo' }
  | { readonly kind: 'end' }
  /** Goes on with a workout that was ended. */
  | { readonly kind: 'reopen' }
  | { readonly kind: 'time' }
  | { readonly kind: 'total' }
  | { readonly kind: 'clock' };

/** What is known while a command is read. */
export interface LogContext {
  /** Names of exercises the user has done before. */
  readonly exercises: readonly string[];
  /** Number the next set would have. */
  readonly nextSet: number;
}

type Keyword =
  | 'start-workout'
  | 'end-workout'
  | 'reopen'
  | 'exercise'
  | 'rename-exercise'
  | 'delete-exercise'
  | SetKind
  | 'repeat'
  | 'delete-set'
  | 'rest'
  | 'done'
  | 'next'
  | 'note'
  | 'undo'
  | 'correction'
  | 'time'
  | 'total'
  | 'clock';

const START_WORDS = [
  'start',
  'starte',
  'starten',
  'startet',
  'begin',
  'beginne',
  'beginnen',
  'beginnt',
];
const END_WORDS = [
  ...['ende', 'end', 'beenden', 'beende', 'beendet', 'fertig', 'vorbei', 'abschliessen', 'stoppen'],
  ...['stoppe', 'stopp', 'stop', 'finish', 'finished', 'done', 'over', 'complete', 'completed'],
];
const WORKOUT_WORDS = [
  ...['workout', 'training', 'log', 'logging', 'protokoll', 'einheit', 'trainingseinheit'],
  ...['session', 'krafttraining'],
];
const SET_WORDS = ['satz', 'set', 'sett', 'seth'];
const EXERCISE_WORDS = ['übung', 'exercise'];
const WARMUP_WORDS = ['warm up', 'warmup', 'aufwärm', 'aufwärmen', 'aufwärmung'];

/** "Workout beenden" and "end workout": both orders, whatever the language. */
function combine(a: readonly string[], b: readonly string[]): string[] {
  return a.flatMap((first) => b.flatMap((second) => [`${first} ${second}`, `${second} ${first}`]));
}

/**
 * German and English wording per keyword, in normalized spelling (see `tokenize`). Both are always
 * understood. Articles are left out before, so "end the workout" is in here as well.
 */
const findKeywords = createPhraseFinder<Keyword>({
  'start-workout': [
    ...combine(WORKOUT_WORDS, START_WORDS),
    ...WORKOUT_WORDS.flatMap((word) => ['neues', 'neue', 'new'].map((first) => `${first} ${word}`)),
    ...['workout los'],
  ],
  'end-workout': [
    ...combine(WORKOUT_WORDS, [...END_WORDS, 'speichern', 'save']),
    ...['ende', 'end', 'beenden', 'beende', 'finish', 'feierabend', 'schluss', 'schluss für heute'],
  ],
  reopen: combine(WORKOUT_WORDS, [
    ...['fortsetzen', 'weitermachen', 'weiterführen', 'weiter', 'resume', 'continue', 'reopen'],
  ]),
  exercise: [
    ...EXERCISE_WORDS,
    ...['neue', 'neuen', 'nächste', 'nächsten', 'new', 'next'].flatMap((first) =>
      EXERCISE_WORDS.map((word) => `${first} ${word}`),
    ),
  ],
  'rename-exercise': [
    ...['übung umbenennen', 'übung umbenennen in', 'übung heisst', 'übung korrektur'],
    ...['korrektur übung', 'rename exercise', 'rename exercise to', 'exercise is called'],
  ],
  'delete-exercise': combine(
    [...EXERCISE_WORDS, 'letzte übung', 'last exercise'],
    ['löschen', 'lösche', 'entfernen', 'entferne', 'delete', 'remove'],
  ),
  warmup: [
    ...WARMUP_WORDS,
    ...WARMUP_WORDS.flatMap((first) => SET_WORDS.map((word) => `${first} ${word}`)),
    ...['aufwärmsatz', 'aufwärmset', 'warmupsatz', 'warmupset', 'warm upset', 'warm upsatz'],
  ],
  work: [
    ...SET_WORDS,
    ...['nächster', 'nächsten', 'nächstes', 'neuer', 'neuen', 'neues', 'next', 'new'].flatMap(
      (first) => SET_WORDS.map((word) => `${first} ${word}`),
    ),
    ...['arbeitssatz', 'arbeitsset', 'working set', 'work set', 'top set', 'topset', 'top satz'],
    ...['topsatz'],
  ],
  drop: ['drop set', 'dropset', 'drop satz', 'dropsatz', 'reduktionssatz'],
  repeat: [
    ...['noch ein satz', 'noch einen satz', 'noch ein set', 'noch einer', 'nochmal', 'noch mal'],
    ...['noch einmal', 'gleicher satz', 'gleichen satz', 'gleiches set', 'selber satz'],
    ...['gleiche nochmal', 'wiederholen', 'wiederhole', 'another set', 'one more set', 'same set'],
    ...['same again', 'again', 'repeat', 'repeat set'],
  ],
  'delete-set': combine(
    [...SET_WORDS, 'letzten satz', 'letzter satz', 'letztes set', 'last set'],
    ['löschen', 'lösche', 'entfernen', 'entferne', 'delete', 'remove'],
  ),
  rest: [
    ...['pause', 'rest', 'break', 'erholung', 'ausruhen', 'satzpause', 'übungspause'],
    ...['satz pause', 'set pause', 'pausieren', 'stop', 'stopp', 'halt'],
  ],
  done: [
    ...combine([...SET_WORDS, ...EXERCISE_WORDS], END_WORDS),
    ...['fertig', 'done', 'geschafft', 'erledigt'],
  ],
  next: [
    ...START_WORDS,
    ...['weiter', 'continue', 'resume', 'go', 'go on', 'los', 'los gehts', 'los geht s'],
    ...['auf gehts', 'auf geht s', 'weiter gehts', 'weiter geht s', 'weitermachen', 'let s go'],
    ...['lets go'],
    ...combine(['pause', 'rest', 'break'], END_WORDS),
  ],
  note: ['notiz', 'notiere', 'note', 'kommentar', 'comment', 'anmerkung'],
  undo: ['rückgängig', 'rückgängig machen', 'mach rückgängig', 'undo', 'falsch', 'wrong'],
  correction: [
    ...['korrektur', 'korrigiere', 'korrigieren', 'ändere', 'ändern', 'correction', 'correct'],
    ...['change', 'stattdessen', 'instead'],
  ],
  time: ['zeit', 'time', 'wie lange', 'how long', 'status'],
  total: ['gesamtzeit', 'insgesamt', 'total time', 'total'],
  clock: [
    ...['timer modus', 'timermodus', 'timer mode', 'zum timer', 'zurück zum timer', 'clock mode'],
    ...['uhr modus', 'to timer'],
  ],
});

/** Words around a command that don't change what it means. */
const SOFT_WORDS: ReadonlySet<string> = new Set([
  ...['ich', 'wir', 'mach', 'mache', 'machen', 'noch', 'eine', 'ein', 'einen', 'kurze', 'kurz'],
  ...['jetzt', 'mal', 'dann', 'und', 'so', 'okay', 'ok', 'von', 'für', 'mit', 'bin', 'ist', 'sind'],
  ...[
    'i',
    'we',
    'm',
    'am',
    'take',
    'a',
    'an',
    'now',
    'then',
    'and',
    'of',
    'for',
    'is',
    'are',
    'to',
  ],
  ...['short', 'quick', 'in', 'auf', 'heute', 'today', 'ja', 'yes', 'nein', 'no', 'zu', 'zum'],
]);

/** Words between "Übung" and its name. */
const NAMING_WORDS: ReadonlySet<string> = new Set([
  ...[
    'ist',
    'heisst',
    'namens',
    'name',
    'is',
    'called',
    'named',
    'mit',
    'jetzt',
    'kommt',
    'in',
    'to',
  ],
]);

const SET_KEYWORDS: readonly Keyword[] = ['warmup', 'work', 'drop', 'repeat'];
/** What ends the values of a set that were said before. */
const NEXT_PARTS: readonly Keyword[] = [
  ...SET_KEYWORDS,
  ...(['exercise', 'rest', 'done', 'end-workout', 'undo', 'delete-set'] as const),
];

/** Pauses said without a unit are seconds from here on: "Pause 90", but "Pause 2". */
const MIN_BARE_SECONDS = 10;

interface Reading {
  readonly commands: readonly LogCommand[];
  /** How sure it is, to choose between what may have been said. */
  readonly score: number;
}

/**
 * Reads what was said during a workout, e.g. "Neue Übung Overhead Press", "Warm-up Satz 10 x 45 kg",
 * "set 5x55 kg, 2 RIR" or "Pause". One phrase can hold several commands: "Übung Dips, Satz 12 mal".
 * Of the transcripts, the one that makes the most sense counts. Returns `undefined` if none does, so
 * other people's talk is ignored.
 */
export function readLogCommands(
  transcripts: readonly string[],
  context: LogContext,
): { readonly heard: string; readonly commands: readonly LogCommand[] } | undefined {
  let best: (Reading & { readonly heard: string }) | undefined;
  for (const heard of transcripts) {
    const reading = new LogPhraseReader(readPhrase(heard), context).read();
    if (reading && reading.score > (best?.score ?? -Infinity)) {
      best = { ...reading, heard };
    }
  }
  return best;
}

/** Takes one phrase apart. */
class LogPhraseReader {
  private readonly tokens: readonly string[];
  private readonly commands: LogCommand[] = [];
  private score = 0;

  constructor(
    private readonly phrase: SpokenPhrase,
    private readonly context: LogContext,
  ) {
    this.tokens = phrase.tokens;
  }

  read(): Reading | undefined {
    const all = findKeywords(this.tokens);
    // Everything after "Notiz" is the note, whatever it says.
    const note = all.find(({ keyword }) => keyword === 'note');
    const end = note?.start ?? this.tokens.length;
    const isRead = this.readCommands(
      all.filter((match) => match.start < end),
      end,
    );
    if (!isRead || (note && note.start > 0 && this.commands.length === 0)) {
      return undefined;
    }
    if (note) {
      const text = this.phrase.textOf(note.end, this.tokens.length);
      this.commands.push({ kind: 'note', text: text.slice(0, SET_LIMITS.note) });
    }
    return this.commands.length > 0 ? { commands: this.commands, score: this.score } : undefined;
  }

  /** Returns whether everything up to `end` makes sense. */
  private readCommands(matches: readonly PhraseMatch<Keyword>[], end: number): boolean {
    // "Los" and "Zeit" only count on their own: "Satz starten" is about the set.
    const main = matches.filter(({ keyword }) => keyword !== 'next' && keyword !== 'time');
    const parts = main.length > 0 ? main : matches;
    if (parts.length === 0) {
      return end === 0 || this.readValues(0, end, false);
    }
    let position = 0;
    for (let index = 0; index < parts.length;) {
      const match = parts[index];
      if (match.start < position) {
        // It's a part of what was just read, e.g. of a name.
        index++;
        continue;
      }
      const next = parts.slice(index + 1).find(({ keyword, start }) =>
        match.keyword === 'exercise' || match.keyword === 'rename-exercise'
          ? // "Pause" and the like can be a part of the name.
            SET_KEYWORDS.includes(keyword) && this.hasNumber(start, end)
          : match.keyword === 'start-workout'
            ? keyword === 'exercise'
            : NEXT_PARTS.includes(keyword),
      );
      const partEnd = next?.start ?? end;
      if (!this.readPart(match, position, partEnd)) {
        return false;
      }
      position = partEnd;
      index++;
    }
    return true;
  }

  private readPart(match: PhraseMatch<Keyword>, start: number, end: number): boolean {
    const { keyword } = match;
    const isOnly = this.isSoft(start, match.start) && this.isSoft(match.end, end);
    switch (keyword) {
      case 'start-workout': {
        const before = this.nameIn(start, match.start);
        this.commands.push({ kind: 'start', title: this.nameIn(match.end, end) || before });
        return true;
      }
      case 'exercise':
        return this.readExercise(match, start, end);
      case 'rename-exercise': {
        const { name } = this.findName(this.nameIn(match.end, end));
        this.commands.push({ kind: keyword, name });
        return name !== '';
      }
      case 'warmup':
      case 'work':
      case 'drop':
      case 'repeat':
        return this.readSet(match, start, end);
      case 'rest':
      case 'done':
        return this.readRest(match, start, end);
      case 'correction':
        return this.readValues(match.end, end, true) && this.isSoft(start, match.start);
      case 'end-workout':
        // "5 mal 55 Kilo, Ende"
        if (isOnly || this.readValues(start, match.start, false)) {
          this.commands.push({ kind: 'end' });
          return this.isSoft(match.end, end);
        }
        return false;
      case 'note':
        return false;
      default:
        this.commands.push({ kind: keyword });
        return isOnly;
    }
  }

  private readExercise(match: PhraseMatch<Keyword>, start: number, end: number): boolean {
    // "Neue Übung Kniebeugen 10 mal 60 Kilo": the values end the name.
    for (let split = match.end + 1; split < end; split++) {
      const set = readSpokenSet(this.tokens.slice(split, end));
      if (set.isExplicit && set.unknown.length === 0 && this.startsSet(split)) {
        this.addExercise(this.nameIn(match.end, split));
        this.addSet(set, 'work', split, false);
        return true;
      }
    }
    return this.addExercise(this.nameIn(match.end, end) || this.nameIn(start, match.start));
  }

  private addExercise(spoken: string): boolean {
    const { name, score } = this.findName(spoken);
    this.score += score;
    this.commands.push({ kind: 'exercise', name });
    return true;
  }

  private readSet(match: PhraseMatch<Keyword>, start: number, end: number): boolean {
    const isRepeated = match.keyword === 'repeat';
    const setKind = isRepeated ? undefined : (match.keyword as SetKind);
    // "10 mal 45 Kilo Warm-up Satz"
    const from = this.isSoft(start, match.start) ? match.end : start;
    const before =
      from === start ? readSpokenSet(this.tokens.slice(start, match.start)) : undefined;
    const after = readSpokenSet(this.tokens.slice(match.end, end), this.context.nextSet);
    if (before && (!before.isExplicit || before.unknown.length > 0)) {
      return false;
    }
    const set: SpokenSet = before
      ? { ...after, values: { ...before.values, ...after.values }, isExplicit: true }
      : after;
    const hasValues = Object.keys(set.values).length > 0 || set.hasSameWeight;
    if (!hasValues && set.unknown.length > 0) {
      return false;
    }
    this.addSet(set, setKind, match.end, isRepeated);
    return true;
  }

  /** What wasn't understood becomes a note, so nothing that was said is lost. */
  private addSet(
    set: SpokenSet,
    setKind: SetKind | undefined,
    offset: number,
    isRepeated: boolean,
  ): void {
    const note = set.unknown
      .map(({ start, end }) => this.phrase.textOf(offset + start, offset + end))
      .filter((text) => text !== '')
      .join(', ')
      .slice(0, SET_LIMITS.note);
    this.score -= set.unknown.length;
    const values = note ? { ...set.values, note } : set.values;
    const { hasSameWeight } = set;
    this.commands.push({
      kind: 'set',
      ...(setKind ? { setKind } : {}),
      values,
      hasSameWeight,
      isRepeated,
    });
  }

  private readValues(start: number, end: number, isCorrection: boolean): boolean {
    const set = readSpokenSet(this.tokens.slice(start, end));
    const isClear = set.unknown.length === 0 && Object.keys(set.values).length > 0;
    if (isClear && (set.isExplicit || isCorrection)) {
      this.commands.push({ kind: 'values', values: set.values, isCorrection });
      return true;
    }
    return false;
  }

  private readRest(match: PhraseMatch<Keyword>, start: number, end: number): boolean {
    const before = this.tokens.slice(start, match.start);
    const after = this.tokens.slice(match.end, end);
    const isPause = match.keyword === 'rest';
    const seconds = isPause ? (readLength(after) ?? readLength(before)) : undefined;
    const isBeforeRead = this.isSoft(start, match.start) || readLength(before) !== undefined;
    if (!(isPause && isBeforeRead) && !this.isSoft(start, match.start)) {
      // "5 mal 55 Kilo, Pause", and after a set "nur 4 geschafft".
      if (!this.readValues(start, match.start, match.keyword === 'done')) {
        return false;
      }
    }
    this.commands.push({ kind: 'rest', ...(seconds === undefined ? {} : { seconds }) });
    return this.isSoft(match.end, end) || (isPause && readLength(after) !== undefined);
  }

  private findName(spoken: string): ExerciseMatch {
    return spoken === ''
      ? { name: '', score: -1 }
      : findExercise(spoken.slice(0, SET_LIMITS.exerciseName), this.context.exercises);
  }

  /** The words without the ones that only introduce a name. */
  private nameIn(start: number, end: number): string {
    while (start < end && (NAMING_WORDS.has(this.tokens[start]) || this.isSoft(start, start + 1))) {
      start++;
    }
    return this.phrase.textOf(start, end);
  }

  /** Whether a number starts here that isn't a part of one before, like in "1:30" or "2 Minuten 30". */
  private startsSet(index: number): boolean {
    return numberValue(this.tokens[index]) !== undefined || /^\d/.test(this.tokens[index]);
  }

  private hasNumber(start: number, end: number): boolean {
    return this.tokens
      .slice(start, end)
      .some((token) => /^\d/.test(token) || numberValue(token) !== undefined);
  }

  private isSoft(start: number, end: number): boolean {
    return this.tokens.slice(start, end).every((token) => SOFT_WORDS.has(token));
  }
}

/** The length of a pause if the words say nothing else. */
function readLength(tokens: readonly string[]): number | undefined {
  const words = tokens.filter((token) => !SOFT_WORDS.has(token));
  const [duration] = findSpokenDurations(words);
  if (duration) {
    return duration.start === 0 && duration.end === words.length ? duration.seconds : undefined;
  }
  const value = words.length === 1 ? numberValue(words[0]) : undefined;
  return value && (value < MIN_BARE_SECONDS ? value * 60 : value);
}
