import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DEFAULT_TIMER_SETTINGS } from '../model/timer-settings';
import { Favorites } from '../services/favorites';
import { OrderPage } from './order-page';

describe('OrderPage', () => {
  let favorites: Favorites;
  let element: HTMLElement;
  let settle: () => Promise<unknown>;

  const overview = () =>
    [...element.querySelectorAll('section')].map(
      (section) =>
        `${section.getAttribute('aria-label')}: ${[...section.querySelectorAll('.name')].map((name) => name.textContent)}`,
    );

  async function click(label: string): Promise<void> {
    element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
    await settle();
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    favorites = TestBed.inject(Favorites);
    const { id: groupId } = favorites.addGroup('Boxen');
    favorites.addGroup('Kraft');
    for (const name of ['B', 'A']) {
      favorites.create(DEFAULT_TIMER_SETTINGS, { name, groupId });
    }
    const fixture = TestBed.createComponent(OrderPage);
    fixture.componentRef.setInput('kind', 'timers');
    element = document.body.appendChild(fixture.nativeElement);
    settle = () => fixture.whenStable();
    await settle();
  });

  afterEach(() => element.remove());

  it('moves an entry through its group and into the next one', async () => {
    expect(overview()).toEqual(['Boxen: A,B', 'Kraft: ', 'Ohne Gruppe: ']);

    await click('A nach unten');
    expect(overview()).toEqual(['Boxen: B,A', 'Kraft: ', 'Ohne Gruppe: ']);

    await click('A nach unten');
    await click('A nach unten');
    expect(overview()).toEqual(['Boxen: B', 'Kraft: ', 'Ohne Gruppe: A']);
    expect(element.querySelector('[role=status]')?.textContent).toBe(
      'A ist jetzt an Position 1 von 1 in Ohne Gruppe',
    );
    // That was the last position, so the focus is on the other button.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('A nach oben');

    await click('A nach oben');
    await click('A nach oben');
    expect(overview()).toEqual(['Boxen: B,A', 'Kraft: ', 'Ohne Gruppe: ']);
  });

  it('moves groups with everything in them', async () => {
    await click('Kraft nach oben');

    expect(overview()).toEqual(['Kraft: ', 'Boxen: A,B', 'Ohne Gruppe: ']);
    expect(favorites.groups().map(({ name }) => name)).toEqual(['Kraft', 'Boxen']);
  });
});
