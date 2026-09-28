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

  function advance(seconds: number): void {
    const target = now + seconds * 1000;
    while (now < target) {
      now = Math.min(now + TICK_MS, target);
      vi.advanceTimersByTime(TICK_MS);
    }
  }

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
      expect(clock.startTimer(10)).toBe(true);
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
      expect(clock.status()).toBe('idle');
    });

    it('reuses the last length and counts the next round after time is up', () => {
      clock.startTimer(10);
      advance(10);

      expect(clock.startTimer()).toBe(true);
      expect(clock.duration()).toBe(10);
      expect(clock.round()).toBe(2);
    });

    it('replaces a running timer without counting a new round', () => {
      clock.startTimer(10);
      advance(2);
      clock.startTimer(30);

      expect(clock.round()).toBe(1);
      expect(clock.remaining()).toBe(30);
    });

    it('starts the next round after a break', () => {
      clock.startTimer(10);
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
      expect(clock.startTimer(10)).toBe(true);
      expect(clock.round()).toBe(1);
    });

    it('restarts the current countdown from its full length', () => {
      clock.startTimer(10);
      advance(10);
      clock.startRest(5);
      advance(3);

      expect(clock.restart()).toBe(true);
      expect(clock.phase()).toBe('rest');
      expect(clock.remaining()).toBe(5);
    });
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
    clock.startTimer(60);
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

  it('resets to idle but keeps the last round length', () => {
    clock.startTimer(20);
    advance(5);

    expect(clock.reset()).toBe(true);
    expect(clock.status()).toBe('idle');
    expect(clock.mode()).toBeUndefined();
    expect(clock.elapsed()).toBe(0);

    advance(30);
    expect(clock.elapsed()).toBe(0);
    expect(clock.startTimer()).toBe(true);
    expect(clock.duration()).toBe(20);
  });
});
