import { findSpokenDurations, parseSpokenDuration, tokenize } from './spoken-duration';

const seconds = (transcript: string) => parseSpokenDuration(tokenize(transcript));
const durations = (transcript: string) =>
  findSpokenDurations(tokenize(transcript)).map((duration) => duration.seconds);

describe('tokenize', () => {
  it('lowercases, drops punctuation and keeps decimals and clock times', () => {
    expect(tokenize('Timer: 1,5 Min., dann 1:30!')).toEqual([
      'timer',
      '1.5',
      'min',
      'dann',
      '1:30',
    ]);
  });

  it('splits digits from units and hyphenated words', () => {
    expect(tokenize('30s twenty-five')).toEqual(['30', 's', 'twenty', 'five']);
  });

  it('writes ß as ss', () => {
    expect(tokenize('Dreißig')).toEqual(['dreissig']);
  });

  it('splits durations off the words German glues them to', () => {
    expect(tokenize('Minutenpause Dreißigerwechsel 30erWechsel')).toEqual([
      'minuten',
      'pause',
      'dreissiger',
      'wechsel',
      '30',
      'er',
      'wechsel',
    ]);
  });

  it('leaves other compounds alone', () => {
    expect(tokenize('Trinkpause Seitenwechsel')).toEqual(['trinkpause', 'seitenwechsel']);
  });
});

describe('findSpokenDurations', () => {
  it('keeps durations apart unless their units fall', () => {
    expect(durations('3 Minuten 1 Minute Pause')).toEqual([180, 60]);
    expect(durations('Timer 3 Minuten mit 30 Sekunden Wechsel')).toEqual([180, 30]);
    expect(durations('2 Minuten 30 Sekunden')).toEqual([150]);
    expect(durations('1 Minute und 30 Sekunden')).toEqual([90]);
    expect(durations('2 Minuten 30, 1 Minute')).toEqual([150, 60]);
  });

  it('reads numbers ending in -er as seconds that stand on their own', () => {
    expect(durations('3 Minuten 30er Wechsel')).toEqual([180, 30]);
    expect(durations('30-er')).toEqual([30]);
    expect(durations('Dreißiger, Zehner, Fünfundvierziger')).toEqual([30, 10, 45]);
  });

  it('reads "every minute" as one minute', () => {
    expect(durations('Wechsel jede Minute')).toEqual([60]);
    expect(durations('switch every minute')).toEqual([60]);
  });

  it('tells where each duration is', () => {
    expect(findSpokenDurations(tokenize('Timer 3 Minuten, 1 Minute Pause'))).toEqual([
      { seconds: 180, start: 1, end: 3 },
      { seconds: 60, start: 3, end: 5 },
    ]);
  });
});

describe('parseSpokenDuration', () => {
  it.each([
    ['30 Sekunden', 30],
    ['3 Minuten', 180],
    ['2 Minuten 30 Sekunden', 150],
    ['1 Stunde', 3600],
    ['90 sec', 90],
    ['2min', 120],
    ['45s', 45],
  ])('reads digits with units: %s', (transcript, expected) => {
    expect(seconds(transcript)).toBe(expected);
  });

  it.each([
    ['eine Minute', 60],
    ['zwei Minuten dreißig Sekunden', 150],
    ['fünfundvierzig Sekunden', 45],
    ['einundzwanzig Sekunden', 21],
    ['zwölf Minuten', 720],
    ['zwo Minuten', 120],
  ])('reads German number words: %s', (transcript, expected) => {
    expect(seconds(transcript)).toBe(expected);
  });

  it.each([
    ['a minute', 60],
    ['thirty seconds', 30],
    ['twenty five seconds', 25],
    ['forty-five seconds', 45],
    ['one minute fifteen seconds', 75],
  ])('reads English number words: %s', (transcript, expected) => {
    expect(seconds(transcript)).toBe(expected);
  });

  it.each([
    ['eineinhalb Minuten', 90],
    ['anderthalb Minuten', 90],
    ['zweieinhalb Minuten', 150],
    ['eine halbe Minute', 30],
    ['1,5 Minuten', 90],
    ['half a minute', 30],
    ['half an hour', 1800],
    ['one and a half minutes', 90],
    ['a minute and a half', 90],
  ])('reads halves: %s', (transcript, expected) => {
    expect(seconds(transcript)).toBe(expected);
  });

  it.each([
    ['2 Minuten 30', 150],
    ['2 Minuten und 30', 150],
    ['two minutes thirty', 150],
    ['1 hour 30', 5400],
  ])(
    'reads a bare number after a larger unit as the next smaller unit: %s',
    (transcript, expected) => {
      expect(seconds(transcript)).toBe(expected);
    },
  );

  it('reads clock times as minutes and seconds', () => {
    expect(seconds('1:30')).toBe(90);
    expect(seconds('1:30 Minuten')).toBe(90);
  });

  it('ignores articles that are not followed by a unit', () => {
    expect(seconds('starte einen Timer für 45 Sekunden')).toBe(45);
    expect(seconds('start a timer for 3 minutes')).toBe(180);
  });

  it.each(['Timer', 'Timer 3', 'Runde 2', 'null Sekunden', 'Minuten'])(
    'finds no duration in: %s',
    (transcript) => {
      expect(seconds(transcript)).toBeUndefined();
    },
  );

  it('ignores words that only look like numbers or units', () => {
    expect(seconds('Stunden Sekunden Runde')).toBeUndefined();
  });
});
