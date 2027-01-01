import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioStore } from '../../../core/storage/audio-store';
import { RestoreNotice } from '../../../core/storage/restore-notice';
import { MusicLibrary } from '../../music/services/music-library';
import { DEFAULT_TIMER_SETTINGS } from '../../sound-timer/model/timer-settings';
import { Favorites } from '../../sound-timer/services/favorites';
import { SoundLibrary } from '../../sound-timer/services/sound-library';
import { TrainingLog } from '../../training-log/services/training-log';
import { Backup, parseBackup } from '../model/backup';
import { Backups } from './backups';

class AudioStoreStub {
  readonly data = new Map<string, ArrayBuffer>();
  isFull = false;
  read = async (key: string) => this.data.get(key);
  keys = async () => [...this.data.keys()];
  delete = async (key: string) => void this.data.delete(key);
  write = async (key: string, value: ArrayBuffer) => {
    if (this.isFull) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    this.data.set(key, value);
  };
}

describe('Backups', () => {
  const assign = vi.fn();
  let audio: AudioStoreStub;

  /** Like opening the app: everything is read from storage again. */
  function startApp(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioStore, useValue: audio },
        {
          provide: DOCUMENT,
          useValue: {
            baseURI: 'https://example.com/app/',
            location: { assign },
            documentElement: { dataset: {} },
            querySelectorAll: () => [],
          },
        },
      ],
    });
  }

  async function createBackup(): Promise<Backup> {
    TestBed.tick();
    const backups = TestBed.inject(Backups);
    const result = await backups.read(await backups.create());
    if (typeof result === 'string') {
      throw new Error(result);
    }
    return result;
  }

  async function fillApp(): Promise<string> {
    TestBed.inject(Favorites).create(DEFAULT_TIMER_SETTINGS, { name: 'Sparring' });
    TestBed.inject(TrainingLog).record({
      startedAt: 1,
      source: 'timer',
      title: 'Montag',
      seconds: 600,
      rounds: 3,
      plannedRounds: 3,
    });
    const data = Uint8Array.from([1, 2, 250]).buffer;
    return (await TestBed.inject(SoundLibrary).add('Los', { data, seconds: 1 })).id;
  }

  beforeEach(() => {
    assign.mockReset();
    localStorage.clear();
    audio = new AudioStoreStub();
    startApp();
  });

  // Restores the real document before Angular's own test cleanup runs.
  afterEach(() => TestBed.resetTestingModule());

  it('brings everything back on another device', async () => {
    const soundId = await fillApp();
    const backup = await createBackup();

    localStorage.clear();
    audio = new AudioStoreStub();
    startApp();
    await TestBed.inject(Backups).restore(backup);
    expect(assign).toHaveBeenCalledWith('https://example.com/app/');

    startApp();
    expect(TestBed.inject(Favorites).all()[0].name).toBe('Sparring');
    expect(TestBed.inject(TrainingLog).entries()[0].title).toBe('Montag');
    expect(TestBed.inject(SoundLibrary).own()[0].label.de).toBe('Los');
    expect([...new Uint8Array(audio.data.get(soundId) ?? new ArrayBuffer())]).toEqual([1, 2, 250]);
    expect(TestBed.inject(RestoreNotice).take()).toBe(true);
    expect(TestBed.inject(RestoreNotice).take()).toBe(false);
  });

  it('leaves music out, and keeps it when restoring', async () => {
    const song = { id: 'music.1', name: 'Lied', seconds: 200, bytes: 3 };
    localStorage.setItem('workout-helper.music.tracks.v1', JSON.stringify([song]));
    audio.data.set(song.id, new ArrayBuffer(3));
    startApp();
    const backup = await createBackup();
    expect(Object.keys(backup.values)).not.toContain('music.tracks.v1');
    expect(backup.sounds.size).toBe(0);

    await TestBed.inject(Backups).restore(backup);
    startApp();
    expect(TestBed.inject(MusicLibrary).tracks()).toEqual([song]);
    expect(audio.data.has(song.id)).toBe(true);
  });

  it('replaces what was there, but keeps what belongs to the device', async () => {
    const backup = await createBackup();
    await fillApp();
    TestBed.tick();
    localStorage.setItem('workout-helper.install-hint-dismissed', 'true');
    localStorage.setItem('other-app', '1');
    expect(TestBed.inject(Backups).contents()).toEqual({
      favorites: 1,
      workouts: 0,
      trainings: 1,
      ownSounds: 1,
    });

    await TestBed.inject(Backups).restore(backup);
    startApp();
    expect(TestBed.inject(Backups).contents()).toMatchObject({ favorites: 0, ownSounds: 0 });
    expect(audio.data.size).toBe(0);
    expect(localStorage.getItem('workout-helper.install-hint-dismissed')).toBe('true');
    expect(localStorage.getItem('other-app')).toBe('1');
  });

  it('changes nothing when there is no space', async () => {
    await fillApp();
    const backup = await createBackup();
    const stored = JSON.stringify(localStorage);

    audio = new AudioStoreStub();
    audio.isFull = true;
    startApp();
    await expect(TestBed.inject(Backups).restore(backup)).rejects.toThrow();
    expect(JSON.stringify(localStorage)).toBe(stored);
    expect(assign).not.toHaveBeenCalled();

    audio.isFull = false;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await expect(TestBed.inject(Backups).restore(backup)).rejects.toThrow();
    setItem.mockRestore();
    expect(JSON.parse(JSON.stringify(localStorage))).toEqual(JSON.parse(stored));
    expect(audio.data.size).toBe(0);
  });

  it('recognizes other files and newer versions', () => {
    expect(parseBackup('hello')).toBe('invalid');
    expect(parseBackup('{"app":"workout-helper","v":1}')).toBe('invalid');
    expect(parseBackup('{"app":"workout-helper-backup","v":1}')).toBe('invalid');
    expect(parseBackup('{"app":"workout-helper-backup","v":2}')).toBe('newer');
  });
});
