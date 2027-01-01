import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { AppUpdate } from './app-update';

const APP_URL = 'https://example.com/app/';

function page(script: string): string {
  return `<html><body><script src="${script}" type="module"></script></body></html>`;
}

describe('AppUpdate', () => {
  const assign = vi.fn();
  const fetchStub = vi.fn();
  const serviceWorker = { isEnabled: true, checkForUpdate: vi.fn(), activateUpdate: vi.fn() };
  let update: AppUpdate;

  /** Starts the app with the given script, like a (re)load of the page. */
  function startApp(script: string, controlled = false): void {
    TestBed.resetTestingModule();
    const loaded = new DOMParser().parseFromString(page(script), 'text/html');
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: serviceWorker },
        {
          provide: DOCUMENT,
          useValue: {
            baseURI: APP_URL,
            location: { assign },
            defaultView: { navigator: { serviceWorker: { controller: controlled ? {} : null } } },
            querySelectorAll: (selector: string) => loaded.querySelectorAll(selector),
          },
        },
      ],
    });
    update = TestBed.inject(AppUpdate);
  }

  beforeEach(() => {
    localStorage.clear();
    assign.mockReset();
    fetchStub.mockReset();
    vi.stubGlobal('fetch', fetchStub);
    serviceWorker.checkForUpdate.mockReset().mockResolvedValue(false);
    serviceWorker.activateUpdate.mockReset().mockResolvedValue(true);
    startApp('main-OLD.js');
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it('tries again when a file of the new version fails to load', async () => {
    vi.useFakeTimers();
    startApp('main-OLD.js', true);
    fetchStub.mockResolvedValue(new Response(page('main-NEW.js')));
    serviceWorker.activateUpdate.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    const done = update.update();
    await vi.runAllTimersAsync();
    await done;

    expect(serviceWorker.checkForUpdate).toHaveBeenCalledTimes(3);
    expect(assign).toHaveBeenCalledWith(APP_URL);
  });

  it('keeps the running version and says so when the download keeps failing', async () => {
    vi.useFakeTimers();
    startApp('main-OLD.js', true);
    fetchStub.mockResolvedValue(new Response(page('main-NEW.js')));
    serviceWorker.activateUpdate.mockResolvedValue(false);
    const done = update.update();
    await vi.runAllTimersAsync();
    await done;

    expect(assign).not.toHaveBeenCalled();
    expect(update.status()).toBe('failed');
  });

  it('tells once after the restart whether the new version is running', async () => {
    expect(update.takeResult()).toBeUndefined();
    fetchStub.mockImplementation(async () => new Response(page('main-NEW.js')));
    await update.update();

    startApp('main-NEW.js');
    expect(update.takeResult()).toBe('updated');
    expect(update.takeResult()).toBeUndefined();

    startApp('main-OLD.js');
    await update.update();
    startApp('main-OLD.js');
    expect(update.takeResult()).toBe('failed');
  });
});
