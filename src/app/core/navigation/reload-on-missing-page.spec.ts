import { DOCUMENT, Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationError, Router } from '@angular/router';
import { reloadOnMissingPage } from './reload-on-missing-page';

const CHROME = 'Failed to fetch dynamically imported module: https://example.com/chunk.js';
const SAFARI = 'Importing a module script failed.';

describe('reloadOnMissingPage', () => {
  const assign = vi.fn();

  function handle(message: string, { navigated = true, onLine = true } = {}): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigated } },
        { provide: Location, useValue: { prepareExternalUrl: (url: string) => `/app${url}` } },
        {
          provide: DOCUMENT,
          useValue: {
            location: { assign },
            defaultView: { navigator: { onLine } },
            querySelectorAll: () => [],
          },
        },
      ],
    });
    const event = new NavigationError(1, '/settings', new TypeError(message));
    TestBed.runInInjectionContext(() => reloadOnMissingPage(event));
  }

  beforeEach(() => assign.mockReset());
  // Restores the real document before Angular's own test cleanup runs.
  afterEach(() => TestBed.resetTestingModule());

  it.each([CHROME, SAFARI])('reloads into the page: %s', (message) => {
    handle(message);
    expect(assign).toHaveBeenCalledWith('/app/settings');
  });

  it('does not reload for other errors, offline or on the first page', () => {
    handle('Something else');
    TestBed.resetTestingModule();
    handle(CHROME, { onLine: false });
    TestBed.resetTestingModule();
    handle(CHROME, { navigated: false });
    expect(assign).not.toHaveBeenCalled();
  });
});
