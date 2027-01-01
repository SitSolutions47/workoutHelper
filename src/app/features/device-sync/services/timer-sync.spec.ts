import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { Toaster } from '../../../core/toast/toaster';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../../sound-timer/model/timer-settings';
import { createBreakStep, createTimerStep } from '../../sound-timer/model/workout';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { TrainingLog } from '../../training-log/services/training-log';
import { ConnectionCode, encodeConnection } from '../model/connection-code';
import { LinkStatus, PeerLinks } from './peer-link';
import { TimerSync } from './timer-sync';

const SETTINGS: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 5,
  rounds: 3,
  workSeconds: 30,
  breakSeconds: 10,
  calloutsEnabled: true,
  minGapSeconds: 2,
  maxGapSeconds: 6,
  soundIds: ['numbers.1', 'numbers.2', 'numbers.3'],
};

function code(role: 'offer' | 'answer'): ConnectionCode {
  return {
    role,
    user: 'abcd',
    password: 'abcdefghijklmnopqrstuvwx',
    fingerprint: new Uint8Array(32),
    hosts: ['10.0.0.1 5000'],
  };
}

/** One end of a connection that exists only in this test. */
class FakeLink {
  readonly status = signal<LinkStatus>('connecting');
  other?: FakeLink;
  onMessage: (message: unknown) => void = () => undefined;
  onLost: () => void = () => undefined;
  onConnected: () => void = () => undefined;

  invite = async () => code('offer');
  join = async () => code('answer');
  complete = async () => undefined;

  send(message: unknown): void {
    this.other?.onMessage(JSON.parse(JSON.stringify(message)));
  }

  close(): void {
    const { other } = this;
    this.other = undefined;
    if (other) {
      other.other = undefined;
      other.onLost();
    }
  }
}

