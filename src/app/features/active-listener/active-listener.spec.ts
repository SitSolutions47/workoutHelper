import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SoundPlayer } from '../../core/audio/sound-player';
import { RecognizerError, SpeechRecognizer } from '../../core/speech/speech-recognizer';
import { ScreenWakeLock } from '../../core/wake-lock/screen-wake-lock';
import { ActiveListener } from './active-listener';

class RecognizerStub {
  supported = true;
  readonly listening = signal(false);
  readonly error = signal<RecognizerError | undefined>(undefined);
  lang = '';
  private onPhrase: ((alternatives: string[]) => void) | undefined;

  start(lang: string, onPhrase: (alternatives: string[]) => void): void {
    this.lang = lang;
    this.onPhrase = onPhrase;
    this.listening.set(true);
  }

  stop(): void {
    this.onPhrase = undefined;
    this.listening.set(false);
  }

  hear(...alternatives: string[]): void {
    this.onPhrase?.(alternatives);
  }
}

class SoundPlayerStub {
  readonly spoken: string[] = [];
  unlock(): void {}
  async preload(): Promise<void> {}
  play(): void {}
  speak(text: string): void {
    this.spoken.push(text);
  }
}

class WakeLockStub {
  active = false;
  async request(): Promise<void> {
    this.active = true;
  }
  async release(): Promise<void> {
    this.active = false;
  }
}

describe('ActiveListener', () => {
  let recognizer: RecognizerStub;
  let player: SoundPlayerStub;
  let wakeLock: WakeLockStub;
  let fixture: ComponentFixture<ActiveListener>;
  let element: HTMLElement;

  const text = (selector: string) => element.querySelector(selector)?.textContent?.trim();

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(ActiveListener);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function hear(...alternatives: string[]): Promise<void> {
    recognizer.hear(...alternatives);
    await fixture.whenStable();
  }

  async function startListening(): Promise<void> {
    element.querySelector<HTMLButtonElement>('.listen-button')?.click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    recognizer = new RecognizerStub();
    player = new SoundPlayerStub();
    wakeLock = new WakeLockStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SpeechRecognizer, useValue: recognizer },
        { provide: SoundPlayer, useValue: player },
        { provide: ScreenWakeLock, useValue: wakeLock },
      ],
    });
  });

  it('listens in the app language and keeps the screen on meanwhile', async () => {
    await create();
    expect(text('.clock')).toBe('0:00');

    await startListening();
    expect(recognizer.lang).toBe('de-DE');
    expect(wakeLock.active).toBe(true);
    expect(text('.listen-button')).toBe('Zuhören beenden');

    await startListening();
    expect(recognizer.listening()).toBe(false);
    expect(wakeLock.active).toBe(false);
  });

  it('starts a timer on command and confirms what it heard', async () => {
    await create();
    await startListening();
    await hear('Timer 3 Minuten');

    expect(text('.clock')).toBe('3:00');
    expect(text('.clock-label')).toBe('Timer · Runde 1');
    expect(text('.heard')).toBe('„Timer 3 Minuten“');
    expect(text('.feedback-message')).toBe('Timer: 3 Minuten');
  });

  it('repeats a timer with breaks and switches as understood', async () => {
    await create();
    await startListening();
    await hear('Timer 3 Minuten, 1 Minute Pause, mit 30er Wechsel');

    expect(text('.feedback-message')).toBe(
      'Timer: 3 Minuten, Pause 1 Minute, Wechsel alle 30 Sekunden',
    );
    expect(text('.clock-program')).toBe('Runde 3:00 · Pause 1:00 · Wechsel alle 0:30');
    expect(text('.clock-detail')).toBe('Intervall 1 von 6 · Wechsel in 0:30');
    expect(element.querySelectorAll('.progress-mark').length).toBe(5);
  });

  it('adds switches to the running timer', async () => {
    await create();
    await startListening();
    await hear('Timer 2 Minuten');
    await hear('mit 30er Wechsel');

    expect(text('.feedback-message')).toBe('Wechsel alle 30 Sekunden');
    expect(text('.clock-program')).toBe('Runde 2:00 · Wechsel alle 0:30');
  });

  it('uses the first alternative that reads as a command', async () => {
    await create();
    await startListening();
    await hear('Topf Uhr Staaten', 'Stoppuhr starten');

    expect(text('.clock-label')).toBe('Stoppuhr · Runde 1');
    expect(text('.heard')).toBe('„Stoppuhr starten“');
  });

  it('says so when it did not understand', async () => {
    await create();
    await startListening();
    await hear('Hallo');

    expect(text('.clock-label')).toBe('Bereit');
    expect(text('.feedback-message')).toBe('Nicht verstanden.');
  });

  it('asks for a length when the first timer has none', async () => {
    await create();
    await startListening();
    await hear('Timer starten');

    expect(text('.feedback-message')).toBe('Sag dazu eine Dauer, z. B. „Timer 3 Minuten“.');
  });

  it('pauses by voice and resumes with the on-screen button', async () => {
    await create();
    await startListening();
    await hear('Stoppuhr starten');
    await hear('Pause');

    expect(text('.clock-detail')).toBe('Angehalten');
    const pauseButton = element.querySelector<HTMLButtonElement>('.controls .button');
    expect(pauseButton?.textContent?.trim()).toBe('Weiter');

    pauseButton?.click();
    await fixture.whenStable();
    expect(text('.clock-detail')).toBe('');
    expect(text('.feedback-message')).toBe('Weiter geht’s');
  });

  it('lists stopwatch rounds', async () => {
    await create();
    await startListening();
    await hear('Stoppuhr starten');
    await hear('neue Runde');

    expect(text('.clock-label')).toBe('Stoppuhr · Runde 2');
    expect(element.querySelectorAll('.lap').length).toBe(1);
  });

  it('speaks the time without words that could be heard as a command', async () => {
    await create();
    await startListening();
    await hear('Timer 90 Sekunden');
    await hear('Zeit');

    expect(player.spoken).toEqual(['1 Minute 30 Sekunden']);
  });

  it('ignores hearing its own spoken time', async () => {
    await create();
    await startListening();
    await hear('Timer 90 Sekunden');
    await hear('Zeit');
    await hear('eine Minute 30 Sekunden');

    expect(text('.heard')).toBe('„Zeit“');
    expect(text('.feedback-message')).toBe('1 Minute 30 Sekunden');
  });

  it('explains when speech recognition is not supported', async () => {
    recognizer.supported = false;
    await create();

    expect(element.querySelector('.listen-button')).toBeNull();
    expect(text('.listen .error-text')).toContain('keine Spracherkennung');
  });

  it('stops listening when leaving the page', async () => {
    await create();
    await startListening();
    fixture.destroy();

    expect(recognizer.listening()).toBe(false);
  });
});
