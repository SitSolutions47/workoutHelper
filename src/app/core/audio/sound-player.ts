import { DOCUMENT, Service, computed, inject, signal } from '@angular/core';
import { loudnessGain } from './loudness';
import { OtherAppsAudio } from './other-apps-audio';
import { createOutputStage } from './output-stage';
import { ToneName, playTone } from './tone-synth';
import { SoundChannel, Volume } from './volume';

/** What to play when a sound's file is missing or can't be decoded. */
export type SoundFallback =
  | { readonly kind: 'speech'; readonly text: string; readonly locale: string }
  | { readonly kind: 'tone'; readonly tone: ToneName };

export interface PlayableSound {
  /** Where the file is; for sounds with their own `load`, just a unique name. */
  readonly url: string;
  /** Reads the audio from somewhere other than `url`, e.g. from the device's storage. */
  readonly load?: () => Promise<ArrayBuffer>;
  readonly fallback: SoundFallback;
  /** What can be heard in it, if the fallback doesn't tell. */
  readonly words?: string;
}

/** How long a workout start waits for sound files; fallbacks stand in for ones still loading. */
const PRELOAD_TIMEOUT_MS = 1500;
/** How long allowed audio takes to start at most, e.g. with Bluetooth headphones. */
const AUDIO_START_TIMEOUT_MS = 600;
/** Until then, speech recognition has delivered what it heard of something the app said. */
const ECHO_MS = 8000;
/** About how long a fallback tone is. */
const TONE_SECONDS = 0.5;
/** About how long it takes to say a character, for speech that doesn't tell when it's over. */
const SECONDS_PER_CHARACTER = 0.08;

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
  private readonly otherApps = inject(OtherAppsAudio);

  private context: AudioContext | undefined;
  /** Everything is played through this node. */
  private output: GainNode | undefined;
  /** Decoded files by URL; `null` marks a URL without a usable file, so its fallback is used. */
  private readonly sounds = new Map<string, LoadedSound | null>();
  private readonly loading = new Map<string, Promise<void>>();
  /** With what to call when they are over. */
  private readonly playing = new Map<AudioBufferSourceNode, () => void>();
  private readonly soundCount = signal(0);
  /** Whether something can be heard right now. Music gets quieter meanwhile. */
  readonly isSounding = computed(() => this.soundCount() > 0);
  private said: { readonly text: string; readonly at: number }[] = [];

  constructor() {
    const document = this.window?.document;
    document?.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.resumeContext();
      }
    });
  }

  unlock(): void {
    if (!this.window) {
      return;
    }
    if (!this.context && 'AudioContext' in this.window) {
      this.context = new this.window.AudioContext();
      this.output = createOutputStage(this.context);
    }
    this.resumeContext();
    if ('speechSynthesis' in this.window) {
      // iOS only starts speech from a gesture; an empty utterance unlocks it for later callouts.
      this.window.speechSynthesis.speak(new this.window.SpeechSynthesisUtterance(''));
    }
  }

  /**
   * Loads the given sounds' files so they play without delay. Never rejects, and stops waiting
   * after a moment on slow connections; the files keep loading in the background.
   */
  async preload(sounds: readonly PlayableSound[]): Promise<void> {
    const context = this.context;
    if (context) {
      const loaded = Promise.all(sounds.map((sound) => this.load(context, sound)));
      let handle: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        handle = setTimeout(resolve, PRELOAD_TIMEOUT_MS);
      });
      await Promise.race([loaded, timeout]);
      clearTimeout(handle);
    }
  }

  /**
   * Whether audio can be heard without a tap before it. Browsers allow that for installed apps,
   * but not all of them do.
   */
  async isAudible(): Promise<boolean> {
    const context = this.context;
    if (context && context.state !== 'running') {
      await Promise.race([
        context.resume().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, AUDIO_START_TIMEOUT_MS)),
      ]);
    }
    return context?.state === 'running';
  }

  play(sound: PlayableSound, channel: SoundChannel): void {
    this.playSequence([sound], channel);
  }

  /** Plays sounds one right after the other, like the words of a sentence. */
  playSequence(sounds: readonly PlayableSound[], channel: SoundChannel): void {
    for (const { words, fallback } of sounds) {
      this.remember(words ?? (fallback.kind === 'speech' ? fallback.text : ''));
    }
    const { context, output } = this;
    const loaded = sounds.map((sound) => this.sounds.get(sound.url)).filter((sound) => !!sound);
    if (!context || !output || loaded.length < sounds.length) {
      for (const { fallback } of sounds) {
        this.playFallback(fallback, channel);
      }
      return;
    }
    let startAt = context.currentTime;
    for (const sound of loaded) {
      const source = context.createBufferSource();
      source.buffer = sound.buffer;
      const gain = context.createGain();
      gain.gain.value = sound.gain * this.gainOf(channel);
      source.connect(gain).connect(output);
      const ended = this.countSound();
      source.onended = () => {
        this.playing.delete(source);
        ended();
      };
      this.playing.set(source, ended);
      source.start(startAt);
      startAt += sound.buffer.duration;
    }
    this.otherApps.lowerFor(startAt - context.currentTime);
  }

  /**
   * Plays an audio element through the same output as the sounds, but without boosting it. Its
   * volume is the gain of the returned node, as iOS ignores the one of the element.
   */
  connectMusic(element: HTMLMediaElement): GainNode | undefined {
    const { context } = this;
    if (!context) {
      return undefined;
    }
    const gain = context.createGain();
    context.createMediaElementSource(element).connect(gain).connect(context.destination);
    return gain;
  }

  /** Returns what to call once the sound is over; calling it again does nothing. */
  private countSound(): () => void {
    let isOver = false;
    this.soundCount.update((count) => count + 1);
    return () => {
      if (!isOver) {
        isOver = true;
        this.soundCount.update((count) => count - 1);
      }
    };
  }

  /** Ends whatever is playing, e.g. a long recording when the workout is paused. */
  silence(): void {
    for (const [source, ended] of this.playing) {
      source.stop();
      ended();
    }
    this.playing.clear();
    if (this.window && 'speechSynthesis' in this.window) {
      this.window.speechSynthesis.cancel();
    }
  }

  /** iOS also interrupts audio for calls and other apps, and doesn't always resume it itself. */
  private resumeContext(): void {
    const context = this.context;
    if (context && context.state !== 'running' && context.state !== 'closed') {
      context.resume().catch(() => undefined);
    }
  }

  private load(context: AudioContext, { url, load }: PlayableSound): Promise<void> {
    if (this.sounds.has(url)) {
      return Promise.resolve();
    }
    let pending = this.loading.get(url);
    if (!pending) {
      pending = (load ?? (() => fetchFile(url)))()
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

  private gainOf(channel: SoundChannel): number {
    return this.volume.percent(channel) / 100;
  }

  /** Speaks `text` with the device's speech synthesis, in the given BCP 47 locale. */
  speak(text: string, locale: string, channel: SoundChannel = 'callouts'): void {
    this.remember(text);
    this.utter(text, locale, channel);
  }

  /** What was said in the last seconds. The microphone hears that too, see `withoutOwnSpeech`. */
  recentlySaid(): string[] {
    const since = Date.now() - ECHO_MS;
    return this.said.filter(({ at }) => at >= since).map(({ text }) => text);
  }

  private remember(text: string): void {
    const since = Date.now() - ECHO_MS;
    if (text !== '') {
      this.said = [...this.said.filter(({ at }) => at >= since), { text, at: Date.now() }];
    }
  }

  private utter(text: string, locale: string, channel: SoundChannel): void {
    if (!this.window || !('speechSynthesis' in this.window)) {
      return;
    }
    const speech = this.window.speechSynthesis;
    const utterance = new this.window.SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 1.1;
    // Speech synthesis can't be boosted past the device volume.
    utterance.volume = Math.min(1, this.gainOf(channel));
    // Some Android browsers ignore `lang` unless a matching voice is set explicitly.
    const language = locale.split('-')[0];
    const voice = speech.getVoices().find((v) => v.lang.toLowerCase().startsWith(language));
    if (voice) {
      utterance.voice = voice;
    }
    const seconds = text.length * SECONDS_PER_CHARACTER;
    const ended = this.countSound();
    utterance.onend = ended;
    utterance.onerror = ended;
    // Some browsers forget to tell.
    setTimeout(ended, (seconds + 3) * 1000);
    this.otherApps.lowerFor(seconds);
    speech.speak(utterance);
  }

  private playFallback(fallback: SoundFallback, channel: SoundChannel): void {
    if (fallback.kind === 'speech') {
      this.utter(fallback.text, fallback.locale, channel);
    } else if (this.context && this.output) {
      const gain = this.context.createGain();
      gain.gain.value = this.gainOf(channel);
      gain.connect(this.output);
      playTone(this.context, gain, fallback.tone);
      setTimeout(this.countSound(), TONE_SECONDS * 1000);
      this.otherApps.lowerFor(TONE_SECONDS);
    }
  }
}

async function fetchFile(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Sound file not found: ${url}`);
  }
  return response.arrayBuffer();
}
