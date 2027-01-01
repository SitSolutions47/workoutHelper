import { TestBed } from '@angular/core/testing';
import { ReactionHistory } from './reaction-history';
import { ReactionTest } from './reaction-test';

describe('ReactionTest', () => {
  let test: ReactionTest;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    test = TestBed.inject(ReactionTest);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** Lets the signal come, and reacts after that many milliseconds. */
  function attempt(time: number): void {
    vi.advanceTimersByTime(1500);
    expect(test.stage()).toBe('signal');
    test.signalShown(1000);
    test.react(1000 + time);
  }

  it('measures five attempts and keeps them', () => {
    test.start('tap');
    for (const time of [300, 250, 200, 260, 240]) {
      attempt(time);
      expect(test.stage()).toBe('time');
      vi.advanceTimersByTime(1300);
    }
    expect(test.stage()).toBe('done');
    expect(TestBed.inject(ReactionHistory).sessions()).toMatchObject([
      { mode: 'tap', times: [300, 250, 200, 260, 240] },
    ]);
  });

  it('repeats an attempt that started too early', () => {
    test.start('tap');
    vi.advanceTimersByTime(500);
    test.react(0);
    expect(test.stage()).toBe('early');
    vi.advanceTimersByTime(1300);
    expect(test.stage()).toBe('waiting');
    attempt(50);
    expect(test.stage()).toBe('early');
    expect(test.times()).toEqual([]);
    expect(test.attempt()).toBe(1);
  });

  it("doesn't take the signal in the microphone for a hit", () => {
    test.start('hit');
    attempt(60);
    expect(test.stage()).toBe('signal');
    test.react(1310);
    expect(test.times()).toEqual([310]);
  });

  it('ends when the page is left', () => {
    test.start('tap');
    test.stop();
    vi.advanceTimersByTime(10_000);
    expect(test.stage()).toBe('idle');
  });
});
