import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OtherAppsAudio } from './other-apps-audio';

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/26.0 Safari/604.1';

describe('OtherAppsAudio', () => {
  const play = vi.fn();
  const clips: { onended?: () => void }[] = [];
  const blobs: Blob[] = [];

  function create(userAgent: string): OtherAppsAudio {
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: { defaultView: { navigator: { userAgent } } } }],
    });
    return TestBed.inject(OtherAppsAudio);
  }

  /** The length of each silent file, in seconds. */
  const lengths = () => blobs.map((blob) => (blob.size - 44) / 8000);

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    play.mockReset().mockResolvedValue(undefined);
    clips.length = blobs.length = 0;
    vi.stubGlobal(
      'Audio',
      class {
        play = play;
        onended?: () => void;
        constructor() {
          clips.push(this);
        }
      },
    );
    URL.createObjectURL = (blob: Blob) => `blob:${blobs.push(blob)}`;
  });

  // Restores the real document before Angular's own test cleanup runs.
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('plays one short file for sounds that follow each other', () => {
    const audio = create(ANDROID);
    audio.lowerFor(2);
    audio.lowerFor(0.5);
    expect(play).toHaveBeenCalledTimes(1);
    expect(lengths()).toEqual([3]);
    vi.advanceTimersByTime(3000);
    audio.lowerFor(2);
    expect(play).toHaveBeenCalledTimes(2);
    expect(lengths()).toEqual([3]);
  });

  it('never plays a file that would stop the other app', () => {
    const audio = create(ANDROID);
    audio.lowerFor(6);
    vi.advanceTimersByTime(4500);
    clips[0].onended?.();
    expect(lengths()).toEqual([4.5, 2.5]);
  });

  it('stays silent where that would stop the music, or when it is turned off', () => {
    create(IPHONE).lowerFor(2);
    TestBed.resetTestingModule();
    const audio = create(ANDROID);
    audio.setOn(false);
    audio.lowerFor(2);
    expect(play).not.toHaveBeenCalled();
  });
});
