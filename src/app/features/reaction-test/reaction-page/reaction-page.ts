import {
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { HitListener } from '../../punch-counter/services/hit-listener';
import {
  ROUND_START_SOUND,
  SOUNDS_BY_ID,
  toPlayableSound,
} from '../../sound-timer/sounds/sound-catalog';
import {
  ATTEMPTS,
  REACTION_MODES,
  ReactionMode,
  averageTime,
  bestTime,
} from '../model/reaction-session';
import { ReactionTrend } from '../reaction-trend/reaction-trend';
import { ReactionHistory } from '../services/reaction-history';
import { ReactionTest } from '../services/reaction-test';

const SIGNAL_SOUND = SOUNDS_BY_ID.get('signals.beep-high') ?? ROUND_START_SOUND;
const LISTED_SESSIONS = 5;
/** What works like a tap for people who use a keyboard. */
const KEYS: readonly string[] = ['Enter', ' '];

/** Measures how fast the user reacts to a signal, and shows how that develops. */
@Component({
  selector: 'app-reaction-page',
  imports: [Icon, PageHeader, ReactionTrend],
  templateUrl: './reaction-page.html',
  styleUrl: './reaction-page.scss',
})
export class ReactionPage {
  private readonly i18n = inject(I18n);
  private readonly player = inject(SoundPlayer);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly history = inject(ReactionHistory);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly listener = inject(HitListener);
  protected readonly test = inject(ReactionTest);
  protected readonly t = this.i18n.t;
  protected readonly modes = REACTION_MODES;
  protected readonly attempts = ATTEMPTS;

  protected readonly mode = signal<ReactionMode>('tap');
  protected readonly isRunning = computed(
    () => this.test.stage() !== 'idle' && this.test.stage() !== 'done',
  );
  protected readonly message = computed(() => {
    const t = this.t().reaction;
    const last = this.test.times().at(-1);
    switch (this.test.stage()) {
      case 'waiting':
        return t.wait;
      case 'signal':
        return t.now[this.mode()];
      case 'early':
        return t.early;
      case 'time':
        return last === undefined ? '' : t.time(last);
      default:
        return '';
    }
  });

  /** Tests of the chosen kind, oldest first. */
  protected readonly sessions = computed(() =>
    this.history.sessions().filter(({ mode }) => mode === this.mode()),
  );
  protected readonly result = computed(() => {
    const session = this.test.stage() === 'done' ? this.sessions().at(-1) : undefined;
    const before = this.sessions().slice(0, -1);
    const t = this.t().reaction;
    return (
      session && {
        average: t.time(averageTime(session)),
        best: t.time(bestTime(session)),
        times: session.times.map((time) => t.time(time)),
        isRecord: before.length > 0 && averageTime(session) < Math.min(...before.map(averageTime)),
      }
    );
  });
  protected readonly recent = computed(() => {
    const t = this.t().reaction;
    const format = new Intl.DateTimeFormat(this.i18n.locale(), {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    return this.sessions()
      .slice(-LISTED_SESSIONS)
      .reverse()
      .map((session) => ({
        at: session.at,
        when: format.format(session.at),
        average: t.time(averageTime(session)),
        best: t.time(bestTime(session)),
      }));
  });

  private readonly field = viewChild<ElementRef<HTMLButtonElement>>('field');
  private readonly startButton = viewChild<ElementRef<HTMLButtonElement>>('startButton');

  constructor() {
    effect(() => {
      if (this.test.stage() === 'signal') {
        untracked(() => this.showSignal());
      }
    });
    effect(() => {
      if (!this.isRunning()) {
        this.listener.stop();
        void this.wakeLock.release(this);
      }
    });
    inject(DestroyRef).onDestroy(() => this.end());
  }

  protected async start(): Promise<void> {
    this.player.unlock();
    void this.player.preload([this.sound()]);
    if (this.mode() === 'hit') {
      await this.listener.start({ hit: (at) => this.test.react(at) });
      if (this.listener.status() !== 'on') {
        return;
      }
    }
    void this.wakeLock.request(this);
    this.test.start(this.mode());
    afterNextRender(() => this.field()?.nativeElement.focus(), { injector: this.injector });
  }

  protected tap(event: Event): void {
    if (this.mode() === 'tap') {
      this.test.react(event.timeStamp);
    }
  }

  protected press(event: KeyboardEvent): void {
    if (KEYS.includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) {
        this.tap(event);
      }
    }
  }

  protected cancel(): void {
    this.end();
    afterNextRender(() => this.startButton()?.nativeElement.focus(), { injector: this.injector });
  }

  private end(): void {
    this.test.stop();
    this.listener.stop();
    void this.wakeLock.release(this);
  }

  /** The color and the sound come together, as close to the real frame as a page can tell. */
  private showSignal(): void {
    afterNextRender(
      () =>
        this.document.defaultView?.requestAnimationFrame(() => {
          this.player.play(this.sound(), 'signals');
          this.test.signalShown(performance.now());
        }),
      { injector: this.injector },
    );
  }

  private sound() {
    return toPlayableSound(SIGNAL_SOUND, this.i18n.language());
  }
}
