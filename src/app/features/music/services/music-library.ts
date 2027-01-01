import { Service, computed, effect, inject, signal } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { AudioStore } from '../../../core/storage/audio-store';
import { LocalStorage } from '../../../core/storage/local-storage';
import { asNumber, asRecord, asText, parseList } from '../../../core/storage/parse';
import { StorageProtection } from '../../../core/storage/storage-protection';

export const MUSIC_TRACKS_KEY = 'music.tracks.v1';
const SETTINGS_KEY = 'music.settings.v1';

export const MUSIC_LIMITS = {
  tracks: 200,
  name: 80,
  volume: { min: 10, max: 100, step: 10 },
} as const;

/** What happens to the music between the rounds. */
export const BREAK_MODES = ['same', 'quiet', 'off'] as const;
export type BreakMode = (typeof BREAK_MODES)[number];

/** A song on the device. */
export interface Track {
  readonly id: string;
  readonly name: string;
  readonly seconds: number;
  readonly bytes: number;
}

export interface MusicSettings {
  readonly isOn: boolean;
  readonly shuffle: boolean;
  readonly breaks: BreakMode;
  /** In percent. */
  readonly volume: number;
  /** A playlist in another app. */
  readonly link: string;
}

const NUMERIC: Intl.CollatorOptions = { numeric: true };

const DEFAULT_SETTINGS: MusicSettings = {
  isOn: true,
  shuffle: false,
  breaks: 'same',
  volume: 60,
  link: '',
};

export interface AddResult {
  readonly added: number;
  /** Names of files the browser can't play. */
  readonly unplayable: readonly string[];
  readonly isStorageFull: boolean;
}

/** The user's own songs, and how they are played during a training. */
@Service()
export class MusicLibrary {
  private readonly storage = inject(LocalStorage);
  private readonly audio = inject(AudioStore);
  private readonly protection = inject(StorageProtection);

  private readonly _tracks = signal(parseList(this.storage.read(MUSIC_TRACKS_KEY), parseTrack));
  readonly tracks = this._tracks.asReadonly();
  readonly settings = signal(parseSettings(this.storage.read(SETTINGS_KEY)));
  /** Whether trainings have music. */
  readonly isActive = computed(() => this.settings().isOn && this._tracks().length > 0);
  readonly isFull = computed(() => this._tracks().length >= MUSIC_LIMITS.tracks);

  constructor() {
    effect(() => this.storage.write(MUSIC_TRACKS_KEY, this._tracks()));
    effect(() => this.storage.write(SETTINGS_KEY, this.settings()));
  }

  change(changes: Partial<MusicSettings>): void {
    this.settings.update((settings) => ({ ...settings, ...changes }));
  }

  async add(files: readonly File[]): Promise<AddResult> {
    this.protection.request();
    const unplayable: string[] = [];
    let added = 0;
    const room = MUSIC_LIMITS.tracks - this._tracks().length;
    // Albums are usually numbered, and file pickers return any order.
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, NUMERIC));
    for (const file of sorted.slice(0, room)) {
      const seconds = await readDuration(file);
      if (seconds === undefined) {
        unplayable.push(file.name);
        continue;
      }
      const id = `music.${createId()}`;
      try {
        await this.audio.write(id, await file.arrayBuffer());
      } catch {
        return { added, unplayable, isStorageFull: true };
      }
      const name = file.name.replace(/\.\w{2,5}$/, '').slice(0, MUSIC_LIMITS.name);
      this._tracks.update((tracks) => [...tracks, { id, name, seconds, bytes: file.size }]);
      added++;
    }
    return { added, unplayable, isStorageFull: false };
  }

  async remove(id: string): Promise<void> {
    this._tracks.update((tracks) => tracks.filter((track) => track.id !== id));
    await this.audio.delete(id).catch(() => undefined);
  }

  read(id: string): Promise<ArrayBuffer | undefined> {
    return this.audio.read(id).catch(() => undefined);
  }
}

/** Undefined when the browser can't play the file, e.g. because it's copy-protected. */
function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const finish = (seconds: number | undefined) => {
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => finish(undefined);
    audio.preload = 'metadata';
    audio.src = url;
  });
}

function parseTrack(value: unknown): Track | undefined {
  const record = asRecord(value);
  return record && typeof record['id'] === 'string'
    ? {
        id: record['id'],
        name: asText(record['name'], MUSIC_LIMITS.name),
        seconds: asNumber(record['seconds'], 0, 86_400) ?? 0,
        bytes: asNumber(record['bytes'], 0, Number.MAX_SAFE_INTEGER) ?? 0,
      }
    : undefined;
}

function parseSettings(value: unknown): MusicSettings {
  const record = asRecord(value) ?? {};
  const { volume } = MUSIC_LIMITS;
  const link = asText(record['link'], 500);
  return {
    isOn: record['isOn'] !== false,
    shuffle: record['shuffle'] === true,
    breaks: BREAK_MODES.find((mode) => mode === record['breaks']) ?? DEFAULT_SETTINGS.breaks,
    volume: asNumber(record['volume'], volume.min, volume.max) ?? DEFAULT_SETTINGS.volume,
    link: isMusicLink(link) ? link : '',
  };
}

const MUSIC_APPS: Readonly<Record<string, string>> = {
  'music.youtube.com': 'YouTube Music',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'open.spotify.com': 'Spotify',
  'spotify.link': 'Spotify',
  'music.apple.com': 'Apple Music',
  'deezer.com': 'Deezer',
  'soundcloud.com': 'SoundCloud',
  'music.amazon.de': 'Amazon Music',
  'music.amazon.com': 'Amazon Music',
};

/** The name of the app a link opens, or its website. */
export function musicAppName(link: string): string {
  const host = new URL(link).hostname.replace(/^www\./, '');
  return MUSIC_APPS[host] ?? host;
}

/** Only web addresses: anything else could run code when it's opened. */
export function isMusicLink(text: string): boolean {
  try {
    return new URL(text).protocol === 'https:';
  } catch {
    return false;
  }
}
