import { TestBed } from '@angular/core/testing';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../model/timer-settings';
import { HISTORY_LIMIT, TimerPresets } from './timer-presets';

function settings(rounds: number): TimerSettings {
  return { ...DEFAULT_TIMER_SETTINGS, rounds, soundIds: [...DEFAULT_TIMER_SETTINGS.soundIds] };
}

describe('TimerPresets', () => {
  let presets: TimerPresets;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    presets = TestBed.inject(TimerPresets);
  });

  it('starts from the default settings', () => {
    expect(presets.draft()).toEqual(DEFAULT_TIMER_SETTINGS);
    expect(presets.history()).toEqual([]);
  });

  it('remembers across a restart which favorite the draft comes from', () => {
    presets.load(settings(3), 'favorite');
    TestBed.tick();
    TestBed.resetTestingModule();
    presets = TestBed.inject(TimerPresets);
    expect(presets.draftFavoriteId()).toBe('favorite');

    presets.load(settings(5));
    expect(presets.draftFavoriteId()).toBeUndefined();
    presets.linkDraft('new');
    expect(presets.draftFavoriteId()).toBe('new');
  });

  it('records used settings newest first', () => {
    presets.recordUsage(settings(3));
    presets.recordUsage(settings(5));

    expect(presets.history().map((entry) => entry.settings.rounds)).toEqual([5, 3]);
  });

  it('moves a repeated configuration back to the top instead of duplicating it', () => {
    presets.recordUsage(settings(3));
    presets.recordUsage(settings(5));
    presets.recordUsage(settings(3));

    expect(presets.history().map((entry) => entry.settings.rounds)).toEqual([3, 5]);
  });

  it(`keeps at most ${HISTORY_LIMIT} entries`, () => {
    for (let rounds = 1; rounds <= HISTORY_LIMIT + 4; rounds++) {
      presets.recordUsage(settings(rounds));
    }

    expect(presets.history()).toHaveLength(HISTORY_LIMIT);
    expect(presets.history()[0].settings.rounds).toBe(HISTORY_LIMIT + 4);
  });

  it('removes an entry from the history and puts it back', () => {
    presets.recordUsage(settings(3));
    presets.recordUsage(settings(5));
    const before = presets.history();

    const undo = presets.removeFromHistory(before[1].id);
    expect(presets.history()).toEqual([before[0]]);

    undo();
    expect(presets.history()).toEqual(before);
  });

  it('copies loaded settings so later edits do not change the preset', () => {
    const favorite = settings(7);
    presets.load(favorite);
    presets.draft().soundIds.push('colors.red');

    expect(favorite.soundIds).toEqual(DEFAULT_TIMER_SETTINGS.soundIds);
  });

  it('restores the draft and history from storage', () => {
    presets.load(settings(9));
    presets.recordUsage(settings(9));
    // Persisting runs in effects, which only flush on a tick.
    TestBed.tick();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const restored = TestBed.inject(TimerPresets);

    expect(restored.draft().rounds).toBe(9);
    expect(restored.history()).toHaveLength(1);
  });

  it('ignores corrupted stored data', () => {
    localStorage.setItem('workout-helper.sound-timer.history.v1', '{"not":"an array"}');
    localStorage.setItem('workout-helper.sound-timer.draft.v1', '{"rounds":"many"}');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const restored = TestBed.inject(TimerPresets);

    expect(restored.history()).toEqual([]);
    expect(restored.draft()).toEqual(DEFAULT_TIMER_SETTINGS);
  });
});
