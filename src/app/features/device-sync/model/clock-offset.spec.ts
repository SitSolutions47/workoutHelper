import { ClockOffset } from './clock-offset';

describe('ClockOffset', () => {
  it('trusts the quickest answer', () => {
    const clock = new ClockOffset();
    expect(clock.value).toBeUndefined();
    // Really 500 ahead. The way there took 80, the way back 10.
    clock.add(1000, 1580, 1090);
    expect(clock.value).toBe(535);
    clock.add(2000, 2502, 2004);
    expect(clock.value).toBe(500);
    clock.add(3000, 3510, 3100);
    expect(clock.value).toBe(500);
  });

  it('starts over when a clock stood still', () => {
    const clock = new ClockOffset();
    clock.add(1000, 1502, 1004);
    clock.add(61_000, 31_540, 61_080);
    expect(clock.value).toBe(-29_500);
  });
});