describe('TimerSync', () => {
  const played = { leader: [] as string[], follower: [] as string[] };
  const links: FakeLink[] = [];
  let leader: EnvironmentInjector;
  let follower: EnvironmentInjector;

  /** Each device has its own app. */
  function device(name: 'leader' | 'follower'): EnvironmentInjector {
    const router = {
      url: '/sync',
      navigateByUrl: async (url: string) => (router.url = url),
    };
    const player = {
      unlock: () => undefined,
      preload: async () => undefined,
      silence: () => undefined,
      speak: () => undefined,
      isSounding: () => false,
      playSequence: (sounds: readonly { url: string }[]) =>
        played[name].push(...sounds.map(({ url }) => url)),
    };
    return createEnvironmentInjector(
      [
        TimerSync,
        TimerSession,
        TrainingLog,
        { provide: Router, useValue: router },
        { provide: BackNavigation, useValue: { back: (url: string) => (router.url = url) } },
        { provide: Toaster, useValue: { show: () => undefined } },
        { provide: SoundPlayer, useValue: player },
        {
          provide: PeerLinks,
          useValue: {
            isSupported: true,
            create: () => {
              const link = new FakeLink();
              links.push(link);
              return link;
            },
          },
        },
        {
          provide: ScreenWakeLock,
          useValue: { request: async () => undefined, release: async () => undefined },
        },
      ],
      TestBed.inject(EnvironmentInjector),
    );
  }

  const session = (injector: EnvironmentInjector) => injector.get(TimerSession);

  async function advance(seconds: number): Promise<void> {
    for (let i = 0; i < seconds * 4; i++) {
      await vi.advanceTimersByTimeAsync(250);
      TestBed.tick();
    }
  }

  async function connect(): Promise<void> {
    await leader.get(TimerSync).invite();
    await follower.get(TimerSync).join(await encodeConnection(code('offer')));
    await leader.get(TimerSync).complete(await encodeConnection(code('answer')));
    const [a, b] = links.slice(-2);
    a.other = b;
    b.other = a;
    a.onConnected();
    b.onConnected();
    await advance(0.5);
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    links.length = 0;
    played.leader.length = 0;
    played.follower.length = 0;
    leader = device('leader');
    follower = device('follower');
    await connect();
  });

  afterEach(() => {
    leader.destroy();
    follower.destroy();
    vi.useRealTimers();
  });

  it('runs the same training, with the same random callouts', async () => {
    expect(leader.get(TimerSync).deviceCount()).toBe(1);
    expect(follower.get(TimerSync).isFollowing()).toBe(true);

    await session(leader).start({ kind: 'timer', settings: SETTINGS, name: 'Sparring' });
    await advance(12);

    expect(follower.get(Router).url).toBe('/timer/run');
    expect(session(follower).status()).toBe('running');
    expect(session(follower).parts()).toEqual(session(leader).parts());
    expect(session(follower).state().elapsed).toBeCloseTo(session(leader).state().elapsed, 1);
    expect(played.leader.length).toBeGreaterThan(1);
    expect(played.follower).toEqual([]);
  });

  it('only the leader records the training', async () => {
    await session(leader).start({ kind: 'timer', settings: SETTINGS });
    await advance(118);

    expect(session(leader).status()).toBe('finished');
    expect(session(follower).status()).toBe('finished');
    expect(session(leader).logEntry()).toBeDefined();
    expect(session(follower).logEntry()).toBeUndefined();
  });

  it('does on the leader what the buttons of the other device ask for', async () => {
    const workout = {
      id: 'w',
      name: 'Zirkel',
      description: '',
      steps: [createTimerStep('', SETTINGS), createBreakStep(60), createTimerStep('', SETTINGS)],
    };
    await session(leader).start({ kind: 'workout', workout });
    await advance(8);

    session(follower).togglePause();
    await advance(1);
    expect(session(leader).status()).toBe('paused');
    expect(session(follower).status()).toBe('paused');
    const { elapsed } = session(leader).state();
    await advance(5);
    expect(session(follower).state().elapsed).toBeCloseTo(elapsed, 2);

    session(follower).togglePause();
    session(follower).skipPart();
    await advance(1);
    expect(session(leader).partIndex()).toBe(1);
    expect(session(follower).partIndex()).toBe(1);

    session(leader).lengthenBreak(30);
    await advance(1);
    expect(session(follower).plan()?.duration).toBe(90);
    expect(session(follower).phaseRemaining()).toBeCloseTo(session(leader).phaseRemaining(), 0);
  });

  it('closes on the other device when the training is left, and shows the next one', async () => {
    await session(leader).start({ kind: 'timer', settings: SETTINGS });
    await advance(3);
    session(leader).stop();
    await advance(1);
    expect(session(follower).status()).toBe('idle');
    expect(follower.get(Router).url).toBe('/sync');

    await session(leader).start({ kind: 'timer', settings: { ...SETTINGS, rounds: 7 } });
    await advance(1);
    expect(session(follower).plan()?.rounds).toBe(7);
  });

  it('can be left on the other device only, and opened again', async () => {
    await session(leader).start({ kind: 'timer', settings: SETTINGS });
    await advance(3);
    session(follower).stop();
    await advance(1);
    expect(session(leader).status()).toBe('running');
    expect(session(follower).status()).toBe('idle');

    expect(follower.get(TimerSync).canShow()).toBe(true);
    follower.get(TimerSync).show();
    await advance(1);
    expect(session(follower).state().elapsed).toBeCloseTo(session(leader).state().elapsed, 1);
  });

  it("doesn't interrupt a training of its own", async () => {
    await follower.get(Router).navigateByUrl('/timer/run');
    await session(follower).start({ kind: 'timer', settings: { ...SETTINGS, rounds: 2 } });
    await session(leader).start({ kind: 'timer', settings: SETTINGS });
    await advance(2);

    expect(session(follower).isMirror()).toBe(false);
    expect(session(follower).plan()?.rounds).toBe(2);
  });

  it('goes on alone when the connection is lost', async () => {
    await session(leader).start({ kind: 'timer', settings: SETTINGS });
    await advance(8);
    leader.get(TimerSync).disconnect();
    await advance(5);

    expect(follower.get(TimerSync).isFollowing()).toBe(false);
    expect(session(follower).state().elapsed).toBeCloseTo(session(leader).state().elapsed, 0);
    session(follower).togglePause();
    expect(session(follower).status()).toBe('paused');
    expect(session(leader).status()).toBe('running');
  });
});
