import { TestBed } from '@angular/core/testing';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../model/timer-settings';
import { Favorites } from './favorites';

const settings = (rounds: number): TimerSettings => ({ ...DEFAULT_TIMER_SETTINGS, rounds });

describe('Favorites', () => {
  let favorites: Favorites;

  function restart(): Favorites {
    TestBed.resetTestingModule();
    return TestBed.inject(Favorites);
  }

  /** The names by group, e.g. `Boxen: A, B`; ungrouped ones start with `-`. */
  const overview = () =>
    favorites
      .sections()
      .map(({ group, items }) => `${group?.name ?? '-'}: ${items.map(({ name }) => name)}`);

  beforeEach(() => {
    localStorage.clear();
    favorites = restart();
  });

  it('adds, removes and restores favorites at their original position', () => {
    const sparring = favorites.create(settings(12), { name: 'Sparring' });
    favorites.create(settings(4), { name: 'Technik' });

    const index = favorites.remove(sparring.id);
    expect(index).toBe(1);
    expect(overview()).toEqual(['-: Technik']);

    favorites.add(sparring, index);
    expect(overview()).toEqual(['-: Technik,Sparring']);
    expect(favorites.remove('missing')).toBe(-1);
  });

  it('saves changed settings and can undo it', () => {
    const sparring = favorites.create(settings(12), { name: 'Sparring', description: 'Mi' });
    const undo = favorites.saveSettings(sparring, settings(6));
    expect(favorites.find(sparring.id)).toEqual({ ...sparring, settings: settings(6) });
    expect(favorites.findBySettings(settings(6))?.name).toBe('Sparring');
    expect(favorites.findBySettings(settings(12))).toBeUndefined();

    undo();
    expect(favorites.find(sparring.id)).toEqual(sparring);
  });

  it('changes the name without touching the settings', () => {
    const { id } = favorites.create(settings(12), { name: 'Sparring' });
    favorites.update(id, { name: 'Technik', description: 'Locker' });

    expect(favorites.find(id)).toMatchObject({
      name: 'Technik',
      description: 'Locker',
      settings: settings(12),
    });
  });

  it('puts a copy behind the original and in the same group', () => {
    const { id: groupId } = favorites.addGroup('Boxen');
    favorites.create(settings(3), { name: 'B', groupId });
    const a = favorites.create(settings(12), { name: 'A', groupId });
    const copy = favorites.duplicate(a, () => ' (Kopie)');

    expect(overview()).toEqual(['Boxen: A,A (Kopie),B']);
    expect(copy.id).not.toBe(a.id);
    expect(copy.settings).toEqual(a.settings);
    expect(copy.settings.soundIds).not.toBe(a.settings.soundIds);
  });

  describe('names', () => {
    const names = () => favorites.all().map(({ name }) => name);

    it('are only taken by others', () => {
      const { id } = favorites.create(settings(12), { name: 'Sparring' });
      expect(favorites.isNameTaken(' sparring ')).toBe(true);
      expect(favorites.isNameTaken('Sparring', id)).toBe(false);
      expect(favorites.isNameTaken('Sparring lang')).toBe(false);
    });

    it('get a number when a favorite comes without asking', () => {
      const sparring = favorites.create(settings(12), { name: 'Sparring' });
      expect(favorites.create(settings(6), { name: 'Sparring' }).name).toBe('Sparring (2)');

      // Deleted, its name used again, and then restored.
      const index = favorites.remove(sparring.id);
      favorites.create(settings(3), { name: 'Sparring' });
      favorites.add(sparring, index);
      expect(new Set(names()).size).toBe(3);
    });

    it('of copies stay different, also when they are long', () => {
      const suffix = (number: number) => (number === 1 ? ' (Kopie)' : ` (Kopie ${number})`);
      const long = favorites.create(settings(12), { name: 'x'.repeat(40) });
      favorites.duplicate(long, suffix);
      favorites.duplicate(long, suffix);
      expect(names()).toEqual([
        'x'.repeat(40),
        `${'x'.repeat(30)} (Kopie 2)`,
        `${'x'.repeat(32)} (Kopie)`,
      ]);
    });

    it('that were the same in older data become different, the oldest keeps its name', () => {
      const entry = (id: string, name: string) => ({
        id,
        name,
        description: id,
        settings: settings(3),
      });
      localStorage.setItem(
        'workout-helper.sound-timer.favorites.v1',
        JSON.stringify([entry('c', 'Sack'), entry('b', 'Pratzen'), entry('a', 'sack')]),
      );
      favorites = restart();
      expect(favorites.all().map(({ id, name }) => `${id} ${name}`)).toEqual([
        'c Sack (2)',
        'b Pratzen',
        'a sack',
      ]);
    });
  });

  it('moves favorites within and between groups', () => {
    const boxing = favorites.addGroup('Boxen');
    const strength = favorites.addGroup('Kraft');
    const [c, b, a] = ['C', 'B', 'A'].map((name) => favorites.create(settings(3), { name }));
    expect(overview()).toEqual(['Boxen: ', 'Kraft: ', '-: A,B,C']);

    favorites.move(a.id, undefined, 1);
    expect(overview()).toEqual(['Boxen: ', 'Kraft: ', '-: B,A,C']);

    favorites.move(b.id, boxing.id);
    favorites.move(c.id, boxing.id, 0);
    expect(overview()).toEqual(['Boxen: C,B', 'Kraft: ', '-: A']);

    favorites.move(a.id, boxing.id, 1);
    expect(overview()).toEqual(['Boxen: C,A,B', 'Kraft: ']);

    favorites.move(a.id, strength.id);
    favorites.moveGroup(1, 0);
    expect(overview()).toEqual(['Kraft: A', 'Boxen: C,B']);

    favorites.move(c.id, undefined);
    expect(overview()).toEqual(['Kraft: A', 'Boxen: B', '-: C']);
  });

  it('keeps the favorites of a deleted group and regroups them on undo', () => {
    const boxing = favorites.addGroup('Boxen');
    const strength = favorites.addGroup('Kraft');
    favorites.create(settings(12), { name: 'Sparring', groupId: boxing.id });
    favorites.create(settings(5), { name: 'Kniebeugen', groupId: strength.id });

    const removed = favorites.removeGroup(boxing.id)!;
    expect(overview()).toEqual(['Kraft: Kniebeugen', '-: Sparring']);

    favorites.restoreGroup(removed);
    expect(overview()).toEqual(['Boxen: Sparring', 'Kraft: Kniebeugen']);
  });

  it('keeps everything after a restart', () => {
    const { id: groupId } = favorites.addGroup('Boxen');
    favorites.create(settings(6), { name: 'Pratzen', description: 'Hart', groupId });
    favorites.renameGroup(groupId, 'Kickboxen');
    TestBed.tick();

    favorites = restart();
    expect(overview()).toEqual(['Kickboxen: Pratzen']);
    expect(favorites.all()[0]).toMatchObject({ description: 'Hart', settings: settings(6) });
  });

  it('reads favorites saved before descriptions and groups existed, and ignores damaged ones', () => {
    const key = 'workout-helper.sound-timer.favorites.v1';
    localStorage.setItem(
      key,
      JSON.stringify([{ id: 'a', name: 'Sparring', settings: DEFAULT_TIMER_SETTINGS }, { id: 1 }]),
    );
    expect(restart().all()).toEqual([
      {
        id: 'a',
        name: 'Sparring',
        description: '',
        groupId: undefined,
        settings: DEFAULT_TIMER_SETTINGS,
      },
    ]);

    localStorage.setItem(key, 'not json');
    expect(restart().all()).toEqual([]);
  });
});
