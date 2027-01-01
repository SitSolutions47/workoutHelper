import { TestBed } from '@angular/core/testing';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { SoundChannel } from '../../../core/audio/volume';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../model/timer-settings';
import { TrainingLog } from '../../training-log/services/training-log';
import { Workout, createBreakStep, createTimerStep } from '../model/workout';
import { TimerSession } from './timer-session';

/** One round, callouts every 2s, so every cue time is predictable. */
const SETTINGS: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 0,
  rounds: 1,
  workSeconds: 10,
  breakSeconds: 0,
  intervalSeconds: 0,
  countdownSeconds: 0,
  calloutsEnabled: true,
  minGapSeconds: 2,
  maxGapSeconds: 2,
  soundIds: ['numbers.1'],
};

const TICK_MS = 50;

class SoundPlayerStub {
  readonly played: string[] = [];
  readonly spoken: string[] = [];
  /** What was played together, and how. */
  readonly channels = new Map<string, SoundChannel>();
  audible = true;
  unlockCount = 0;

  unlock(): void {
    this.unlockCount++;
  }

  async preload(): Promise<void> {}
  silence(): void {}

  speak(text: string): void {
    this.spoken.push(text);
  }

  async isAudible(): Promise<boolean> {
    return this.audible;
  }

  playSequence(sounds: readonly PlayableSound[], channel: SoundChannel): void {
    const names = sounds.map(({ url }) => url.replace('sounds/', '').replace('.mp3', ''));
    this.played.push(...names);
    this.channels.set(names.join('+'), channel);
  }
}

class WakeLockStub {
  active = false;
  async request(): Promise<void> {
    this.active = true;
  }
  async release(): Promise<void> {
    this.active = false;
  }
}

