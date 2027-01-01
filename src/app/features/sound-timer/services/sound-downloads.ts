import { DOCUMENT, Service, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { LANGUAGES } from '../../../core/i18n/language';
import { SOUNDS_BY_ID, toPlayableSound } from '../sounds/sound-catalog';

const PARALLEL_DOWNLOADS = 4;

/**
 * Downloads every sound in the background, so timers also have them offline. The service worker
 * stores what is fetched. It could load them itself, but only as part of installing a version: then
 * an update takes as long as all sounds, and one that fails to load cancels it.
 */
@Service()
export class SoundDownloads {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly i18n = inject(I18n);

  /** Loads the missing sounds. Whatever fails is tried again the next time the app starts. */
  async start(): Promise<void> {
    const window = this.window;
    if (!window || !('caches' in window) || !('serviceWorker' in window.navigator)) {
      return;
    }
    await controlled(window.navigator.serviceWorker);
    const remaining = this.urls();
    const download = async () => {
      for (let url = remaining.shift(); url !== undefined; url = remaining.shift()) {
        if (!(await window.caches.match(url, { ignoreVary: true }))) {
          // Read completely, or the browser may cancel the download.
          await window
            .fetch(url, { priority: 'low' })
            .then((response) => response.arrayBuffer())
            .catch(() => undefined);
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, download));
  }

  /** The current language comes first. */
  private urls(): string[] {
    const current = this.i18n.language();
    const languages = [current, ...LANGUAGES.filter((language) => language !== current)];
    const sounds = [...SOUNDS_BY_ID.values()];
    return [
      ...new Set(
        languages.flatMap((language) =>
          sounds.map((sound) => toPlayableSound(sound, language).url),
        ),
      ),
    ];
  }
}

/** On the very first visit, the service worker only takes over after a few seconds. */
function controlled(container: ServiceWorkerContainer): Promise<void> {
  return new Promise((resolve) => {
    if (container.controller) {
      resolve();
    } else {
      container.addEventListener('controllerchange', () => resolve(), { once: true });
    }
  });
}
