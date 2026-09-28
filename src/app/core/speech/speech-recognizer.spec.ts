import { TestBed } from '@angular/core/testing';
import { SpeechRecognizer } from './speech-recognizer';

/** Stands in for the browser's recognizer; the test plays the part of the speech service. */
class FakeRecognition {
  static instances: FakeRecognition[] = [];

  lang = '';
  continuous = true;
  interimResults = true;
  maxAlternatives = 1;
  onresult: ((event: SpeechRecognitionEvent) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null = null;
  onend: (() => void) | null = null;
  starts = 0;
  aborted = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start(): void {
    this.starts++;
  }

  abort(): void {
    this.aborted = true;
  }

  /** One phrase with its alternative transcripts, then the session ends. */
  hear(...transcripts: string[]): void {
    const result = Object.assign(
      transcripts.map((transcript) => ({ transcript, confidence: 0.9 })),
      { isFinal: true },
    );
    this.onresult?.({ resultIndex: 0, results: [result] } as unknown as SpeechRecognitionEvent);
    this.onend?.();
  }

  fail(error: SpeechRecognitionErrorCode): void {
    this.onerror?.({ error } as SpeechRecognitionErrorEvent);
    this.onend?.();
  }
}

describe('SpeechRecognizer', () => {
  let recognizer: SpeechRecognizer;
  let phrases: string[][];

  const recognition = () => FakeRecognition.instances[0];

  beforeEach(() => {
    vi.useFakeTimers();
    FakeRecognition.instances = [];
    Object.assign(window, { SpeechRecognition: FakeRecognition });
    phrases = [];
    recognizer = TestBed.inject(SpeechRecognizer);
  });

  afterEach(() => {
    recognizer.stop();
    Reflect.deleteProperty(window, 'SpeechRecognition');
    vi.useRealTimers();
  });

  function start(): void {
    recognizer.start('de-DE', (alternatives) => phrases.push(alternatives));
  }

  it('listens for one phrase per session in the given language', () => {
    start();

    expect(recognizer.supported).toBe(true);
    expect(recognizer.listening()).toBe(true);
    expect(recognition().lang).toBe('de-DE');
    expect(recognition().continuous).toBe(false);
    expect(recognition().starts).toBe(1);
  });

  it('passes on the alternatives of each phrase and keeps listening', () => {
    start();
    recognition().hear(' neue Runde ', 'neue Runden');
    vi.advanceTimersByTime(0);
    recognition().hear('Pause');
    vi.advanceTimersByTime(0);

    expect(phrases).toEqual([['neue Runde', 'neue Runden'], ['Pause']]);
    expect(recognition().starts).toBe(3);
  });

  it('keeps listening through silence', () => {
    start();
    recognition().fail('no-speech');
    vi.advanceTimersByTime(0);

    expect(recognizer.listening()).toBe(true);
    expect(recognizer.error()).toBeUndefined();
    expect(recognition().starts).toBe(2);
  });

  it('stops for good when the microphone is denied', () => {
    start();
    const denied = recognition();
    denied.fail('not-allowed');
    vi.advanceTimersByTime(10_000);

    expect(recognizer.listening()).toBe(false);
    expect(recognizer.error()).toBe('denied');
    expect(denied.starts).toBe(1);
  });

  it('backs off and reports the service as unavailable while it keeps failing', () => {
    start();
    recognition().fail('network');
    vi.advanceTimersByTime(999);
    expect(recognition().starts).toBe(1);
    vi.advanceTimersByTime(1);
    expect(recognition().starts).toBe(2);

    recognition().fail('network');
    vi.advanceTimersByTime(2000);
    recognition().fail('network');

    expect(recognizer.error()).toBe('unavailable');
    expect(recognizer.listening()).toBe(true);
  });

  it('stops restarting once stopped', () => {
    start();
    const stopped = recognition();
    recognizer.stop();
    vi.advanceTimersByTime(10_000);

    expect(stopped.aborted).toBe(true);
    expect(stopped.starts).toBe(1);
    expect(recognizer.listening()).toBe(false);
  });
});

describe('SpeechRecognizer without browser support', () => {
  it('reports the recognizer as unavailable', () => {
    const recognizer = TestBed.inject(SpeechRecognizer);
    recognizer.start('de-DE', () => undefined);

    expect(recognizer.supported).toBe(false);
    expect(recognizer.listening()).toBe(false);
    expect(recognizer.error()).toBe('unavailable');
  });
});
