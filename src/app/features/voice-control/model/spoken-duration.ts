/**
 * Reads durations from speech transcripts in German and English, e.g. "3 Minuten", "1 minute 30",
 * "eineinhalb Minuten", "thirty seconds", "1:30" or "30er". Recognizers write numbers as digits or
 * as words depending on the engine and the number, so both are understood.
 */

/** Seconds per unit. */
const UNITS: ReadonlyMap<string, number> = new Map([
  ...['s', 'sec', 'secs', 'second', 'seconds', 'sek', 'sekunde', 'sekunden'].map(
    (word) => [word, 1] as const,
  ),
  ...['m', 'min', 'mins', 'minute', 'minutes', 'minuten'].map((word) => [word, 60] as const),
  ...['h', 'std', 'hour', 'hours', 'stunde', 'stunden'].map((word) => [word, 3600] as const),
]);

/** Articles count as 1 ("eine Minute", "every minute"), but only right before a unit. */
const ARTICLES: ReadonlySet<string> = new Set([
  'a',
  'an',
  'ein',
  'eine',
  'einen',
  'einer',
  'eines',
  'einem',
  'jede',
  'jeder',
  'jedes',
  'every',
  'each',
]);

const ONES: ReadonlyMap<string, number> = new Map([
  ...[...ARTICLES].map((word) => [word, 1] as const),
  ...(
    [
      ['null', 'zero'],
      ['eins', 'one'],
      ['zwei', 'two'],
      ['drei', 'three'],
      ['vier', 'four'],
      ['fünf', 'five'],
      ['sechs', 'six'],
      ['sieben', 'seven'],
      ['acht', 'eight'],
      ['neun', 'nine'],
      ['zehn', 'ten'],
      ['elf', 'eleven'],
      ['zwölf', 'twelve'],
      ['dreizehn', 'thirteen'],
      ['vierzehn', 'fourteen'],
      ['fünfzehn', 'fifteen'],
      ['sechzehn', 'sixteen'],
      ['siebzehn', 'seventeen'],
      ['achtzehn', 'eighteen'],
      ['neunzehn', 'nineteen'],
    ] as const
  ).flatMap(([de, en], value) => [[de, value] as const, [en, value] as const]),
  ['zwo', 2],
]);

const TENS: ReadonlyMap<string, number> = new Map(
  (
    [
      ['zwanzig', 'twenty'],
      ['dreissig', 'thirty'],
      ['vierzig', 'forty'],
      ['fünfzig', 'fifty'],
      ['sechzig', 'sixty'],
      ['siebzig', 'seventy'],
      ['achtzig', 'eighty'],
      ['neunzig', 'ninety'],
    ] as const
  ).flatMap(([de, en], index) => [
    [de, (index + 2) * 10] as const,
    [en, (index + 2) * 10] as const,
  ]),
);

const HALVES: ReadonlyMap<string, number> = new Map([
  ['half', 0.5],
  ['halb', 0.5],
  ['halbe', 0.5],
  ['halben', 0.5],
  ['halber', 0.5],
  ['einhalb', 0.5],
  ['anderthalb', 1.5],
]);

const AND: ReadonlySet<string> = new Set(['and', 'und']);

/** German glues it to the rest of the number: "zweihundertfünfzig". */
const HUNDRED = 'hundred';

/** The "-er" ending makes a number mean seconds: "30er Wechsel", "Dreißiger". */
const SECONDS_ENDING = 'er';

/** Words German glues onto a duration: "Minutenpause", "Dreißigerwechsel". */
const COMPOUND_ENDINGS = ['wechsel', 'pausen', 'pause', 'runden', 'runde'];

const DECIMAL = /^\d+(\.\d+)?$/;
const CLOCK_TIME = /^(\d+):(\d{2})$/;

/**
 * Splits a transcript into lowercase words. Punctuation is dropped, except in decimals ("1.5",
 * also written "1,5") and clock times ("1:30"); `ß` is written `ss`, as in Swiss German.
 */
