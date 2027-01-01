import { TestBed } from '@angular/core/testing';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { AudioStore } from '../../../core/storage/audio-store';
import { DEFAULT_TIMER_SETTINGS } from '../model/timer-settings';
import { createBreakStep } from '../model/workout';
import { OWN_SOUND_LIMITS, SoundLibrary } from './sound-library';
import { Favorites } from './favorites';
import { TimerPresets } from './timer-presets';
import { Workouts } from './workouts';

/** jsdom has no IndexedDB. */
class AudioStoreStub {
  readonly files = new Map<string, ArrayBuffer>();
  isFull = false;

  async read(key: string): Promise<ArrayBuffer | undefined> {
    return this.files.get(key);
  }
  async write(key: string, data: ArrayBuffer): Promise<void> {
    if (this.isFull) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    this.files.set(key, data);
  }
  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }
}

const clip = { data: new ArrayBuffer(4), seconds: 1.5 };

describe('SoundLibrary', () => {
  let store: AudioStoreStub;

  function createLibrary(): SoundLibrary {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioStore, useValue: store },
        { provide: SoundPlayer, useValue: {} },
      ],
    });
    return TestBed.inject(SoundLibrary);
  }

  beforeEach(() => {
    localStorage.clear();
    store = new AudioStoreStub();
  });

  it('adds own sounds that can be found, played and renamed', async () => {
    const library = createLibrary();
    const sound = await library.add('Trainer', clip);

    expect(library.find(sound.id)).toEqual(sound);
    expect(library.label(sound)).toBe('Trainer');
    expect(await library.playable(sound.id)?.load?.()).toBe(clip.data);

    library.rename(sound.id, 'Coach'.repeat(20));
    expect(library.own()[0].label.de).toHaveLength(OWN_SOUND_LIMITS.name);
  });

  it('still has them after a restart', async () => {
    const sound = await createLibrary().add('Trainer', clip);
    TestBed.tick();

    expect(createLibrary().find(sound.id)).toEqual(sound);
  });

  it('lists nothing that could not be stored', async () => {
    const library = createLibrary();
    store.isFull = true;

    await expect(library.add('Trainer', clip)).rejects.toThrow();
    expect(library.own()).toEqual([]);
  });

  it('takes a deleted sound out of timers and workouts', async () => {
    const library = createLibrary();
    const sound = await library.add('Trainer', clip);
    const presets = TestBed.inject(TimerPresets);
    const workouts = TestBed.inject(Workouts);
    const favorites = TestBed.inject(Favorites);
    favorites.create({ ...DEFAULT_TIMER_SETTINGS, soundIds: [sound.id] }, { name: 'Sparring' });
    const workout = workouts.create('Boxen');
    workouts.update(workout.id, { steps: [createBreakStep(60, sound.id)] });

    await library.remove(sound.id);

    expect(library.own()).toEqual([]);
    expect(store.files.size).toBe(0);
    expect(favorites.all()[0].settings.soundIds).toEqual([]);
    expect(workouts.find(workout.id)?.steps[0].announcement).toBe('none');
  });
});
