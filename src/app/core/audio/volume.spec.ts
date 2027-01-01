import { TestBed } from '@angular/core/testing';
import { DEFAULT_VOLUME, VOLUME_LIMITS, Volume } from './volume';

const KEY = 'workout-helper.volume.callouts';
const SHARED_KEY = 'workout-helper.volume';

describe('Volume', () => {
  beforeEach(() => localStorage.clear());

  it('starts at the default and stores each volume separately', () => {
    const volume = TestBed.inject(Volume);
    expect(volume.percent('callouts')).toBe(DEFAULT_VOLUME);

    volume.setPercent('callouts', 150);
    expect(volume.percent('callouts')).toBe(150);
    expect(volume.percent('signals')).toBe(DEFAULT_VOLUME);
    expect(localStorage.getItem(KEY)).toBe('150');
  });

  it('takes over the volume from when there was only one', () => {
    localStorage.setItem(SHARED_KEY, '170');
    localStorage.setItem(KEY, '60');
    const volume = TestBed.inject(Volume);
    expect(volume.percent('callouts')).toBe(60);
    expect(volume.percent('signals')).toBe(170);
  });

  it('restores the stored volume within its limits', () => {
    localStorage.setItem(KEY, '900');
    expect(TestBed.inject(Volume).percent('callouts')).toBe(VOLUME_LIMITS.max);
  });

  it('ignores invalid stored values', () => {
    localStorage.setItem(KEY, '"loud"');
    expect(TestBed.inject(Volume).percent('callouts')).toBe(DEFAULT_VOLUME);
  });
});