export function tokenize(transcript: string): string[] {
  return transcript
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/(\d),(?=\d)/g, '$1.')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1 x ')
    .replace(/(\d)(?=\p{L})/gu, '$1 ')
    .replace(/[^\p{L}\p{N}.:]+|(?<!\d)[.:]|[.:](?!\d)/gu, ' ')
    .split(' ')
    .filter((token) => token !== '')
    .flatMap(splitCompound);
}

/** A duration found in a phrase, with its position among the tokens. */
export interface SpokenDuration {
  /** Whole seconds, at least 1. */
  readonly seconds: number;
  /** Index of the first token. */
  readonly start: number;
  /** Index of the first token after the duration. */
  readonly end: number;
}

/**
 * Every duration in the words, in order. Amounts in falling units make up one duration
 * ("2 Minuten 30 Sekunden", "2 Minuten 30"); anything else starts the next one, so
 * "3 Minuten 1 Minute Pause" holds two.
 */
export function findSpokenDurations(tokens: readonly string[]): SpokenDuration[] {
  const durations: SpokenDuration[] = [];
  /** The duration being read, with the unit of its last amount. */
  let current: { seconds: number; start: number; end: number; unit: number } | undefined;
  const add = (seconds: number, start: number, end: number) => {
    const rounded = Math.round(seconds);
    if (rounded > 0) {
      durations.push({ seconds: rounded, start, end });
    }
  };
  const close = () => {
    if (current) {
      add(current.seconds, current.start, current.end);
      current = undefined;
    }
  };

  for (let i = 0; i < tokens.length;) {
    const clock = CLOCK_TIME.exec(tokens[i]);
    if (clock) {
      close();
      const end = i + (UNITS.get(tokens[i + 1]) === 60 ? 2 : 1);
      add(Number(clock[1]) * 60 + Number(clock[2]), i, end);
      i = end;
      continue;
    }

    const number = readNumber(tokens, i);
    if (!number) {
      i++;
      continue;
    }
    // "30er" stands on its own, never as part of a longer duration.
    if (number.seconds) {
      close();
      add(number.value, i, number.end);
      i = number.end;
      continue;
    }
    const unit = UNITS.get(tokens[number.end]);
    if (unit !== undefined) {
      let end = number.end + 1;
      let amount = number.value;
      if (isAndAHalf(tokens, end)) {
        amount += 0.5;
        end += 3;
      }
      if (current && unit < current.unit && followsDirectly(tokens, current.end, i)) {
        current.seconds += amount * unit;
        current.end = end;
        current.unit = unit;
      } else {
        close();
        current = { seconds: amount * unit, start: i, end, unit };
      }
      i = end;
      continue;
    }
    // A bare number after a larger unit counts in the next smaller one: "2 Minuten 30".
    if (current && current.unit > 1 && followsDirectly(tokens, current.end, i)) {
      if (!number.article && number.value < 60) {
        current.seconds += number.value * (current.unit / 60);
        current.end = number.end;
      }
      close();
    }
    i = number.end;
  }
  close();
  return durations;
}

/** All durations in the words added up, or `undefined` if there are none. */
export function parseSpokenDuration(tokens: readonly string[]): number | undefined {
  const durations = findSpokenDurations(tokens);
  return durations.length > 0
    ? durations.reduce((total, duration) => total + duration.seconds, 0)
    : undefined;
}

/** Value of a number written as digits or as one word; articles don't count as numbers here. */
export function numberValue(token: string): number | undefined {
  if (ARTICLES.has(token)) {
    return undefined;
  }
  return DECIMAL.test(token) ? Number(token) : wordValue(token);
}

/** A number found in a phrase. */
export interface SpokenNumber {
  readonly value: number;
  /** Index of the first token after the number. */
  readonly end: number;
  readonly article: boolean;
  /** Whether the number itself says it means seconds: "30er", "Dreißiger". */
  readonly seconds: boolean;
}

