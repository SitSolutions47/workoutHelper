/**
 * Reads durations from speech transcripts in German and English, e.g. "3 Minuten", "1 minute 30",
 * "eineinhalb Minuten", "thirty seconds" or "1:30". Recognizers write numbers as digits or as words
 * depending on the engine and the number, so both are understood.
 */

/** Seconds per unit. */
const UNITS: ReadonlyMap<string, number> = new Map([
  ...['s', 'sec', 'secs', 'second', 'seconds', 'sek', 'sekunde', 'sekunden'].map(
    (word) => [word, 1] as const,
  ),
  ...['m', 'min', 'mins', 'minute', 'minutes', 'minuten'].map((word) => [word, 60] as const),
  ...['h', 'std', 'hour', 'hours', 'stunde', 'stunden'].map((word) => [word, 3600] as const),
]);

/** Articles count as 1 ("eine Minute", "a minute"), but only right before a unit. */
const ARTICLES: ReadonlySet<string> = new Set([
  'a',
  'an',
  'ein',
  'eine',
  'einen',
  'einer',
  'eines',
  'einem',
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
    .replace(/(\d)(?=\p{L})/gu, '$1 ')
    .replace(/[^\p{L}\p{N}.:]+|(?<!\d)[.:]|[.:](?!\d)/gu, ' ')
    .split(' ')
    .filter((token) => token !== '');
}

/** The total duration in whole seconds, or `undefined` if the words contain none. */
export function parseSpokenDuration(tokens: readonly string[]): number | undefined {
  let total = 0;
  /** Unit of the last amount and where it ended, so "2 Minuten 30" reads as 2:30. */
  let previous: { unit: number; end: number } | undefined;

  for (let i = 0; i < tokens.length;) {
    const clock = CLOCK_TIME.exec(tokens[i]);
    if (clock) {
      total += Number(clock[1]) * 60 + Number(clock[2]);
      i += UNITS.get(tokens[i + 1]) === 60 ? 2 : 1;
      previous = undefined;
      continue;
    }

    const number = readNumber(tokens, i);
    if (!number) {
      i++;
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
      total += amount * unit;
      previous = { unit, end };
      i = end;
      continue;
    }
    if (previous && previous.unit > 1 && followsDirectly(tokens, previous.end, i)) {
      if (!number.article && number.value < 60) {
        total += number.value * (previous.unit / 60);
      }
      previous = undefined;
    }
    i = number.end;
  }

  const seconds = Math.round(total);
  return seconds > 0 ? seconds : undefined;
}

interface SpokenNumber {
  readonly value: number;
  /** Index of the first token after the number. */
  readonly end: number;
  readonly article: boolean;
}

function readNumber(tokens: readonly string[], start: number): SpokenNumber | undefined {
  const token = tokens[start];
  let value = DECIMAL.test(token) ? Number(token) : wordValue(token);
  if (value === undefined) {
    return undefined;
  }
  let end = start + 1;
  const ones = ONES.get(tokens[end]);
  // English compounds are two words: "twenty five".
  if (TENS.has(token) && ones !== undefined && ones < 10 && !ARTICLES.has(tokens[end])) {
    value += ones;
    end++;
  }
  // "half a minute"
  if (token === 'half' && ARTICLES.has(tokens[end])) {
    end++;
  }
  // "one and a half minutes"
  if (isAndAHalf(tokens, end)) {
    return { value: value + 0.5, end: end + 3, article: false };
  }
  return { value, end, article: ARTICLES.has(token) };
}

function wordValue(word: string): number | undefined {
  const simple = ONES.get(word) ?? TENS.get(word) ?? HALVES.get(word);
  if (simple !== undefined) {
    return simple;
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

/** "and a half", as in "one and a half minutes" or "a minute and a half". */
function isAndAHalf(tokens: readonly string[], start: number): boolean {
  return tokens[start] === 'and' && tokens[start + 1] === 'a' && tokens[start + 2] === 'half';
}

/** Whether `index` comes right after `end`, or only an "and" lies between them. */
function followsDirectly(tokens: readonly string[], end: number, index: number): boolean {
  return index === end || (index === end + 1 && AND.has(tokens[end]));
}
