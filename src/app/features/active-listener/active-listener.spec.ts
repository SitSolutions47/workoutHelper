import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SoundPlayer } from '../../core/audio/sound-player';
import { Volume } from '../../core/audio/volume';
import { RecognizerError, SpeechRecognizer } from '../../core/speech/speech-recognizer';
import { ScreenWakeLock } from '../../core/wake-lock/screen-wake-lock';
import { DEFAULT_TIMER_SETTINGS } from '../sound-timer/model/timer-settings';
import { Favorites } from '../sound-timer/services/favorites';
import { TimerSession } from '../sound-timer/services/timer-session';
import { WorkoutRecorder } from '../workout-log/services/workout-recorder';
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
  playSequence(): void {}
  silence(): void {}
  speak(text: string): void {
    this.spoken.push(text);
  }
  recentlySaid(): string[] {
    return this.spoken;
  }
}

class WakeLockStub {
  private readonly owners = new Set<object>();
  get active(): boolean {
    return this.owners.size > 0;
  }
  async request(owner: object): Promise<void> {
    this.owners.add(owner);
  }
  async release(owner: object): Promise<void> {
    this.owners.delete(owner);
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
    expect(text('app-listen-card .error-text')).toContain('keine Spracherkennung');
  });

  it('stops listening when leaving the page', async () => {
    await create();
    await startListening();
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(recognizer.listening()).toBe(false);
  });

  it('starts saved timers and workouts by name', async () => {
    const favorites = TestBed.inject(Favorites);
    favorites.create({ ...DEFAULT_TIMER_SETTINGS, rounds: 7 }, { name: 'Sparring' });
    const session = TestBed.inject(TimerSession);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await create();
    expect(text('.names')).toContain('Sparring');
    expect(text('.names')).toContain('Tabata');

    await startListening();
    await hear('Starte Sparring');
    expect(text('.feedback-message')).toBe('„Sparring“ gestartet');
    expect(session.program()).toMatchObject({ kind: 'timer', name: 'Sparring' });
    expect(navigate).toHaveBeenCalledWith('/timer/run');

    await hear('Starte Workout Tabata');
    expect(session.program()).toMatchObject({ kind: 'workout', workout: { name: 'Tabata' } });
    session.stop();
  });

  it('starts logging a workout, unless the clock has the word', async () => {
    const recorder = TestBed.inject(WorkoutRecorder);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await create();
    await startListening();
    await hear('Timer 3 Minuten');
    await hear('Training starten');
    await hear('Pause');
    await hear('Training starten');
    expect(text('.clock-label')).toBe('Timer · Runde 1');
    expect(recorder.active()).toBeUndefined();
    expect(navigate).not.toHaveBeenCalled();

    await hear('Beenden');
    await hear('Workout starten');
    expect(recorder.active()).toBeDefined();
    expect(navigate).toHaveBeenCalledWith('/listen/log', { replaceUrl: true });
  });

  it('asks back when a name is unknown or fits several', async () => {
    const favorites = TestBed.inject(Favorites);
    favorites.create(DEFAULT_TIMER_SETTINGS, { name: 'Sparring Freitag' });
    favorites.create(DEFAULT_TIMER_SETTINGS, { name: 'Sparring Montag' });
    await create();
    await startListening();
    await hear('Starte Sparring');
    expect(text('.feedback-message')).toBe(
      'Mehrere passen: Sparring Montag, Sparring Freitag. Sag den ganzen Namen.',
    );
    await hear('Starte Yoga');
    expect(text('.feedback-message')).toBe('Kein Timer oder Workout namens „Yoga“ gefunden.');
  });

  it('counts a set number of rounds', async () => {
    await create();
    await startListening();
    await hear('6 Runden 3 Minuten, 1 Minute Pause');

    expect(text('.feedback-message')).toBe('Timer: 6 × 3 Minuten, Pause 1 Minute');
    expect(text('.clock-label')).toBe('Timer · Runde 1 von 6');
    expect(text('.clock-program')).toBe('6 × 3:00 · Pause 1:00');

    await hear('Gesamtzeit');
    await hear('Welche Runde');
    expect(player.spoken).toEqual(['23 Minuten', 'Runde 1 von 6']);
  });

  it('changes the volume of everything', async () => {
    await create();
    await startListening();
    await hear('lauter');
    expect(text('.feedback-message')).toBe('Lautstärke 120\u00a0%');
    expect(TestBed.inject(Volume).percent('signals')).toBe(120);
  });

  it('stops listening on request', async () => {
    await create();
    await startListening();
    await hear('Zuhören beenden');
    expect(recognizer.listening()).toBe(false);
    expect(text('.feedback-message')).toBe('Hört nicht mehr zu');
  });
});