export function readNumber(tokens: readonly string[], start: number): SpokenNumber | undefined {
  const token = tokens[start];
  let value = DECIMAL.test(token) ? Number(token) : wordValue(token);
  if (value === undefined) {
    const seconds = secondsWordValue(token);
    return seconds === undefined
      ? undefined
      : { value: seconds, end: start + 1, article: false, seconds: true };
  }
  // "30er", which the tokenizer splits into "30 er"
  if (tokens[start + 1] === SECONDS_ENDING && !ARTICLES.has(token)) {
    return { value, end: start + 2, article: false, seconds: true };
  }
  let end = start + 1;
  const ones = ONES.get(tokens[end]);
  // English compounds are two words: "twenty five".
  if (TENS.has(token) && ones !== undefined && ones < 10 && !ARTICLES.has(tokens[end])) {
    value += ones;
    end++;
  }
  // "two hundred (and) fifty", "a hundred"
  if (tokens[end] === HUNDRED && value >= 1 && value < 10) {
    const next = readNumber(tokens, AND.has(tokens[end + 1]) ? end + 2 : end + 1);
    const rest = next && !next.article && !next.seconds && next.value < 100 ? next : undefined;
    return {
      value: value * 100 + (rest?.value ?? 0),
      end: rest?.end ?? end + 1,
      article: false,
      seconds: false,
    };
  }
  // "half a minute"
  if (token === 'half' && ARTICLES.has(tokens[end])) {
    end++;
  }
  // "one and a half minutes"
  if (isAndAHalf(tokens, end)) {
    return { value: value + 0.5, end: end + 3, article: false, seconds: false };
  }
  return { value, end, article: ARTICLES.has(token), seconds: false };
}

function wordValue(word: string): number | undefined {
  const simple = ONES.get(word) ?? TENS.get(word) ?? HALVES.get(word);
  if (simple !== undefined) {
    return simple;
  }
  if (word === HUNDRED) {
    return 100;
  }
  // "hundertzwanzig", "zweihundertfünfzig"
  const hundreds = /^(.*?)hundert(?:und)?(.*)$/.exec(word);
  if (hundreds) {
    const count = hundreds[1] === '' ? 1 : ONES.get(hundreds[1]);
    const rest = hundreds[2] === '' ? 0 : wordValue(hundreds[2]);
    return count !== undefined && count > 0 && count < 10 && rest !== undefined && rest < 100
      ? count * 100 + rest
      : undefined;
  }
  // "zweieinhalb" = 2.5
  if (word.endsWith('einhalb')) {
    const whole = wordValue(word.slice(0, -'einhalb'.length));
    return whole !== undefined && whole < 100 ? whole + 0.5 : undefined;
  }
  // German compounds are one word: "fünfundvierzig" = 5 + 40.
  const compound = /^(.+?)und(.+)$/.exec(word);
  if (compound) {
    const ones = ONES.get(compound[1]);
    const tens = TENS.get(compound[2]);
    if (ones !== undefined && ones > 0 && ones < 10 && tens !== undefined) {
      return ones + tens;
    }
  }
  return undefined;
}

/** "dreissiger" = 30, "zehner" = 10. */
function secondsWordValue(word: string): number | undefined {
  return word.endsWith(SECONDS_ENDING)
    ? wordValue(word.slice(0, -SECONDS_ENDING.length))
    : undefined;
}

/** Splits "minutenpause" into "minuten pause", but leaves words like "trinkpause" alone. */
function splitCompound(token: string): string[] {
  for (const ending of COMPOUND_ENDINGS) {
    const prefix = token.slice(0, -ending.length);
    if (
      token.endsWith(ending) &&
      prefix !== '' &&
      (UNITS.has(prefix) ||
        prefix === SECONDS_ENDING ||
        wordValue(prefix) !== undefined ||
        secondsWordValue(prefix) !== undefined)
    ) {
      return [prefix, ending];
    }
  }
  return [token];
}

/** "and a half", as in "one and a half minutes" or "a minute and a half". */
function isAndAHalf(tokens: readonly string[], start: number): boolean {
  return tokens[start] === 'and' && tokens[start + 1] === 'a' && tokens[start + 2] === 'half';
}

/** Whether `index` comes right after `end`, or only an "and" lies between them. */
function followsDirectly(tokens: readonly string[], end: number, index: number): boolean {
  return index === end || (index === end + 1 && AND.has(tokens[end]));
}
