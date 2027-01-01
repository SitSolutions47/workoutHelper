import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../../sound-timer/model/timer-settings';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { TrainingLog } from '../../training-log/services/training-log';
import { VoiceControl } from '../../voice-control/services/voice-control';
import { HitListener, HitListenerStatus, HitTarget } from './hit-listener';
import { PunchSettings } from './punch-settings';
import { TrainingPunches } from './training-punches';

const SETTINGS: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 0,
  rounds: 2,
  workSeconds: 30,
  breakSeconds: 10,
};

class HitListenerStub {
  readonly status = signal<HitListenerStatus>('off');
  private target: HitTarget = {};

  async start(target: HitTarget): Promise<void> {
    this.target = target;
    this.status.set('on');
  }

  stop(): void {
    this.status.set('off');
  }

  hit(times: number): void {
    for (let i = 0; i < times && this.status() === 'on'; i++) {
      this.target.hit?.(performance.now());
    }
  }
}

describe('TrainingPunches', () => {
  let punches: TrainingPunches;
  let session: TimerSession;
  let log: TrainingLog;
  let listener: HitListenerStub;
  const voice = { listening: signal(false) };

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers();
    voice.listening.set(false);
    listener = new HitListenerStub();
    TestBed.configureTestingModule({
      providers: [
        { provide: HitListener, useValue: listener },
        { provide: VoiceControl, useValue: voice },
        {
          provide: SoundPlayer,
          useValue: {
            unlock: () => undefined,
            preload: async () => undefined,
            silence: () => undefined,
            speak: () => undefined,
            playSequence: () => undefined,
            isSounding: () => false,
          },
        },
        {
          provide: ScreenWakeLock,
          useValue: { request: async () => undefined, release: async () => undefined },
        },
      ],
    });
    TestBed.inject(PunchSettings).isOn.set(true);
    session = TestBed.inject(TimerSession);
    log = TestBed.inject(TrainingLog);
    punches = TestBed.inject(TrainingPunches);
    await session.start({ kind: 'timer', settings: SETTINGS });
    TestBed.tick();
  });

  afterEach(() => {
    session.stop();
    vi.useRealTimers();
  });

  async function advance(seconds: number): Promise<void> {
    for (let i = 0; i < seconds * 2; i++) {
      await vi.advanceTimersByTimeAsync(500);
      TestBed.tick();
    }
  }

  it('counts per round, but not in breaks', async () => {
    await advance(10);
    listener.hit(12);
    await advance(21);
    listener.hit(5);
    expect(punches.current()?.count).toBe(12);
    await advance(10);
    listener.hit(3);
    await advance(30);

    expect(session.status()).toBe('finished');
    expect(log.entries()[0].punches?.map(({ count }) => count)).toEqual([12, 3]);
    for (const { seconds } of log.entries()[0].punches ?? []) {
      expect(seconds).toBeGreaterThanOrEqual(28);
      expect(seconds).toBeLessThanOrEqual(30);
    }
  });

  it('keeps trainings apart when one is started again right away', async () => {
    await advance(40);
    await advance(5);
    listener.hit(7);
    session.restart();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();

    expect(log.entries()[0].punches?.at(-1)?.count).toBe(7);
    expect(punches.rounds().every(({ count }) => count === 0)).toBe(true);
    listener.hit(2);
    await advance(31);
    session.stop();
    expect(log.entries()[0].punches).toMatchObject([{ count: 2 }]);
  });

  it('starts a round over when the user goes back', async () => {
    await advance(12);
    listener.hit(9);
    session.goBack();
    TestBed.tick();
    await advance(5);
    listener.hit(1);

    expect(punches.current()?.count).toBe(1);
    expect(punches.current()?.seconds).toBeLessThanOrEqual(5);
  });

  it('leaves the microphone to voice control', async () => {
    voice.listening.set(true);
    TestBed.tick();
    expect(listener.status()).toBe('off');
    expect(punches.problem()).toBe('voice');
    await advance(10);

    voice.listening.set(false);
    TestBed.tick();
    await advance(5);
    listener.hit(4);
    expect(punches.problem()).toBeUndefined();
    expect(punches.current()).toMatchObject({ count: 4 });
    expect(punches.current()?.seconds).toBeLessThanOrEqual(6);
  });

  it('adds nothing to the log when nothing was hit', async () => {
    await advance(31);
    session.stop();
    expect(log.entries()[0].punches).toBeUndefined();
  });
});
