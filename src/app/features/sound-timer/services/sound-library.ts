import { Service, computed, effect, inject, signal } from '@angular/core';
import { AudioClip } from '../../../core/audio/clip';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { SoundChannel } from '../../../core/audio/volume';
import { I18n } from '../../../core/i18n/i18n';
import { createId } from '../../../core/id/create-id';
import { AudioStore } from '../../../core/storage/audio-store';
import { LocalStorage } from '../../../core/storage/local-storage';
import { StorageProtection } from '../../../core/storage/storage-protection';
import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import {
  ANNOUNCEMENT_SOUND_GROUPS,
  OwnSound,
  SOUNDS_BY_ID,
  SoundDefinition,
  ownSound,
  toPlayableSound,
} from '../sounds/sound-catalog';
import { Favorites } from './favorites';
import { TimerPresets } from './timer-presets';
import { Workouts } from './workouts';

export const OWN_SOUNDS_KEY = 'sound-timer.own-sounds.v1';

export const OWN_SOUND_LIMITS = { name: 30, seconds: 15, count: 100 } as const;

/** Every sound the app can play: the built-in ones and the user's own. */
@Service()
export class SoundLibrary {
  private readonly storage = inject(LocalStorage);
  private readonly audio = inject(AudioStore);
  private readonly protection = inject(StorageProtection);
  private readonly player = inject(SoundPlayer);
  private readonly i18n = inject(I18n);
  private readonly presets = inject(TimerPresets);
  private readonly favorites = inject(Favorites);
  private readonly workouts = inject(Workouts);

  private readonly _own = signal(parseList(this.storage.read(OWN_SOUNDS_KEY), parseOwnSound));
  /** The user's own sounds, newest first. */
  readonly own = this._own.asReadonly();
  readonly isFull = computed(() => this._own().length >= OWN_SOUND_LIMITS.count);

  private readonly ownById = computed(() => new Map(this._own().map((sound) => [sound.id, sound])));

  /** By name. Exercises come first, as they are what people mostly look for. */
  private readonly recordedNames = computed(
    () =>
      new Map(
        ['exercises', 'sections']
          .flatMap((name) => ANNOUNCEMENT_SOUND_GROUPS.filter(({ category }) => category === name))
          .flatMap((group) => group.sounds)
          .map((sound) => [this.label(sound).toLowerCase(), sound]),
      ),
  );

  constructor() {
    effect(() =>
      this.storage.write(
        OWN_SOUNDS_KEY,
        this._own().map(({ name, label, seconds }) => ({ name, label: label.de, seconds })),
      ),
    );
  }

  find(id: string): SoundDefinition | undefined {
    return SOUNDS_BY_ID.get(id) ?? this.ownById().get(id);
  }

  label(sound: SoundDefinition): string {
    return sound.label[this.i18n.language()];
  }

  /** What can be said about exercises without the device's voice, in the current language. */
  exerciseNames(): string[] {
    return [...this.recordedNames().values()].map((sound) => this.label(sound));
  }

  /** The recording of an exercise or part of a training with this name, if there is one. */
  findRecording(name: string): SoundDefinition | undefined {
    return this.recordedNames().get(name.trim().toLowerCase());
  }

  /** What the player needs to play this sound in the current language. */
  playable(id: string): PlayableSound | undefined {
    const sound = this.find(id);
    if (sound?.kind !== 'own') {
      return sound && toPlayableSound(sound, this.i18n.language());
    }
    return {
      url: sound.id,
      load: async () => {
        const data = await this.audio.read(sound.id);
        if (!data) {
          throw new Error(`No audio stored for ${sound.id}`);
        }
        return data;
      },
      fallback: { kind: 'tone', tone: 'double-beep' },
      words: this.label(sound),
    };
  }

  /** Plays a sound right away. Must be called from a tap handler, or browsers block the audio. */
  preview(id: string, channel: SoundChannel): void {
    const playable = this.playable(id);
    if (playable) {
      this.player.silence();
      this.player.unlock();
      void this.player.preload([playable]).then(() => this.player.play(playable, channel));
    }
  }

  /** Stores a new sound. Rejects when the device has no space left for it. */
  async add(label: string, clip: AudioClip): Promise<OwnSound> {
    const sound = ownSound(createId(), label.slice(0, OWN_SOUND_LIMITS.name), clip.seconds);
    await this.audio.write(sound.id, clip.data);
    this._own.update((sounds) => [sound, ...sounds]);
    this.protection.request();
    return sound;
  }

  rename(id: string, label: string): void {
    this._own.update((sounds) =>
      sounds.map((sound) =>
        sound.id === id
          ? ownSound(sound.name, label.slice(0, OWN_SOUND_LIMITS.name), sound.seconds)
          : sound,
      ),
    );
  }

  /** Deletes a sound and takes it out of every timer and workout that uses it. */
  async remove(id: string): Promise<void> {
    this._own.update((sounds) => sounds.filter((sound) => sound.id !== id));
    this.presets.forgetSound(id);
    this.favorites.forgetSound(id);
    this.workouts.forgetSound(id);
    await this.audio.delete(id).catch(() => undefined);
  }

  /** The stored audio of an own sound, for sharing it. */
  readAudio(id: string): Promise<ArrayBuffer | undefined> {
    return this.audio.read(id).catch(() => undefined);
  }
}

export function parseOwnSound(value: unknown): OwnSound | undefined {
  const record = asRecord(value);
  const name = record?.['name'];
  const seconds = asNumber(record?.['seconds'], 0, OWN_SOUND_LIMITS.seconds);
  return record && typeof name === 'string' && seconds !== undefined
    ? ownSound(name, asText(record['label'], OWN_SOUND_LIMITS.name), seconds)
    : undefined;
}
