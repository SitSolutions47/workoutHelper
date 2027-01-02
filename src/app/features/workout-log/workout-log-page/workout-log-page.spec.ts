import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { RecognizerError, SpeechRecognizer } from '../../../core/speech/speech-recognizer';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { TrainingLog } from '../../training-log/services/training-log';
import { WorkoutLogPage } from './workout-log-page';

class RecognizerStub {
  readonly supported = true;
  readonly listening = signal(false);
  readonly error = signal<RecognizerError | undefined>(undefined);
  hear: (alternatives: string[]) => void = () => undefined;

  start(_: string, onPhrase: (alternatives: string[]) => void): void {
    this.hear = onPhrase;
    this.listening.set(true);
  }
  stop(): void {
    this.listening.set(false);
  }
}

describe('WorkoutLogPage', () => {
  let fixture: ComponentFixture<WorkoutLogPage>;
  let recognizer: RecognizerStub;
  const wakeLock = { request: vi.fn(async () => undefined), release: vi.fn(async () => undefined) };
  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element().querySelector(selector)?.textContent?.replaceAll('\u00a0', ' ').trim();
  const pass = async (seconds: number) => {
    await vi.advanceTimersByTimeAsync(seconds * 1000);
    fixture.detectChanges();
  };
  const say = async (phrase: string) => {
    recognizer.hear([phrase]);
    await pass(0.25);
  };
  const click = async (selector: string, label: string) => {
    [...element().querySelectorAll<HTMLElement>(selector)]
      .find((button) => button.textContent?.includes(label))!
      .click();
    await pass(0.25);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    recognizer = new RecognizerStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SpeechRecognizer, useValue: recognizer },
        { provide: ScreenWakeLock, useValue: wakeLock },
        {
          provide: SoundPlayer,
          useValue: {
            unlock: () => undefined,
            preload: async () => undefined,
            play: () => undefined,
            speak: () => undefined,
            recentlySaid: () => [],
          },
        },
      ],
    });
    fixture = TestBed.createComponent(WorkoutLogPage);
    await pass(0);
    await click('.listen-button', 'Zuhören starten');
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('shows the set that is going on, the pause after it, and the whole time', async () => {
    await say('Workout starten');
    await say('Neue Übung Bankdrücken');
    await pass(10);
    await say('Satz 5 mal 80 Kilo');
    await pass(30);
    expect(text('.clock-label')).toBe('Bankdrücken');
    expect(text('.clock')).toBe('0:30');
    expect(text('.clock-detail')).toBe('Satz 1 · 5 × 80 kg');

    await say('Pause');
    await pass(65);
    expect(text('.clock-label')).toBe('Pause');
    expect(text('.clock')).toBe('1:05');
    expect(text('.clock-detail')).toBe('Gleich: Bankdrücken, Satz 2');
    expect(text('.clock-program')).toMatch(/^Gesamt 1:4\d$/);
  });

  it('counts down to the end of a planned pause, and keeps the screen on until then', async () => {
    await say('Übung Dips');
    await say('Satz 10 Wiederholungen');
    wakeLock.request.mockClear();
    await say('Pause 1 Minute');
    expect(text('.clock')).toBe('1:00');
    expect(wakeLock.request).toHaveBeenCalled();
    expect(text('.visually-hidden[aria-live]')).toBe('');
    wakeLock.release.mockClear();
    await pass(60);
    expect(text('.clock-label')).toBe('Pause vorbei');
    expect(text('.visually-hidden[aria-live]')).toBe('Pause vorbei');
    expect(wakeLock.release).toHaveBeenCalled();
  });

  it('works by buttons, and moves on to what was saved', async () => {
    await click('.controls .button', 'Workout starten');
    await click('.controls .button', 'Satz starten');
    await pass(20);
    await click('.controls .button', 'Pause');
    await pass(20);
    await click('.controls .button', 'Beenden');
    expect(text('#saved-heading')).toBe('Gespeichert: Workout');
    const [entry] = TestBed.inject(TrainingLog).entries();
    expect(element().querySelector('.saved a')?.getAttribute('href')).toBe(`/log/${entry.id}`);

    await click('.saved .button', 'Weitermachen');
    expect(element().querySelectorAll('.set')).toHaveLength(1);
  });

  it('ignores talk and commands for the clock, and goes back to it when asked', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await say('Workout starten');
    await say('Mein Bruder kommt morgen');
    expect(text('.feedback-message')).toBe('Nicht verstanden.');
    expect(navigate).not.toHaveBeenCalled();
    await say('Timer Modus');
    expect(navigate).toHaveBeenCalledWith('/listen', { replaceUrl: true });
  });
});
