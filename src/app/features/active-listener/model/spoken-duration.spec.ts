import { parseSpokenDuration, tokenize } from './spoken-duration';

const seconds = (transcript: string) => parseSpokenDuration(tokenize(transcript));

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
