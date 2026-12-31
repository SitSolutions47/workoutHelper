import { DOCUMENT, Service, inject } from '@angular/core';
import { loudnessGain } from './loudness';
import { createOutputStage } from './output-stage';
import { ToneName, playTone } from './tone-synth';
import { Volume } from './volume';

/** What to play when a sound's file is missing or can't be decoded. */
export type SoundFallback =
  | { readonly kind: 'speech'; readonly text: string; readonly locale: string }
  | { readonly kind: 'tone'; readonly tone: ToneName };

export interface PlayableSound {
  readonly url: string;
  readonly fallback: SoundFallback;
}

interface LoadedSound {
  readonly buffer: AudioBuffer;
  /** Evens out differences in loudness between the files. */
  readonly gain: number;
}

/**
 * Plays short sounds with low latency through the Web Audio API.
 *
 * Mobile browsers only allow audio after a user gesture, so {@link unlock} must be called from a
 * tap handler before anything is played.
 */
@Service()
export class SoundPlayer {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly volume = inject(Volume);

  private context: AudioContext | undefined;
  /** Everything is played through this node; its gain is the app volume. */
  private output: GainNode | undefined;
  /** Decoded files by URL; `null` marks a URL without a usable file, so its fallback is used. */
  private readonly sounds = new Map<string, LoadedSound | null>();
  private readonly loading = new Map<string, Promise<void>>();

  unlock(): void {
    if (!this.window) {
      return;
    }
    if (!this.context && 'AudioContext' in this.window) {
      this.context = new this.window.AudioContext();
      this.output = createOutputStage(this.context);
    }
    if (this.context?.state === 'suspended') {
      void this.context.resume();
    }
    if ('speechSynthesis' in this.window) {
      // iOS only starts speech from a gesture; an empty utterance unlocks it for later callouts.
      this.window.speechSynthesis.speak(new this.window.SpeechSynthesisUtterance(''));
    }
  }

  /** Loads the given sounds' files so they play without delay. Never rejects. */
  async preload(sounds: readonly PlayableSound[]): Promise<void> {
    const context = this.context;
    if (context) {
      await Promise.all(sounds.map((sound) => this.load(context, sound.url)));
    }
  }

  play(sound: PlayableSound): void {
    if (this.output) {
      this.output.gain.value = this.volume.percent() / 100;
    }
    const loaded = this.sounds.get(sound.url);
    if (loaded && this.context && this.output) {
      const source = this.context.createBufferSource();
      source.buffer = loaded.buffer;
      const gain = this.context.createGain();
      gain.gain.value = loaded.gain;
      source.connect(gain).connect(this.output);
      source.start();
    } else {
      this.playFallback(sound.fallback);
    }
  }

  private load(context: AudioContext, url: string): Promise<void> {
    if (this.sounds.has(url)) {
      return Promise.resolve();
    }
    let pending = this.loading.get(url);
    if (!pending) {
      pending = fetch(url)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Sound file not found: ${url}`);
          }
          return response.arrayBuffer();
        })
        // Also rejects when a dev server answers a missing file with the HTML app shell.
        .then((data) => context.decodeAudioData(data))
        .then(
          (buffer) => {
            const gain = loudnessGain(buffer.getChannelData(0), buffer.sampleRate);
            this.sounds.set(url, { buffer, gain });
          },
          () => void this.sounds.set(url, null),
        )
        .finally(() => this.loading.delete(url));
      this.loading.set(url, pending);
    }
    return pending;
  }

  /** Speaks `text` with the device's speech synthesis, in the given BCP 47 locale. */
  speak(text: string, locale: string): void {
    if (!this.window || !('speechSynthesis' in this.window)) {
      return;
    }
    const speech = this.window.speechSynthesis;
    const utterance = new this.window.SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 1.1;
    // Speech synthesis can't be boosted past the device volume.
    utterance.volume = Math.min(1, this.volume.percent() / 100);
    // Some Android browsers ignore `lang` unless a matching voice is set explicitly.
    const language = locale.split('-')[0];
    const voice = speech.getVoices().find((v) => v.lang.toLowerCase().startsWith(language));
    if (voice) {
      utterance.voice = voice;
    }
    speech.speak(utterance);
  }

  private playFallback(fallback: SoundFallback): void {
    if (fallback.kind === 'tone') {
      if (this.context && this.output) {
        playTone(this.context, this.output, fallback.tone);
      }
      return;
    }
    this.speak(fallback.text, fallback.locale);
  }
}
