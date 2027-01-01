import { Startable, findSpokenName } from './spoken-name';

const timer = (name: string): Startable => ({ name, kind: 'timer' });
const workout = (name: string): Startable => ({ name, kind: 'workout' });

const ITEMS: readonly Startable[] = [
  timer('Sparring'),
  timer('12 × 3:00'),
  timer('Heavy Bag'),
  timer('Technik Montag'),
  timer('Technik Freitag'),
  timer('Box Timer 2'),
  workout('Mein Workout'),
  workout('Profi 12 × 3'),
  workout('Amateur 3 × 3'),
  workout('Warm-up'),
];

const find = (transcript: string, items = ITEMS) =>
  findSpokenName([transcript], items)?.items.map((item) => item.name);

describe('findSpokenName', () => {
  it.each([
    ['Starte Sparring', 'Sparring'],
    ['Sparring starten', 'Sparring'],
    ['Timer Sparring', 'Sparring'],
    ['starte bitte den Timer Sparring', 'Sparring'],
    ['Starte mein Workout', 'Mein Workout'],
    ['Starte mein Workout pro... Profi zwölf mal drei', 'Profi 12 × 3'],
    ['Workout Profi zwölf mal drei', 'Profi 12 × 3'],
    ['Starte Profi 12 x 3', 'Profi 12 × 3'],
    ['Starte Profi 12 mal 3 Minuten', 'Profi 12 × 3'],
    ['Starte zwölf mal drei', '12 × 3:00'],
    ['Starte 12 mal 3 Minuten', '12 × 3:00'],
    ['Starte Box Timer zwei', 'Box Timer 2'],
    ['Starte Warmup', 'Warm-up'],
  ])('finds the name in: %s', (transcript, name) => {
    expect(find(transcript)).toEqual(name && [name]);
  });

  it.each([
    ['Starte Heavy Back', 'Heavy Bag'],
    ['Starte Hevi Bäg', 'Heavy Bag'],
    ['Starte Sparing', 'Sparring'],
    ['Starte Spahring', 'Sparring'],
    ['Starte Amateure 3 mal 3', 'Amateur 3 × 3'],
    ['Starte Armatör 3 mal 3', 'Amateur 3 × 3'],
    ['Starte Profi 12x3', 'Profi 12 × 3'],
    ['Startsparring', 'Sparring'],
    ['Startebox Timer 2', 'Box Timer 2'],
  ])('forgives how the recognizer spells it: %s', (transcript, name) => {
    expect(find(transcript)).toEqual([name]);
  });

  it('needs a part of the name only, if that is enough to tell which', () => {
    expect(find('Starte Amateur')).toEqual(['Amateur 3 × 3']);
    expect(find('Starte Montag')).toEqual(['Technik Montag']);
    expect(find('Starte Technik')).toEqual(['Technik Montag', 'Technik Freitag']);
    expect(find('Starte Technik Freitag')).toEqual(['Technik Freitag']);
  });

  it('is exact about numbers', () => {
    expect(find('Starte Box Timer 3')).toBeUndefined();
    expect(find('Starte 10 mal 3')).toBeUndefined();
    expect(find('Starte Yoga 12 mal 3')).toBeUndefined();
    expect(find('Starte 12 mal 2 Minuten')).toBeUndefined();
  });

  it('only listens to requests', () => {
    expect(find('Sparring')).toBeUndefined();
    expect(find('Das Sparring war gut')).toBeUndefined();
    expect(find('Starte Yoga')).toBeUndefined();
    expect(find('Timer starten')).toBeUndefined();
    expect(find('Starte')).toBeUndefined();
  });

  it('tells a timer and a workout of the same name apart', () => {
    const items = [timer('Kraft'), workout('Kraft')];
    const kind = (transcript: string) => findSpokenName([transcript], items)?.items[0].kind;
    expect(kind('Starte Kraft')).toBe('timer');
    expect(kind('Starte Workout Kraft')).toBe('workout');
  });

  it('takes the alternative that fits best', () => {
    const match = findSpokenName(['Starte Sparen', 'Starte Sparring'], ITEMS);
    expect(match?.heard).toBe('Starte Sparring');
    expect(match?.score).toBe(1);
  });
});
