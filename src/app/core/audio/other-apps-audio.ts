import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { LocalStorage } from '../storage/local-storage';
import { silentWav } from './silence';

const LOWER_KEY = 'audio.lower-other-apps';
/**
 * Chrome treats files up to 5 seconds as notifications: Android makes other apps quieter for them.
 * For longer ones it would stop the other app instead.
 */
const MAX_CLIP_SECONDS = 4.5;
const STEP_SECONDS = 0.5;
/** Keeps the music down between sounds that follow each other, such as a countdown. */
const TAIL_SECONDS = 0.8;

/**
 * Makes music from other apps (YouTube Music, Spotify …) quieter while the app says something.
 *
 * The app's own sounds are played with Web Audio, which the system simply mixes with other apps.
 * Only audio files tell Android to lower the others, so a silent one is played along. Other systems
 * don't offer web apps anything like that; an audio file would even stop the music on an iPhone.
 */
@Service()
export class OtherAppsAudio {
  private readonly storage = inject(LocalStorage);
  private readonly window = inject(DOCUMENT).defaultView;

  readonly canLower = /Android.*Chrome\//.test(this.window?.navigator.userAgent ?? '');
  private readonly _isOn = signal(this.storage.read(LOWER_KEY) !== false);
  readonly isOn = this._isOn.asReadonly();

  /** While the app plays music itself, the other apps are silent already. */
  isAlone = false;
  /** When the silent file that plays now is over, as for `Date.now()`. */
  private loweredUntil = 0;
  private readonly clips = new Map<number, string>();

  setOn(isOn: boolean): void {
    this._isOn.set(isOn);
    this.storage.write(LOWER_KEY, isOn);
  }

  /** Call this when a sound of this length starts. */
  lowerFor(seconds: number): void {
    const total = seconds + TAIL_SECONDS;
    const isLowered = Date.now() + total * 1000 <= this.loweredUntil;
    if (!this.canLower || !this._isOn() || this.isAlone || isLowered) {
      return;
    }
    const clipSeconds = Math.min(MAX_CLIP_SECONDS, Math.ceil(total / STEP_SECONDS) * STEP_SECONDS);
    const audio = new Audio(this.clip(clipSeconds));
    this.loweredUntil = Date.now() + clipSeconds * 1000;
    audio.onended = () => {
      if (total > clipSeconds) {
        this.lowerFor(total - clipSeconds - TAIL_SECONDS);
      }
    };
    // Not worth a message: the music just stays as loud as it is.
    audio.play().catch(() => (this.loweredUntil = 0));
  }

  private clip(seconds: number): string {
    let url = this.clips.get(seconds);
    if (!url) {
      url = URL.createObjectURL(silentWav(seconds));
      this.clips.set(seconds, url);
    }
    return url;
  }
}
