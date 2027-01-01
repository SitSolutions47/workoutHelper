import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../sound-timer/model/timer-settings';
import { SessionProgram } from '../sound-timer/model/session-program';
import { Favorites } from '../sound-timer/services/favorites';
import { TimerPresets } from '../sound-timer/services/timer-presets';
import { TimerSession } from '../sound-timer/services/timer-session';
import { Home } from './home';

function settings(rounds: number): TimerSettings {
  return { ...DEFAULT_TIMER_SETTINGS, rounds, soundIds: [...DEFAULT_TIMER_SETTINGS.soundIds] };
}

function titles(element: HTMLElement): string[] {
  return [...element.querySelectorAll('.entry-title')].map(
    (node) => node.textContent?.trim() ?? '',
  );
}

describe('Home', () => {
  let presets: TimerPresets;
  let favorites: Favorites;

  const startSession = vi.fn<(program: SessionProgram) => Promise<void>>();

  beforeEach(() => {
    startSession.mockReset();
    localStorage.clear();
    // Stub for the setup screen the home page navigates to.
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'timer', children: [] },
          { path: 'timer/run', children: [] },
        ]),
        { provide: TimerSession, useValue: { start: startSession } },
      ],
    });
    presets = TestBed.inject(TimerPresets);
    favorites = TestBed.inject(Favorites);
  });

  it('offers the default timer while nothing is saved', async () => {
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    expect(titles(fixture.nativeElement)).toEqual([]);
    expect(fixture.nativeElement.querySelector('.quick-title')?.textContent).toBe('3 × 3:00');
  });

  it('lists favorites and recently used timers', async () => {
    presets.recordUsage(settings(5));
    presets.recordUsage(settings(7));
    favorites.create(settings(12), { name: 'Sparring' });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    expect(titles(fixture.nativeElement)).toEqual(['Sparring', '5 × 3:00']);
    // The last one is the quick start instead.
    expect(fixture.nativeElement.querySelector('.quick-title')?.textContent).toBe('7 × 3:00');
  });

  it('shows favorites under their group, ungrouped ones last', async () => {
    const group = favorites.addGroup('Boxen');
    favorites.create(settings(4), { name: 'Technik' });
    favorites.create(settings(12), {
      name: 'Sparring',
      description: 'Harte Runden',
      groupId: group.id,
    });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const groupTitles = [...element.querySelectorAll('.group-title')].map((node) =>
      node.textContent?.trim(),
    );
    expect(groupTitles).toEqual(['Boxen', 'Ohne Gruppe']);
    expect(titles(element)).toEqual(['Sparring', 'Technik']);
    expect(element.querySelector('.entry-text')?.textContent?.trim()).toBe('Harte Runden');
  });

  it('leaves out recently used timers that are already a favorite', async () => {
    presets.recordUsage(settings(12));
    presets.recordUsage(settings(7));
    favorites.create(settings(12), { name: 'Sparring' });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    expect(titles(fixture.nativeElement)).toEqual(['Sparring']);
  });

  it('loads a timer into the draft before opening its settings', async () => {
    favorites.create(settings(12), { name: 'Sparring' });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    element.querySelector<HTMLButtonElement>('.entry-main')?.click();
    await fixture.whenStable();

    expect(presets.draft().rounds).toBe(12);
  });

  it('starts a favorite with one tap', async () => {
    favorites.create(settings(12), { name: 'Sparring' });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    element.querySelector<HTMLButtonElement>('.entry-play')?.click();
    await fixture.whenStable();

    expect(startSession).toHaveBeenCalledWith({
      kind: 'timer',
      name: 'Sparring',
      settings: settings(12),
    });
    expect(presets.history()[0].settings.rounds).toBe(12);
  });

  it('starts a new timer from the default settings', async () => {
    presets.load(settings(12));
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    [...element.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Neuer Timer'))
      ?.click();
    await fixture.whenStable();

    expect(presets.draft()).toEqual(DEFAULT_TIMER_SETTINGS);
  });
});
