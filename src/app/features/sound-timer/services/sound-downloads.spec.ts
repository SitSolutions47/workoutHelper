import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SoundDownloads } from './sound-downloads';

describe('SoundDownloads', () => {
  const match = vi.fn();
  const fetchStub = vi.fn();

  function create(window: object): SoundDownloads {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DOCUMENT,
          useValue: { defaultView: window, documentElement: document.documentElement },
        },
      ],
    });
    return TestBed.inject(SoundDownloads);
  }

  beforeEach(() => {
    localStorage.clear();
    match.mockReset();
    fetchStub.mockReset().mockImplementation(async () => new Response('mp3'));
  });

  afterEach(() => TestBed.resetTestingModule());

  it('only loads sounds that are missing, even if some fail', async () => {
    const stored = 'sounds/de/punches/jab.mp3';
    match.mockImplementation(async (url: string) => (url === stored ? new Response() : undefined));
    fetchStub.mockRejectedValueOnce(new TypeError('offline'));
    const serviceWorker = { controller: {} };
    await create({ caches: { match }, navigator: { serviceWorker }, fetch: fetchStub }).start();

    const urls: string[] = fetchStub.mock.calls.map(([url]) => url);
    expect(match.mock.calls.some(([url]) => url === stored)).toBe(true);
    expect(urls).not.toContain(stored);
    expect(urls).toHaveLength(match.mock.calls.length - 1);
    expect(urls[0]).toContain('/de/');
    expect(urls.some((url) => url.includes('/en/'))).toBe(true);
  });

  it('does nothing without a service worker that could store the sounds', async () => {
    await create({ navigator: {}, fetch: fetchStub }).start();
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
