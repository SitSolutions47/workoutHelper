import { TestBed } from '@angular/core/testing';
import { DEFAULT_VOLUME, VOLUME_LIMITS, Volume } from './volume';

const KEY = 'workout-helper.volume';

describe('Volume', () => {
  beforeEach(() => localStorage.clear());

  it('starts at the default and stores changes', () => {
    const volume = TestBed.inject(Volume);
    expect(volume.percent()).toBe(DEFAULT_VOLUME);

    volume.setPercent(150);
    expect(volume.percent()).toBe(150);
    expect(localStorage.getItem(KEY)).toBe('150');
  });

  it('restores the stored volume within its limits', () => {
    localStorage.setItem(KEY, '900');
    expect(TestBed.inject(Volume).percent()).toBe(VOLUME_LIMITS.max);
  });

  it('ignores invalid stored values', () => {
    localStorage.setItem(KEY, '"loud"');
    expect(TestBed.inject(Volume).percent()).toBe(DEFAULT_VOLUME);
  });
});
