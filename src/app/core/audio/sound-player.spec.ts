import { TestBed } from '@angular/core/testing';
import { PlayableSound, SoundPlayer } from './sound-player';

const SOUND: PlayableSound = { url: 'a.mp3', fallback: { kind: 'tone', tone: 'beep' } };

class AudioNodeStub {
  gain = { value: 1 };
  connect = (node: unknown) => node;
}

class AudioContextStub {
  static last: AudioContextStub;
  state = 'running';
  destination = new AudioNodeStub();
  resume = vi.fn(() => Promise.resolve());
  createGain = () => new AudioNodeStub();
  createWaveShaper = () => new AudioNodeStub();

  constructor() {
    AudioContextStub.last = this;
  }
}

describe('SoundPlayer', () => {
  beforeEach(() => vi.stubGlobal('AudioContext', AudioContextStub));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stops waiting for sound files on a stalled connection', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const player = TestBed.inject(SoundPlayer);
    player.unlock();
    const done = vi.fn();
    void player.preload([SOUND]).then(done);

    await vi.advanceTimersByTimeAsync(1000);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toHaveBeenCalled();
  });

  it('resumes interrupted audio when the app is shown again', () => {
    TestBed.inject(SoundPlayer).unlock();
    const context = AudioContextStub.last;
    context.state = 'interrupted';
    document.dispatchEvent(new Event('visibilitychange'));

    expect(context.resume).toHaveBeenCalledOnce();
  });
});
