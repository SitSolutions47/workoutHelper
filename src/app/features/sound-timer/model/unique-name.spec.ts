import { findFreeName } from './unique-name';

describe('findFreeName', () => {
  const free = (name: string, ...taken: string[]) =>
    findFreeName(name, (other) => taken.includes(other), 12);

  it('only changes a name that is taken', () => {
    expect(free('Sparring')).toBe('Sparring');
    expect(free('Sparring', 'Sparring')).toBe('Sparring (2)');
    expect(free('Sparring', 'Sparring', 'Sparring (2)')).toBe('Sparring (3)');
  });

  it('counts on from a number instead of adding another one', () => {
    expect(free('Sack (2)', 'Sack (2)', 'Sack')).toBe('Sack (3)');
    expect(free('3 × 3:00', '3 × 3:00')).toBe('3 × 3:00 (2)');
  });

  it('keeps the number when the name is too long for it', () => {
    expect(free('Sparring lan', 'Sparring lan')).toBe('Sparring (2)');
  });
});
