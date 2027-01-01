import {
  ANNOUNCEMENT_SOUND_GROUPS,
  CALLOUT_SOUNDS,
  SOUNDS_BY_ID,
  isAnnouncementId,
  isSignalId,
  ownSound,
  sortCalloutIds,
} from './sound-catalog';
import { breakAnnouncement } from '../model/workout';

describe('sound catalog', () => {
  it('has unique ids and labels in both languages', () => {
    const sounds = [...CALLOUT_SOUNDS, ...ANNOUNCEMENT_SOUND_GROUPS.flatMap((g) => g.sounds)];
    for (const sound of sounds) {
      expect(SOUNDS_BY_ID.get(sound.id)?.id).toBe(sound.id);
      expect(sound.label.de).not.toBe('');
      expect(sound.label.en).not.toBe('');
    }
    expect(new Set(CALLOUT_SOUNDS.map((sound) => sound.id)).size).toBe(CALLOUT_SOUNDS.length);
  });

  it('has a recording for every announced break length', () => {
    for (const seconds of [30, 60, 90, 120, 180, 300, 600, 45]) {
      expect(SOUNDS_BY_ID.has(breakAnnouncement(seconds))).toBe(true);
    }
  });

  it('accepts own sounds everywhere and keeps them last', () => {
    const own = ownSound('abc', 'Trainer', 2);

    expect(isSignalId(own.id)).toBe(true);
    expect(isAnnouncementId(own.id)).toBe(true);
    expect(sortCalloutIds([own.id, 'colors.red', 'unknown', 'numbers.1'])).toEqual([
      'numbers.1',
      'colors.red',
      own.id,
    ]);
  });
});
