import { TestBed } from '@angular/core/testing';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { AudioStore } from '../../../core/storage/audio-store';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../../sound-timer/model/timer-settings';
import { createBreakStep, createTimerStep } from '../../sound-timer/model/workout';
import { Favorites } from '../../sound-timer/services/favorites';
import { SoundLibrary } from '../../sound-timer/services/sound-library';
import { Workouts } from '../../sound-timer/services/workouts';
import { SharedItem, SharedPackage, UnpackResult, pack, unpack } from '../model/shared-item';
import { Sharing } from './sharing';

const settings: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  rounds: 12,
  workSeconds: 120,
  intervalSeconds: 30,
  calloutsEnabled: true,
  soundIds: ['numbers.1', 'colors.red'],
  focusIds: ['colors.red'],
  announceRounds: true,
  signals: { ...DEFAULT_TIMER_SETTINGS.signals, finish: 'signals.whistle' },
};
const timer: SharedItem = { kind: 'timer', name: 'Sparring', description: 'Hart', settings };

function packageOf(result: UnpackResult): SharedPackage {
  if (typeof result === 'string') {
    throw new Error(result);
  }
  return result;
}

describe('Sharing', () => {
  let files: Map<string, ArrayBuffer>;

  /** A fresh app on another device: nothing stored yet. */
  function switchDevice(): Sharing {
    localStorage.clear();
    files = new Map();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SoundPlayer, useValue: {} },
        {
          provide: AudioStore,
          useValue: {
            read: async (key: string) => files.get(key),
            write: async (key: string, data: ArrayBuffer) => void files.set(key, data),
          },
        },
      ],
    });
    return TestBed.inject(Sharing);
  }

  it('sends a timer as a link', async () => {
    const link = await switchDevice().createLink(timer);

    const receiver = switchDevice();
    const received = packageOf(await receiver.readLink(link));
    expect(received).toEqual({ item: timer, sounds: [] });

    expect(await receiver.add(received)).toEqual({
      name: 'Sparring',
      path: ['/'],
      soundsSaved: true,
    });
    expect(TestBed.inject(Favorites).all()[0]).toMatchObject({
      name: 'Sparring',
      description: 'Hart',
      settings,
    });
  });

  it('gives a received timer a number if its name is taken', async () => {
    const link = await switchDevice().createLink(timer);
    const receiver = switchDevice();
    const received = packageOf(await receiver.readLink(link));
    await receiver.add(received);
    expect((await receiver.add(received)).name).toBe('Sparring (2)');
    expect(
      TestBed.inject(Favorites)
        .all()
        .map(({ name }) => name),
    ).toEqual(['Sparring (2)', 'Sparring']);
  });

  it('sends a workout with own sounds as a file', async () => {
    const sender = switchDevice();
    const sound = await TestBed.inject(SoundLibrary).add('Trainer', {
      data: Uint8Array.of(1, 2, 3).buffer,
      seconds: 2,
    });
    const workout = {
      ...TestBed.inject(Workouts).create('Boxen: Mi/Do'),
      steps: [
        { ...createTimerStep('Technik', settings, sound.id), note: 'Linke Hand' },
        createBreakStep(180),
      ],
    };
    const file = await sender.createFile({ kind: 'workout', workout });
    expect(file.name).toBe('Boxen MiDo.txt');

    const receiver = switchDevice();
    const { path, soundsSaved } = await receiver.add(packageOf(await receiver.readFile(file)));

    expect(soundsSaved).toBe(true);
    const [received] = TestBed.inject(Workouts).all();
    expect(path).toEqual(['/workouts', received.id]);
    expect(received.steps.map(({ kind, title, note }) => [kind, title, note])).toEqual([
      ['timer', 'Technik', 'Linke Hand'],
      ['break', '', ''],
    ]);
    // The sound got a new id on this device and is still used by the workout.
    const [own] = TestBed.inject(SoundLibrary).own();
    expect(own.label.de).toBe('Trainer');
    expect(own.id).not.toBe(sound.id);
    expect(received.steps[0].announcement).toBe(own.id);
    expect(new Uint8Array(files.get(own.id) ?? new ArrayBuffer())).toEqual(Uint8Array.of(1, 2, 3));
    expect(new Set([received.id, ...received.steps.map(({ id }) => id)]).size).toBe(3);
  });

  it('silences own sounds that did not come along with a link', async () => {
    const withOwn: SharedItem = {
      ...timer,
      settings: {
        ...settings,
        soundIds: ['numbers.1', 'own.x'],
        focusIds: ['own.x'],
        signals: { ...settings.signals, finish: 'own.x' },
      },
    };
    const link = await switchDevice().createLink(withOwn);
    const receiver = switchDevice();
    await receiver.add(packageOf(await receiver.readLink(link)));

    const received = TestBed.inject(Favorites).all()[0].settings;
    expect(received.soundIds).toEqual(['numbers.1']);
    expect(received.focusIds).toEqual([]);
    expect(received.signals.finish).toBe('none');
  });

  it('sends a whole group of timers in their order', async () => {
    const group: SharedItem = {
      kind: 'group',
      name: 'Sparringstag',
      entries: [timer, { ...timer, name: 'Pratzen', settings: { ...settings, rounds: 3 } }],
    };
    const link = await switchDevice().createLink(group);

    const receiver = switchDevice();
    const favorites = TestBed.inject(Favorites);
    favorites.create(settings, { name: 'Vorhanden' });
    const received = packageOf(await receiver.readLink(link));
    expect(received.item).toEqual(group);
    expect(await receiver.add(received)).toEqual({
      name: 'Sparringstag',
      path: ['/'],
      soundsSaved: true,
    });

    const sections = favorites.sections();
    expect(sections.map((s) => [s.group?.name, s.items.map(({ name }) => name)])).toEqual([
      ['Sparringstag', ['Sparring', 'Pratzen']],
      [undefined, ['Vorhanden']],
    ]);
    expect(sections[0].items[1].settings.rounds).toBe(3);
  });

  it('sends a group of workouts with each own sound only once', async () => {
    const sender = switchDevice();
    const sound = await TestBed.inject(SoundLibrary).add('Trainer', {
      data: Uint8Array.of(1, 2, 3).buffer,
      seconds: 2,
    });
    const workouts = TestBed.inject(Workouts);
    const entries = ['A', 'B'].map((name) => ({
      kind: 'workout' as const,
      workout: { ...workouts.create(name), steps: [createBreakStep(60, sound.id)] },
    }));
    const file = await sender.createFile({ kind: 'group', name: 'Woche 1', entries });
    expect(file.name).toBe('Woche 1.txt');

    const receiver = switchDevice();
    const received = packageOf(await receiver.readFile(file));
    expect(received.sounds).toHaveLength(1);
    expect((await receiver.add(received)).path).toEqual(['/workouts']);

    const [section] = TestBed.inject(Workouts).sections();
    const [own] = TestBed.inject(SoundLibrary).own();
    expect(section.group?.name).toBe('Woche 1');
    expect(section.items.map(({ name }) => name)).toEqual(['A', 'B']);
    expect(section.items.map(({ steps }) => steps[0].announcement)).toEqual([own.id, own.id]);
    expect(new Set(section.items.map(({ id }) => id)).size).toBe(2);
  });

  it('only marks groups as unreadable for older versions of the app', () => {
    expect(pack({ item: timer, sounds: [] })).toMatchObject({ v: 1 });
    const group: SharedItem = { kind: 'group', name: 'G', entries: [timer] };
    expect(pack({ item: group, sounds: [] })).toMatchObject({ v: 2 });
  });

  it('keeps pyramids, circuits and partner settings, unreadable for versions without them', () => {
    const circuit: TimerSettings = {
      ...settings,
      pattern: 'circuit',
      intervalSeconds: 0,
      stations: ['Squats', ''],
      laps: 2,
      partnerMode: 'round',
      partnerRole: 'pads',
      partnerSoundIds: ['defense.slip'],
    };
    const packed = pack({ item: { ...timer, settings: circuit }, sounds: [] });

    expect(packed).toMatchObject({ v: 3 });
    const { item } = packageOf(unpack(JSON.parse(JSON.stringify(packed))));
    expect(item).toMatchObject({ kind: 'timer', settings: circuit });
  });

  it('refuses anything that is not a shared timer or workout', async () => {
    const sharing = switchDevice();

    expect(await sharing.readLink('https://example.org')).toBe('invalid');
    expect(await sharing.readLink('https://example.org/#share=zzzz')).toBe('invalid');
    expect(await sharing.readFile(new File(['hello'], 'a.txt'))).toBe('invalid');
    expect(await sharing.readFile(new File(['{"app":"other"}'], 'a.txt'))).toBe('invalid');
    expect(unpack({ app: 'workout-helper', v: 99 })).toBe('newer');
    expect(unpack({ app: 'workout-helper', v: 1, workout: { n: 'x', p: [] } })).toBe('invalid');
  });

  it('accepts a file that only contains a link', async () => {
    const sharing = switchDevice();
    const link = await sharing.createLink(timer);

    expect(await sharing.readFile(new File([link], 'a.txt'))).toEqual({ item: timer, sounds: [] });
  });
});
