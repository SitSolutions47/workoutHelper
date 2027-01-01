import { TestBed } from '@angular/core/testing';
import { PlayableSound, SoundPlayer } from './sound-player';
import { Volume } from './volume';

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
  currentTime = 5;
  gains: AudioNodeStub[] = [];
  starts: number[] = [];
  createGain = () => {
    const node = new AudioNodeStub();
    this.gains.push(node);
    return node;
  };
  createBufferSource = () =>
    Object.assign(new AudioNodeStub(), { start: (at: number) => this.starts.push(at) });
  // One second of full volume, so its own gain is 0.32.
  decodeAudioData = async () => ({
    duration: 1,
    sampleRate: 100,
    getChannelData: () => new Float32Array(100).fill(1),
  });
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

  it('plays a sequence without gaps, at the volume of its channel', async () => {
    vi.stubGlobal('fetch', async () => new Response(new ArrayBuffer(1)));
    localStorage.clear();
    TestBed.inject(Volume).setPercent('callouts', 50);
    const player = TestBed.inject(SoundPlayer);
    player.unlock();
    const other = { ...SOUND, url: 'b.mp3' };
    await player.preload([SOUND, other]);
    const context = AudioContextStub.last;
    context.gains.length = 0;

    player.playSequence([SOUND, other], 'callouts');
    player.play(SOUND, 'signals');
    expect(context.starts).toEqual([5, 6, 5]);
    expect(context.gains.map((node) => Math.round(node.gain.value * 100))).toEqual([16, 16, 32]);
  });

  it('remembers for a few seconds what was said', () => {
    vi.useFakeTimers();
    const player = TestBed.inject(SoundPlayer);
    const fallback = { kind: 'speech', text: 'Jab', locale: 'de-DE' } as const;
    player.play({ url: 'jab.mp3', fallback }, 'callouts');
    vi.advanceTimersByTime(5000);
    player.play({ ...SOUND, words: 'Stopp' }, 'callouts');
    player.speak('1 Minute', 'de-DE');
    expect(player.recentlySaid()).toEqual(['Jab', 'Stopp', '1 Minute']);
    vi.advanceTimersByTime(5000);
    expect(player.recentlySaid()).toEqual(['Stopp', '1 Minute']);
  });

  it('tells whether audio starts without a tap', async () => {
    vi.useFakeTimers();
    const player = TestBed.inject(SoundPlayer);
    expect(await player.isAudible()).toBe(false);
    player.unlock();
    expect(await player.isAudible()).toBe(true);

    AudioContextStub.last.state = 'suspended';
    AudioContextStub.last.resume.mockReturnValue(new Promise(() => undefined));
    const blocked = player.isAudible();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await blocked).toBe(false);
  });

  it('resumes interrupted audio when the app is shown again', () => {
    TestBed.inject(SoundPlayer).unlock();
    const context = AudioContextStub.last;
    context.state = 'interrupted';
    document.dispatchEvent(new Event('visibilitychange'));

    expect(context.resume).toHaveBeenCalledOnce();
  });
});