describe('TimerSession', () => {
  let session: TimerSession;
  let player: SoundPlayerStub;
  let wakeLock: WakeLockStub;
  /** The session reads `performance.now()`, so the test owns the clock directly. */
  let clock: number;

  /** Runs the wall clock forward the way a foreground tab would, tick by tick. */
  function advance(seconds: number): void {
    const target = clock + seconds * 1000;
    while (clock < target) {
      clock = Math.min(clock + TICK_MS, target);
      vi.advanceTimersByTime(TICK_MS);
    }
  }

  /** Jumps the wall clock but allows only one tick, as when a throttled tab wakes up. */
  function jump(seconds: number): void {
    clock += seconds * 1000;
    vi.advanceTimersByTime(TICK_MS);
  }

  const callouts = () => player.played.filter((id) => id === 'de/numbers/1');

  beforeEach(async () => {
    localStorage.clear();
    clock = 0;
    vi.useFakeTimers();
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    player = new SoundPlayerStub();
    wakeLock = new WakeLockStub();
    TestBed.configureTestingModule({
      providers: [
        { provide: SoundPlayer, useValue: player },
        { provide: ScreenWakeLock, useValue: wakeLock },
      ],
    });
    session = TestBed.inject(TimerSession);
    await session.start({ kind: 'timer', settings: SETTINGS });
  });

  afterEach(() => {
    session.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts running and rings the round-start bell immediately', () => {
    expect(session.status()).toBe('running');
    expect(player.unlockCount).toBe(1);
    expect(player.played).toEqual(['bells/round-start']);
    expect(wakeLock.active).toBe(true);
  });

  it('goes back to the start of the round, and at its start to what was before', async () => {
    await session.start({
      kind: 'timer',
      settings: { ...SETTINGS, rounds: 2, breakSeconds: 10, calloutsEnabled: false },
    });
    advance(14);
    expect(session.phase()).toMatchObject({ kind: 'rest', start: 10 });
    session.goBack();
    expect(session.phaseRemaining()).toBe(10);
    session.goBack();
    expect(session.phase()).toMatchObject({ kind: 'work', round: 1 });
    expect(session.phaseRemaining()).toBe(10);
    expect(player.played.at(-1)).toBe('bells/round-start');
    // Nothing is before the first one.
    session.goBack();
    expect(session.phase()).toMatchObject({ kind: 'work', round: 1 });

    advance(31);
    expect(session.status()).toBe('finished');
    // The first round was done twice.
    expect(session.logEntry()).toMatchObject({ rounds: 2, plannedRounds: 2 });
  });

  it('plays callouts on schedule and ends with the round-end bell', () => {
    advance(2);
    expect(player.played).toEqual(['bells/round-start', 'de/numbers/1']);

    advance(7);
    // Callouts at 2, 4, 6 and 8s; none within a second of the end bell.
    expect(callouts()).toHaveLength(4);

    advance(1.1);
    expect(player.played.at(-1)).toBe('bells/round-end');
    expect(session.status()).toBe('finished');
    expect(wakeLock.active).toBe(false);
  });

  it('uses a separate volume for callouts and bells', () => {
    advance(2);
    expect([...player.channels]).toEqual([
      ['bells/round-start', 'signals'],
      ['de/numbers/1', 'callouts'],
    ]);
  });

  it('says the round in one go', async () => {
    const settings = { ...SETTINGS, rounds: 2, calloutsEnabled: false, announceRounds: true };
    await session.start({ kind: 'timer', settings });
    advance(2);
    expect(player.channels.get('de/rounds/round-1+de/rounds/of-2')).toBe('callouts');
    advance(10);
    expect(player.played.at(-1)).toBe('de/commands/last-round');
  });

  it('waits for a tap when it was started without one and would stay silent', async () => {
    player.played.length = 0;
    player.audible = false;
    await session.start({ kind: 'timer', settings: SETTINGS }, { fromTap: false });
    advance(3);
    expect(session.status()).toBe('paused');
    expect(player.played).toEqual([]);

    const unlocked = player.unlockCount;
    session.togglePause();
    expect(player.unlockCount).toBe(unlocked + 1);
    expect(player.played).toEqual(['bells/round-start']);

    player.audible = true;
    await session.start({ kind: 'timer', settings: SETTINGS }, { fromTap: false });
    expect(session.status()).toBe('running');
  });

  it('tracks the remaining time of the current phase', () => {
    expect(session.phaseRemaining()).toBeCloseTo(10, 1);
    advance(3);
    expect(session.phaseRemaining()).toBeCloseTo(7, 1);
    expect(session.phaseProgress()).toBeCloseTo(0.3, 1);
  });

  it('freezes the clock while paused and fires nothing for the paused stretch', () => {
    advance(3);
    session.pause();
    const remaining = session.phaseRemaining();
    const playedWhilePaused = player.played.length;

    advance(60);
    expect(session.status()).toBe('paused');
    expect(session.phaseRemaining()).toBe(remaining);

    session.resume();
    expect(player.played).toHaveLength(playedWhilePaused);
    advance(1);
    expect(session.phaseRemaining()).toBeCloseTo(remaining - 1, 1);
  });

  it('skips a phase without firing the callouts inside it', () => {
    session.skipPhase();

    expect(callouts()).toHaveLength(0);
    expect(player.played.at(-1)).toBe('bells/round-end');
    expect(session.status()).toBe('finished');
  });

  it('drops cues that came due while the page was throttled in the background', () => {
    // One tick arrives 9s late: only the most recent callout may still play, not a burst of four.
    jump(9);

    expect(callouts()).toHaveLength(1);
  });

  it('clears everything on stop', () => {
    advance(3);
    session.stop();

    expect(session.status()).toBe('idle');
    expect(session.plan()).toBeUndefined();
    expect(session.lastCallout()).toBeUndefined();
    expect(wakeLock.active).toBe(false);

    const playedBefore = player.played.length;
    advance(10);
    expect(player.played).toHaveLength(playedBefore);
  });

  it('reports the interval position and counts down the end of the phase', async () => {
    player.played.length = 0;
    await session.start({
      kind: 'timer',
      settings: {
        ...SETTINGS,
        workSeconds: 20,
        intervalSeconds: 5,
        countdownSeconds: 3,
        calloutsEnabled: false,
      },
    });

    advance(6);
    expect(session.interval()).toEqual({ index: 2, count: 4, remaining: expect.closeTo(4, 1) });
    expect(session.countdown()).toBeUndefined();
    expect(player.played).toEqual(['bells/round-start', 'signals/double-beep']);

    advance(11.5);
    expect(session.countdown()).toBe(3);
    expect(player.played.at(-1)).toBe('signals/beep');

    advance(1);
    expect(session.countdown()).toBe(2);
  });

  it('shows the latest callout for the run screen and clears it at the round end', () => {
    advance(2.1);
    expect(session.lastCallout()?.soundId).toBe('numbers.1');

    advance(8);
    expect(session.lastCallout()).toBeUndefined();
  });

  describe('with a workout', () => {
    const quiet: TimerSettings = { ...SETTINGS, calloutsEnabled: false, workSeconds: 40 };
    const workout: Workout = {
      id: 'w',
      name: 'Boxtraining',
      description: '',
      steps: [
        createTimerStep('', quiet, 'sections.warm-up'),
        { ...createBreakStep(60), countdownSeconds: 0 },
        createTimerStep('Sandsack', { ...quiet, rounds: 2, breakSeconds: 10 }, 'title'),
      ],
    };

    beforeEach(async () => {
      player.played.length = 0;
      await session.start({ kind: 'workout', workout });
    });

    it('announces each part and moves on by itself without drifting', () => {
      expect(session.part()?.title).toBe('Warm-up');
      expect(session.nextPart()?.title).toBe('1 Minute Pause');
      expect(session.totalRemaining()).toBeCloseTo(40 + 60 + 90, 1);

      advance(41);
      expect(session.partIndex()).toBe(1);
      expect(session.phaseRemaining()).toBeCloseTo(59, 1);
      expect(player.played).toContain('de/sections/warm-up');

      advance(62);
      expect(player.played).toContain('de/breaks/break-60');
      expect(session.partIndex()).toBe(2);
      expect(session.phaseRemaining()).toBeCloseTo(37, 1);
      expect(player.spoken).toEqual(['Sandsack']);

      advance(90);
      expect(session.status()).toBe('finished');
    });

    it('catches up across several parts after the page was asleep', () => {
      jump(40 + 60 + 5);

      expect(session.partIndex()).toBe(2);
      expect(session.phaseRemaining()).toBeCloseTo(35, 1);
      // Everything that was due during the sleep is over, so nothing plays late.
      expect(player.played).not.toContain('de/breaks/break-60');
    });

    it('skips to the next part, also from the last phase of a part', () => {
      session.skipPart();
      expect(session.partIndex()).toBe(1);
      expect(session.phaseRemaining()).toBeCloseTo(60, 1);

      session.skipPhase();
      expect(session.partIndex()).toBe(2);
      expect(session.status()).toBe('running');
    });
  });

  describe('training log', () => {
    let log: TrainingLog;
    const long: TimerSettings = { ...SETTINGS, rounds: 2, workSeconds: 60, breakSeconds: 30 };

    beforeEach(async () => {
      log = TestBed.inject(TrainingLog);
      await session.start({ kind: 'timer', settings: long, name: 'Sparring' });
    });

    it('records a finished timer', () => {
      advance(151);

      expect(session.status()).toBe('finished');
      expect(log.entries()).toHaveLength(1);
      expect(session.logEntry()).toEqual(log.entries()[0]);
      expect(log.entries()[0]).toMatchObject({
        source: 'timer',
        title: 'Sparring',
        seconds: 150,
        rounds: 2,
        plannedRounds: 2,
      });
    });

    it('leaves out pauses, skipped parts and the time after the end', () => {
      advance(20);
      session.pause();
      advance(500);
      session.resume();
      session.skipPhase();
      // The page sleeps through the break, the last round and another 10 minutes.
      jump(90 + 600);

      expect(log.entries()[0]).toMatchObject({ seconds: 110, rounds: 1, plannedRounds: 2 });
    });

    it('records what was done when the training is stopped', () => {
      advance(70);
      session.stop();

      expect(log.entries()[0]).toMatchObject({ seconds: 70, rounds: 1 });
    });

    it('ignores very short runs', () => {
      advance(20);
      session.stop();

      expect(log.entries()).toEqual([]);
      expect(session.logEntry()).toBeUndefined();
    });

    it('records a training only once when it is left after the end', () => {
      advance(151);
      session.stop();

      expect(log.entries()).toHaveLength(1);
    });
  });
});
