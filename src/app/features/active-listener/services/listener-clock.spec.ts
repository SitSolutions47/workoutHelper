import { TestBed } from '@angular/core/testing';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { ListenerClock } from './listener-clock';

const TICK_MS = 100;

class SoundPlayerStub {
  readonly played: string[] = [];

  unlock(): void {}

  async preload(): Promise<void> {}

  play(sound: PlayableSound): void {
    this.played.push(sound.url.replace('sounds/', '').replace('.mp3', ''));
  }
}

describe('ListenerClock', () => {
  let clock: ListenerClock;
  let player: SoundPlayerStub;
  /** The clock reads `performance.now()`, so the test owns the time directly. */
  let now: number;

  /** Runs the wall clock forward the way a foreground tab would, tick by tick. */
  function advance(seconds: number): void {
    const target = now + seconds * 1000;
    while (now < target) {
      now = Math.min(now + TICK_MS, target);
      vi.advanceTimersByTime(TICK_MS);
    }
  }

  /** Jumps the wall clock but allows only one tick, as when a throttled tab wakes up. */
  function jump(seconds: number): void {
    now += seconds * 1000;
    vi.advanceTimersByTime(TICK_MS);
  }

  const count = (sound: string) => player.played.filter((played) => played === sound).length;

  beforeEach(() => {
    now = 0;
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    player = new SoundPlayerStub();
    TestBed.configureTestingModule({
      providers: [ListenerClock, { provide: SoundPlayer, useValue: player }],
    });
    clock = TestBed.inject(ListenerClock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('timer', () => {
    it('counts down and rings when time is up', () => {
      expect(clock.startTimer({ workSeconds: 10 })).toBe(true);
      expect(player.played).toEqual(['bells/round-start']);
      expect(clock.round()).toBe(1);

      advance(4);
      expect(clock.remaining()).toBeCloseTo(6);
      expect(clock.status()).toBe('running');

      advance(6);
      expect(clock.remaining()).toBe(0);
      expect(clock.status()).toBe('finished');
      expect(player.played).toEqual(['bells/round-start', 'bells/round-end']);
    });

    it('needs a length for the first timer', () => {
      expect(clock.startTimer()).toBe(false);
      expect(clock.startTimer({ switchSeconds: 30 })).toBe(false);
      expect(clock.status()).toBe('idle');
    });

    it('reuses the last length and counts the next round after time is up', () => {
      clock.startTimer({ workSeconds: 10 });
      advance(10);

      expect(clock.startTimer()).toBe(true);
      expect(clock.duration()).toBe(10);
      expect(clock.round()).toBe(2);
    });

    it('replaces a running timer without counting a new round', () => {
      clock.startTimer({ workSeconds: 10 });
      advance(2);
      clock.startTimer({ workSeconds: 30 });

      expect(clock.round()).toBe(1);
      expect(clock.remaining()).toBe(30);
    });

    it('starts the next round after a break', () => {
      clock.startTimer({ workSeconds: 10 });
      advance(10);
      clock.startRest(5);

      expect(clock.phase()).toBe('rest');
      expect(clock.round()).toBe(1);
      advance(5);
      expect(clock.status()).toBe('finished');
      expect(player.played.at(-1)).toBe('signals/whistle');

      expect(clock.newRound()).toBe(true);
      expect(clock.phase()).toBe('work');
      expect(clock.round()).toBe(2);
      expect(clock.remaining()).toBe(10);
    });

    it('cannot start a new round after only a break', () => {
      clock.startRest(5);

      expect(clock.newRound()).toBe(false);
      expect(clock.startTimer({ workSeconds: 10 })).toBe(true);
      expect(clock.round()).toBe(1);
    });

    it('restarts the current countdown from its full length', () => {
      clock.startTimer({ workSeconds: 10 });
      advance(10);
      clock.startRest(5);
      advance(3);

      expect(clock.restart()).toBe(true);
      expect(clock.phase()).toBe('rest');
      expect(clock.remaining()).toBe(5);
    });
  });

  describe('rounds with breaks', () => {
    it('alternates rounds and breaks endlessly', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      expect(clock.cycling()).toBe(true);

      advance(10);
      expect(clock.phase()).toBe('rest');
      expect(clock.round()).toBe(1);
      expect(clock.remaining()).toBeCloseTo(5);

      advance(5);
      expect(clock.phase()).toBe('work');
      expect(clock.round()).toBe(2);

      advance(15 * 10);
      expect(clock.round()).toBe(12);
      expect(clock.status()).toBe('running');
      expect(count('bells/round-start')).toBe(12);
      expect(count('bells/round-end')).toBe(11);
    });

    it('keeps time across phases without drifting', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      advance(15 * 20 + 3.05);

      expect(clock.round()).toBe(21);
      expect(clock.elapsed()).toBeCloseTo(3.05, 5);
    });

    it('catches up silently after the page was throttled', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      jump(37);

      expect(clock.round()).toBe(3);
      expect(clock.phase()).toBe('work');
      expect(clock.elapsed()).toBeCloseTo(7);
      expect(player.played).toEqual(['bells/round-start']);
    });

    it('goes on after a break taken early, and skips a break for a new round', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      advance(4);
      clock.startRest(20);
      advance(20);
      expect(clock.phase()).toBe('work');
      expect(clock.round()).toBe(2);

      advance(12);
      expect(clock.phase()).toBe('rest');
      clock.newRound();
      expect(clock.phase()).toBe('work');
      expect(clock.round()).toBe(3);
    });

    it('ends after a set number of rounds, and starts over from the first', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5, rounds: 3 });
      expect(clock.totalRemaining()).toBe(40);
      advance(12);
      expect(clock.phase()).toBe('rest');
      expect(Math.round(clock.totalRemaining() ?? 0)).toBe(28);
      advance(29);
      expect(clock.status()).toBe('finished');
      expect(clock.round()).toBe(3);

      clock.restart();
      expect(clock.status()).toBe('running');
      expect(clock.round()).toBe(1);
    });

    it('repeats rounds without breaks', () => {
      clock.startTimer({ workSeconds: 10, rounds: 2 });
      advance(11);
      expect(clock.status()).toBe('running');
      expect(clock.round()).toBe(2);
      advance(10);
      expect(clock.status()).toBe('finished');
    });

    it('skips and extends what is counted down', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      expect(clock.skip()).toBe(true);
      expect(clock.phase()).toBe('rest');
      expect(clock.extend(10)).toBe(true);
      advance(12);
      expect(clock.phase()).toBe('rest');
      clock.reset();
      expect(clock.skip()).toBe(false);
      expect(clock.extend(10)).toBe(false);
    });

    it('ends with a single timer', () => {
      clock.startTimer({ workSeconds: 10, restSeconds: 5 });
      clock.startTimer({ workSeconds: 10 });
      expect(clock.cycling()).toBe(false);

      advance(10);
      expect(clock.status()).toBe('finished');
    });
  });

  describe('switches', () => {
    it('signals switches within a round, but not at its end or in the break', () => {
      clock.startTimer({ workSeconds: 90, restSeconds: 30, switchSeconds: 30 });
      expect(clock.section()).toEqual({ index: 1, count: 3, untilSwitch: 30 });

      advance(30);
      expect(count('signals/double-beep')).toBe(1);
      expect(clock.section()).toEqual({ index: 2, count: 3, untilSwitch: 30 });

      advance(40);
      expect(clock.section()?.index).toBe(3);
      expect(clock.section()?.untilSwitch).toBeUndefined();

      advance(45);
      expect(clock.phase()).toBe('rest');
      expect(clock.section()).toBeUndefined();
      expect(count('signals/double-beep')).toBe(2);

      advance(40);
      expect(clock.round()).toBe(2);
      expect(count('signals/double-beep')).toBe(3);
    });

    it('adds switches to a running round, from the next switch point on', () => {
      clock.startTimer({ workSeconds: 60 });
      advance(25);
      expect(clock.setSwitch(10)).toBe(true);
      expect(count('signals/double-beep')).toBe(0);

      advance(5);
      expect(count('signals/double-beep')).toBe(1);
      expect(clock.program()?.switchSeconds).toBe(10);
    });

    it('splits stopwatch rounds', () => {
      clock.startStopwatch(10);
      advance(25);

      expect(count('signals/double-beep')).toBe(2);
      expect(clock.section()?.count).toBeUndefined();
      expect(clock.section()?.untilSwitch).toBeCloseTo(5);
    });

    it('cannot switch while idle', () => {
      expect(clock.setSwitch(30)).toBe(false);
    });
  });

  it('runs the last timer again with changes', () => {
    clock.startTimer({ workSeconds: 60, restSeconds: 30 });
    clock.reset();

    expect(clock.startTimer({ switchSeconds: 20 })).toBe(true);
    expect(clock.program()).toEqual({
      workSeconds: 60,
      restSeconds: 30,
      switchSeconds: 20,
      rounds: 0,
    });
    expect(clock.cycling()).toBe(true);
  });

  describe('stopwatch', () => {
    it('counts up and takes a lap per round', () => {
      clock.startStopwatch();
      advance(5);
      expect(clock.newRound()).toBe(true);
      advance(3);

      expect(clock.round()).toBe(2);
      expect(clock.laps()).toEqual([5]);
      expect(clock.elapsed()).toBeCloseTo(3);
      expect(clock.total()).toBeCloseTo(8);
    });

    it('resumes when started while paused, and restarts from zero', () => {
      clock.startStopwatch();
      advance(5);
      clock.newRound();
      advance(2);
      clock.pause();
      advance(10);

      clock.startStopwatch();
      expect(clock.status()).toBe('running');
      expect(clock.total()).toBeCloseTo(7);

      expect(clock.restart('stopwatch')).toBe(true);
      expect(clock.laps()).toEqual([]);
      expect(clock.round()).toBe(1);
      expect(clock.total()).toBe(0);
    });
  });

  it('pauses and resumes without losing time', () => {
    clock.startTimer({ workSeconds: 60 });
    advance(10);
    expect(clock.pause()).toBe(true);
    advance(30);

    expect(clock.remaining()).toBeCloseTo(50);
    expect(clock.pause()).toBe(false);
    expect(clock.resume()).toBe(true);
    advance(10);
    expect(clock.remaining()).toBeCloseTo(40);
    expect(player.played).toEqual(['bells/round-start', 'signals/beep-low', 'signals/beep-high']);
  });

  it('has nothing to pause, resume, restart or reset while idle', () => {
    expect(clock.pause()).toBe(false);
    expect(clock.resume()).toBe(false);
    expect(clock.newRound()).toBe(false);
    expect(clock.restart()).toBe(false);
    expect(clock.reset()).toBe(false);
    expect(player.played).toEqual([]);
  });

  it('resets to idle but keeps the last timer', () => {
    clock.startTimer({ workSeconds: 20, restSeconds: 10 });
    advance(5);

    expect(clock.reset()).toBe(true);
    expect(clock.status()).toBe('idle');
    expect(clock.mode()).toBeUndefined();
    expect(clock.cycling()).toBe(false);
    expect(clock.elapsed()).toBe(0);

    advance(30);
    expect(clock.elapsed()).toBe(0);
    expect(clock.startTimer()).toBe(true);
    expect(clock.duration()).toBe(20);
    expect(clock.cycling()).toBe(true);
  });
});
