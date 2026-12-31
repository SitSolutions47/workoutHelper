import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppUpdate } from './app-update';

const APP_URL = 'https://example.com/app/';

function page(script: string): string {
  return `<html><body><script src="${script}" type="module"></script></body></html>`;
}

describe('AppUpdate', () => {
  const assign = vi.fn();
  const fetchStub = vi.fn();
  let update: AppUpdate;

  beforeEach(() => {
    assign.mockReset();
    fetchStub.mockReset();
    vi.stubGlobal('fetch', fetchStub);
    const loaded = new DOMParser().parseFromString(page('main-OLD.js'), 'text/html');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DOCUMENT,
          useValue: {
            baseURI: APP_URL,
            location: { assign },
            querySelectorAll: (selector: string) => loaded.querySelectorAll(selector),
          },
        },
      ],
    });
    update = TestBed.inject(AppUpdate);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // Restores the real document before Angular's own test cleanup runs.
    TestBed.resetTestingModule();
  });

  it('loads the app again when a new version is deployed', async () => {
    fetchStub.mockResolvedValue(new Response(page('main-NEW.js')));
    await update.update();

    expect(fetchStub).toHaveBeenCalledWith(APP_URL, { cache: 'reload' });
    expect(assign).toHaveBeenCalledWith(APP_URL);
    expect(update.status()).toBe('updating');
  });

  it('stays on the page when the app is up to date', async () => {
    fetchStub.mockResolvedValue(new Response(page('main-OLD.js')));
    await update.update();

    expect(assign).not.toHaveBeenCalled();
    expect(update.status()).toBe('current');
  });

  it('reports a failed check', async () => {
    fetchStub.mockRejectedValue(new TypeError('offline'));
    await update.update();
    expect(update.status()).toBe('failed');

    fetchStub.mockResolvedValue(new Response('', { status: 500 }));
    await update.update();
    expect(update.status()).toBe('failed');
    expect(assign).not.toHaveBeenCalled();
  });
});
