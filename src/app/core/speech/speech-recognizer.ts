import { DOCUMENT, Service, inject, signal } from '@angular/core';

/** The Web Speech API recognizer, as far as it's used here; TypeScript's DOM types lack it. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

type RecognitionConstructor = new () => Recognition;

type RecognitionWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

export type RecognizerError = 'denied' | 'no-microphone' | 'unavailable';

/** Errors after which listening can't go on. */
const FATAL_ERRORS: Partial<Record<SpeechRecognitionErrorCode, RecognizerError>> = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'audio-capture': 'no-microphone',
  'language-not-supported': 'unavailable',
};

/** Errors that are part of normal operation: silence, or a session ended on purpose. */
const HARMLESS_ERRORS: ReadonlySet<SpeechRecognitionErrorCode> = new Set(['no-speech', 'aborted']);

/** Names are often only right in one of the later ones. */
const MAX_ALTERNATIVES = 5;

/** Failed sessions in a row after which the recognizer is reported as unavailable. */
const FAILURES_TO_REPORT = 3;
const MAX_RETRY_DELAY_MS = 8000;

/**
 * Listens for spoken phrases until stopped. Each session hears one phrase, which avoids the
 * duplicated results some mobile browsers produce in continuous mode. Sessions also end after
 * silence, on errors, and when the page is hidden, so they're restarted as long as listening is
 * wanted. In Chrome, recognition runs on a server and needs a network connection.
 */
@Service()
export class SpeechRecognizer {
  private readonly document = inject(DOCUMENT);
  private readonly Recognition = findRecognition(this.document.defaultView);

  private readonly _listening = signal(false);
  private readonly _error = signal<RecognizerError | undefined>(undefined);

  readonly supported = this.Recognition !== undefined;
  /** From {@link start} until {@link stop}, or until an error makes listening impossible. */
  readonly listening = this._listening.asReadonly();
  readonly error = this._error.asReadonly();

  private recognition: Recognition | undefined;
  private onPhrase: ((alternatives: string[]) => void) | undefined;
  private failures = 0;
  private sessionFailed = false;
  private restartHandle: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.document.addEventListener('visibilitychange', () => {
      if (this.recognition && this.document.visibilityState === 'visible') {
        this.scheduleRestart();
      }
    });
  }

  /**
   * Starts listening in the given BCP 47 language. `onPhrase` receives each recognized phrase as
   * a list of alternative transcripts, most likely first.
   */
  start(lang: string, onPhrase: (alternatives: string[]) => void): void {
    this.stop();
    this._error.set(undefined);
    if (!this.Recognition) {
      this._error.set('unavailable');
      return;
    }
    const recognition = new this.Recognition();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = MAX_ALTERNATIVES;
    recognition.onresult = (event) => this.handleResult(event);
    recognition.onerror = (event) => this.handleError(event.error);
    recognition.onend = () => this.scheduleRestart();
    this.recognition = recognition;
    this.onPhrase = onPhrase;
    this.failures = 0;
    this._listening.set(true);
    this.startSession();
  }

  stop(): void {
    clearTimeout(this.restartHandle);
    this._listening.set(false);
    const recognition = this.recognition;
    this.recognition = undefined;
    this.onPhrase = undefined;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    }
  }

  private startSession(): void {
    this.sessionFailed = false;
    try {
      this.recognition?.start();
    } catch {
      // Already running (InvalidStateError); it ends and restarts on its own.
    }
  }

  private handleResult(event: SpeechRecognitionEvent): void {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const alternatives = Array.from({ length: result.length }, (_, j) =>
        result[j].transcript.trim(),
      ).filter((transcript) => transcript !== '');
      if (result.isFinal && alternatives.length > 0) {
        this.failures = 0;
        this._error.set(undefined);
        this.onPhrase?.(alternatives);
      }
    }
  }

  private handleError(error: SpeechRecognitionErrorCode): void {
    const fatal = FATAL_ERRORS[error];
    if (fatal) {
      this.stop();
      this._error.set(fatal);
    } else if (!HARMLESS_ERRORS.has(error)) {
      this.sessionFailed = true;
    }
  }

  private scheduleRestart(): void {
    if (!this.recognition) {
      return;
    }
    if (this.sessionFailed) {
      this.sessionFailed = false;
      this.failures++;
      if (this.failures >= FAILURES_TO_REPORT) {
        this._error.set('unavailable');
      }
    }
    clearTimeout(this.restartHandle);
    // A hidden page can't listen; the visibility listener restarts once it's shown again.
    if (this.document.visibilityState === 'hidden') {
      return;
    }
    // Back off while the service fails (e.g. offline), instead of retrying in a tight loop.
    const delay = this.failures === 0 ? 0 : Math.min(500 * 2 ** this.failures, MAX_RETRY_DELAY_MS);
    this.restartHandle = setTimeout(() => this.startSession(), delay);
  }
}

function findRecognition(window: RecognitionWindow | null): RecognitionConstructor | undefined {
  return window?.SpeechRecognition ?? window?.webkitSpeechRecognition;
}
