import {
  DOCUMENT,
  DestroyRef,
  Service,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { LocalStorage } from '../../../core/storage/local-storage';
import { Toaster } from '../../../core/toast/toaster';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { SessionPart, SessionProgram } from '../../sound-timer/model/session-program';
import { SessionControl, SessionState, SessionStatus } from '../../sound-timer/model/session-state';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { ClockOffset } from '../model/clock-offset';
import {
  ConnectionCode,
  ConnectionRole,
  decodeConnection,
  encodeConnection,
} from '../model/connection-code';
import {
  FollowerMessage,
  LeaderMessage,
  packTraining,
  parseFollowerMessage,
  parseLeaderMessage,
} from '../model/sync-message';
import { PeerLink, PeerLinks } from './peer-link';

interface ShownTraining {
  readonly seed: number;
  readonly program: SessionProgram;
  readonly seconds: number;
}

const SOUND_KEY = 'device-sync-sound';
/** Everything important is sent right away; this is for what happens within a round. */
const STATE_INTERVAL_MS = 250;
const ASK_TIME_INTERVAL_MS = 1000;
/** A computed time further ahead than this would be a mistake. */
const MAX_TRAVEL_MS = 3000;
/** How long two devices that know each other's code may take to connect. */
const CONNECT_LIMIT_MS = 15_000;
const ACTIVE: readonly SessionStatus[] = ['loading', 'running', 'paused'];
const RUN_URL = '/timer/run';
const SYNC_URL = '/sync';

/**
 * Runs the same training on several devices. One of them leads: it tells the others what it runs
 * and where it is, and does what their buttons ask for. They build the same training from the same
 * settings and seed, and go on by themselves between messages and after losing the connection.
 */
@Service()
export class TimerSync {
  private readonly session = inject(TimerSession);
  private readonly peers = inject(PeerLinks);
  private readonly router = inject(Router);
  private readonly back = inject(BackNavigation);
  private readonly toaster = inject(Toaster);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly storage = inject(LocalStorage);
  private readonly t = inject(I18n).t;

  readonly isSupported = this.peers.isSupported;

  /** The devices that follow this one. */
  private readonly followers = signal<readonly PeerLink[]>([]);
  readonly deviceCount = computed(() => this.followers().length);
  /** The device that this one follows. */
  private readonly leader = signal<PeerLink | undefined>(undefined);
  readonly isFollowing = computed(() => this.leader() !== undefined);
  readonly isInterrupted = computed(() => this.leader()?.status() === 'interrupted');
  /** A connection that isn't made yet. */
  private readonly pending = signal<PeerLink | undefined>(undefined);
  /** Whether the last try to connect failed. */
  readonly hasFailed = signal(false);
  private connectTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly training = signal<ShownTraining | undefined>(undefined);
  /** There's a training that the user left on this device, or that came while something else ran. */
  readonly canShow = computed(() => this.training() !== undefined && !this.session.isMirror());
  /** Whether this device also plays the sounds of a training it only shows. */
  readonly hasSound = signal(this.storage.read(SOUND_KEY) === true);

  private clock = new ClockOffset();

  constructor() {
    effect(() => this.storage.write(SOUND_KEY, this.hasSound()));
    effect(() => {
      const isConnected = this.deviceCount() > 0 || this.isFollowing();
      // A locked phone loses the connection, and it takes two scans to get it back.
      void (isConnected ? this.wakeLock.request(this) : this.wakeLock.release(this));
    });
    effect(() => {
      const training = this.ownTraining();
      const links = this.followers();
      const message: unknown = training
        ? packTraining(training.seed, training.program, training.seconds)
        : { type: 'idle' };
      // The others know this training already if only a device was added.
      links.forEach((link) => link.send(message));
    });
    effect(() => {
      // Whatever changes at once: pausing, skipping, longer breaks.
      this.session.status();
      this.session.phase();
      this.session.partIndex();
      this.session.lengthened();
      this.followers();
      untracked(() => this.sendState());
    });
    effect((onCleanup) => {
      if (this.deviceCount() > 0) {
        const timer = setInterval(() => this.sendState(), STATE_INTERVAL_MS);
        onCleanup(() => clearInterval(timer));
      }
    });
    effect((onCleanup) => {
      const leader = this.leader();
      if (leader) {
        const ask = () => send(leader, { type: 'ask-time', askedAt: performance.now() });
        ask();
        const timer = setInterval(ask, ASK_TIME_INTERVAL_MS);
        onCleanup(() => clearInterval(timer));
      }
    });
    // Tells the others right away when the app is closed or reloaded.
    const window = inject(DOCUMENT).defaultView;
    const disconnect = () => this.disconnect();
    window?.addEventListener('pagehide', disconnect);
    inject(DestroyRef).onDestroy(() => {
      window?.removeEventListener('pagehide', disconnect);
      disconnect();
    });
  }

  /** Makes the code that another device has to scan to follow this one. Undefined without a network. */
  async invite(): Promise<string | undefined> {
    this.leaveLeader();
    const link = this.open('offer');
    const code = await link.invite().catch(() => undefined);
    return this.encode(link, code);
  }

  /** Takes the code of the device that was invited. False if it's something else. */
  async complete(text: string): Promise<boolean> {
    const answer = await decodeConnection(text, 'answer');
    const link = this.pending();
    if (!link || !answer) {
      return false;
    }
    try {
      await link.complete(answer);
      this.connectTimer = setTimeout(() => this.fail(link), CONNECT_LIMIT_MS);
    } catch {
      this.fail(link);
    }
    return true;
  }

  /** Follows the device that showed this code. Makes the code that it has to scan in return. */
  async join(text: string): Promise<{ readonly code: string } | 'invalid' | 'network'> {
    const offer = await decodeConnection(text, 'offer');
    if (!offer) {
      return 'invalid';
    }
    this.disconnect();
    const link = this.open('answer');
    try {
      const code = await this.encode(link, await link.join(offer));
      return code ? { code } : 'network';
    } catch {
      this.cancel();
      return 'invalid';
    }
  }

  /** Gives up connecting. Devices that are connected stay so. */
  cancel(): void {
    clearTimeout(this.connectTimer);
    this.pending()?.close();
    this.pending.set(undefined);
    this.hasFailed.set(false);
  }

  disconnect(): void {
    this.cancel();
    this.followers().forEach((link) => link.close());
    this.followers.set([]);
    this.leaveLeader();
  }

  /** Opens the training of the other device here. */
  show(): void {
    const training = this.training();
    const isBusy = !this.session.isMirror() && ACTIVE.includes(this.session.status());
    if (!training || isBusy) {
      return;
    }
    this.session.mirror(training.program, training.seed, {
      control: (action) => this.control(action),
      isSilent: () => !this.hasSound(),
    });
    if (Math.abs(totalSeconds(this.session.parts()) - training.seconds) > 0.01) {
      this.session.stop();
      this.training.set(undefined);
      this.toaster.show({ message: this.t().sync.differentVersions });
      return;
    }
    void this.router.navigateByUrl(RUN_URL);
  }

  private open(role: ConnectionRole): PeerLink {
    this.cancel();
    const link = this.peers.create();
    this.pending.set(link);
    link.onLost = () => this.fail(link);
    link.onConnected = () => {
      clearTimeout(this.connectTimer);
      this.pending.set(undefined);
      if (role === 'offer') {
        this.addFollower(link);
      } else {
        this.follow(link);
      }
    };
    return link;
  }

  private async encode(
    link: PeerLink,
    code: ConnectionCode | undefined,
  ): Promise<string | undefined> {
    if (!code) {
      if (this.pending() === link) {
        this.cancel();
      }
      return undefined;
    }
    return encodeConnection(code);
  }

  private fail(link: PeerLink): void {
    if (this.pending() === link) {
      this.cancel();
      this.hasFailed.set(true);
    }
  }

  // The device that runs the training.

  private addFollower(link: PeerLink): void {
    link.onMessage = (data) => {
      const message = parseFollowerMessage(data);
      if (message) {
        this.answer(link, message);
      }
    };
    link.onLost = () => {
      this.followers.update((links) => links.filter((other) => other !== link));
      this.toaster.show({ message: this.t().sync.deviceLost });
    };
    this.followers.update((links) => [...links, link]);
  }

  private answer(link: PeerLink, message: FollowerMessage): void {
    if (message.type === 'ask-time') {
      send(link, { type: 'time', askedAt: message.askedAt, time: performance.now() });
      return;
    }
    const { session } = this;
    const status = session.status();
    switch (message.action) {
      case 'pause':
        session.pause();
        break;
      case 'resume':
        if (status === 'paused') {
          session.resume();
        }
        break;
      case 'skip-phase':
        session.skipPhase();
        break;
      case 'skip-part':
        session.skipPart();
        break;
      case 'back':
        session.goBack();
        break;
      case 'restart':
        if (status === 'finished') {
          session.restart();
        }
        break;
    }
    this.sendState();
  }

  private readonly ownTraining = computed<ShownTraining | undefined>(() => {
    const program = this.session.program();
    const parts = this.session.parts();
    return program && parts.length > 0 && !this.session.isMirror()
      ? { program, seed: this.session.seed(), seconds: this.ownSeconds(parts) }
      : undefined;
  });

  /** As planned: breaks that were made longer are told separately. */
  private ownSeconds(parts: readonly SessionPart[]): number {
    const added = this.session.lengthened().reduce((total, { seconds }) => total + seconds, 0);
    return totalSeconds(parts) - added;
  }

  private sendState(): void {
    if (this.ownTraining()) {
      const message: LeaderMessage = {
        type: 'state',
        seed: this.session.seed(),
        state: this.session.state(),
        at: performance.now(),
      };
      this.followers().forEach((link) => send(link, message));
    }
  }

  // A device that shows the training.

  private follow(link: PeerLink): void {
    this.clock = new ClockOffset();
    link.onMessage = (data) => {
      const message = parseLeaderMessage(data);
      if (message) {
        this.receive(message);
      }
    };
    link.onLost = () => {
      const isRunning = this.session.isMirror();
      this.session.release();
      this.leader.set(undefined);
      this.training.set(undefined);
      const t = this.t().sync;
      this.toaster.show({ message: isRunning ? t.lostRunning : t.lost });
    };
    this.leader.set(link);
  }

  private receive(message: LeaderMessage): void {
    switch (message.type) {
      case 'training':
        this.receiveTraining(message);
        break;
      case 'state':
        if (this.session.isMirror() && this.session.seed() === message.seed) {
          this.session.align(this.bringUpToDate(message));
        }
        break;
      case 'time':
        this.clock.add(message.askedAt, message.time, performance.now());
        break;
      case 'idle':
        this.training.set(undefined);
        this.closeMirror();
        break;
    }
  }

  private receiveTraining({
    seed,
    program,
    seconds,
  }: Extract<LeaderMessage, { type: 'training' }>): void {
    if (this.training()?.seed === seed) {
      return;
    }
    if (program === 'newer') {
      this.toaster.show({ message: this.t().sync.differentVersions });
      return;
    }
    this.training.set({ seed, program, seconds });
    // Only where the user waits for it. Anywhere else it would get in the way.
    const url = this.router.url.split(/[?#]/)[0];
    if (url === SYNC_URL || this.session.isMirror()) {
      this.show();
    }
  }

  /** What the other device said was true a moment ago. */
  private bringUpToDate({ state, at }: Extract<LeaderMessage, { type: 'state' }>): SessionState {
    const offset = this.clock.value;
    if (state.status !== 'running' || offset === undefined) {
      return state;
    }
    const travelled = Math.min(MAX_TRAVEL_MS, Math.max(0, performance.now() + offset - at));
    return { ...state, elapsed: state.elapsed + travelled / 1000 };
  }

  private control(action: SessionControl): void {
    const leader = this.leader();
    if (leader) {
      send(leader, { type: 'control', action });
    }
  }

  private leaveLeader(): void {
    this.leader()?.close();
    this.leader.set(undefined);
    this.training.set(undefined);
    this.closeMirror();
  }

  private closeMirror(): void {
    if (this.session.isMirror()) {
      this.session.stop();
      if (this.router.url.startsWith(RUN_URL)) {
        this.back.back(SYNC_URL);
      }
    }
  }
}

function send(link: PeerLink, message: LeaderMessage | FollowerMessage): void {
  link.send(message);
}

function totalSeconds(parts: readonly SessionPart[]): number {
  return parts.reduce((total, { plan }) => total + plan.duration, 0);
}
