import { DOCUMENT, Service, computed, effect, inject, signal } from '@angular/core';
import { OtherAppsAudio } from '../../../core/audio/other-apps-audio';
import { silentWav } from '../../../core/audio/silence';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import { RemoteSettings } from '../../remote/services/remote-settings';
import { MusicLibrary, Track } from './music-library';

/** What the training is doing, as far as music is concerned. */
export type MediaState = 'off' | 'paused' | 'round' | 'break';

/** What the buttons of a headset or the lock screen do. */
export interface MediaButtons {
  readonly play: () => void;
  readonly pause: () => void;
  readonly next: () => void;
  readonly previous: () => void;
}

/** Stands for the silent file, in place of a song's id. */
const SILENCE = 'silence';
/** Browsers only offer media buttons for files longer than 5 seconds. */
const SILENCE_SECONDS = 10;
/** How loud music is while something is said, and in breaks if it should be quieter there. */
const SPOKEN_OVER_GAIN = 0.2;
const QUIET_BREAK_GAIN = 0.35;
/** Time constants in seconds: quickly down, as the callout has started, and gently back up. */
const FADE_DOWN = 0.04;
const FADE_UP = 0.25;

/**
 * The one audio file that plays during a training: the user's music or, if headset buttons should
 * control the timer without it, silence. Browsers only pass on those buttons while a file plays.
 */
@Service()
export class TrainingMedia {
  private readonly document = inject(DOCUMENT);
  private readonly library = inject(MusicLibrary);
  private readonly remote = inject(RemoteSettings);
  private readonly player = inject(SoundPlayer);
  private readonly otherApps = inject(OtherAppsAudio);
  private readonly t = inject(I18n).t;
  private readonly session = this.document.defaultView?.navigator.mediaSession as
    MediaSession | undefined;

  private readonly state = signal<MediaState>('off');
  private readonly _track = signal<Track | undefined>(undefined);
  /** The current song. */
  readonly track = this._track.asReadonly();
  private readonly _isMuted = signal(false);
  /** Turned off until the training is over. */
  readonly isMuted = this._isMuted.asReadonly();

  private element: HTMLAudioElement | undefined;
  private buttons: MediaButtons | undefined;
  private readonly gain = signal<GainNode | undefined>(undefined);
  private url = '';
  /** What the element plays: the id of a song or {@link SILENCE}. */
  private loaded = '';
  /** Ids of the songs, in the order of this training. */
  private order: readonly string[] = [];
  /** Songs in a row that couldn't be played. */
  private failures = 0;

  private readonly wantsMusic = computed(() => this.library.isActive() && !this._isMuted());
  private readonly shouldPlay = computed(() => {
    const state = this.state();
    const isSilentBreak = state === 'break' && this.library.settings().breaks === 'off';
    return (
      (state === 'round' || state === 'break') &&
      (this.remote.headset() || (this.wantsMusic() && !isSilentBreak))
    );
  });
  private readonly volume = computed(() => {
    const { volume, breaks } = this.library.settings();
    const state = this.state();
    const isBreak = state === 'break';
    if (!this.wantsMusic() || state === 'off' || (isBreak && breaks === 'off')) {
      return 0;
    }
    return (
      (volume / 100) *
      (isBreak && breaks === 'quiet' ? QUIET_BREAK_GAIN : 1) *
      (this.player.isSounding() ? SPOKEN_OVER_GAIN : 1)
    );
  });

  constructor() {
    effect(() => {
      const node = this.gain();
      if (node) {
        const volume = this.volume();
        const fade = volume < node.gain.value ? FADE_DOWN : FADE_UP;
        node.gain.setTargetAtTime(volume, node.context.currentTime, fade);
      }
    });
    effect(() => {
      const shouldPlay = this.shouldPlay();
      this.otherApps.isAlone = shouldPlay;
      if (shouldPlay) {
        void this.play();
      } else {
        this.element?.pause();
      }
    });
  }

  /**
   * Has to be called from a tap, before the training starts: browsers then allow the element to
   * play whatever it gets later.
   */
  unlock(buttons: MediaButtons): void {
    if (!this.library.isActive() && !this.remote.headset()) {
      return;
    }
    if (!this.element) {
      const element = this.document.createElement('audio');
      element.addEventListener('ended', () => this.next());
      element.addEventListener('playing', () => (this.failures = 0));
      element.addEventListener('error', () => this.skipBroken());
      this.element = element;
      this.gain.set(this.player.connectMusic(element));
    }
    this.buttons = buttons;
    // The song of the last training goes on where it stopped.
    if (!this.library.isActive() || this.loaded === '') {
      this.loadSilence(this.element);
    }
    this.element.play().catch(() => undefined);
  }

  follow(state: MediaState): void {
    if (state === 'off') {
      this._isMuted.set(false);
      this.order = [];
    }
    this.setButtons(state === 'off' ? undefined : this.buttons);
    this.state.set(state);
    if (this.element && this.session) {
      this.session.playbackState =
        state === 'off' ? 'none' : state === 'paused' ? 'paused' : 'playing';
    }
  }

  toggleMuted(): void {
    this._isMuted.update((isMuted) => !isMuted);
  }

  next(): void {
    const index = this.order.indexOf(this._track()?.id ?? '');
    this.choose(this.order[(index + 1) % this.order.length]);
    this.loaded = '';
    if (this.shouldPlay()) {
      void this.play();
    }
  }

  private async play(): Promise<void> {
    const { element } = this;
    if (!element) {
      return;
    }
    if (this.library.isActive()) {
      await this.loadTrack(element);
    } else {
      this.loadSilence(element);
    }
    // Loading takes a moment, in which the training may have been paused.
    if (this.shouldPlay()) {
      await element.play().catch(() => undefined);
    }
  }

  private async loadTrack(element: HTMLAudioElement): Promise<void> {
    if (this.order.length === 0) {
      const ids = this.library.tracks().map(({ id }) => id);
      this.order = this.library.settings().shuffle ? shuffled(ids) : ids;
      const last = this._track()?.id;
      this.choose(last !== undefined && ids.includes(last) ? last : this.order[0]);
    }
    const track = this._track();
    if (!track || this.loaded === track.id) {
      return;
    }
    this.loaded = track.id;
    const data = await this.library.read(track.id);
    if (this.loaded !== track.id) {
      return;
    }
    if (!data) {
      this.skipBroken();
      return;
    }
    element.loop = false;
    this.setSource(element, new Blob([data]));
    this.showTitle(track.name);
  }

  private choose(id: string | undefined): void {
    this._track.set(this.library.tracks().find((track) => track.id === id));
  }

  private loadSilence(element: HTMLAudioElement): void {
    if (this.loaded !== SILENCE) {
      this.loaded = SILENCE;
      element.loop = true;
      this.setSource(element, silentWav(SILENCE_SECONDS));
      this.showTitle(this.t().app.name);
    }
  }

  private setSource(element: HTMLAudioElement, blob: Blob): void {
    const previous = this.url;
    this.url = URL.createObjectURL(blob);
    element.src = this.url;
    URL.revokeObjectURL(previous);
  }

  private skipBroken(): void {
    this.failures++;
    if (this.loaded !== SILENCE && this.failures < this.order.length) {
      this.next();
    }
  }

  private showTitle(title: string): void {
    if (this.session) {
      this.session.metadata = new MediaMetadata({ title });
    }
  }

  private setButtons(buttons: MediaButtons | undefined): void {
    const actions: readonly [MediaSessionAction, (() => void) | undefined][] = [
      ['play', buttons?.play],
      ['pause', buttons?.pause],
      ['nexttrack', buttons?.next],
      ['previoustrack', buttons?.previous],
    ];
    for (const [action, handler] of actions) {
      try {
        this.session?.setActionHandler(action, handler ?? null);
      } catch {
        // Not every browser knows every button.
      }
    }
  }
}

function shuffled(ids: readonly string[]): string[] {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
