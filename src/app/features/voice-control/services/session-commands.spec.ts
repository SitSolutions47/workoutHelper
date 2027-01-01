import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PlayableSound, SoundPlayer } from '../../../core/audio/sound-player';
import { RecognizerError, SpeechRecognizer } from '../../../core/speech/speech-recognizer';
import { DEFAULT_TIMER_SETTINGS, TimerSettings } from '../../sound-timer/model/timer-settings';
import { createBreakStep, createTimerStep } from '../../sound-timer/model/workout';
import { Favorites } from '../../sound-timer/services/favorites';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { SessionCommands } from './session-commands';
import { VoiceControl } from './voice-control';

class RecognizerStub {
  readonly supported = true;
  readonly listening = signal(false);
  readonly error = signal<RecognizerError | undefined>(undefined);
  onPhrase: ((alternatives: string[]) => void) | undefined;

  start(_: string, onPhrase: (alternatives: string[]) => void): void {
    this.onPhrase = onPhrase;
    this.listening.set(true);
  }
  stop(): void {
    this.onPhrase = undefined;
    this.listening.set(false);
  }
}

class SoundPlayerStub {
  said: string[] = [];
  readonly spoken: string[] = [];
  readonly played: string[] = [];
  unlock(): void {}
  silence(): void {}
  async preload(): Promise<void> {}
  play(sound: PlayableSound): void {
    this.played.push(sound.url.replace(/^sounds\/|\.mp3$/g, ''));
  }
  playSequence(): void {}
  speak(text: string): void {
    this.spoken.push(text);
  }
  recentlySaid(): string[] {
    return this.said;
  }
}

const SETTINGS: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 10,
  rounds: 3,
  workSeconds: 60,
  breakSeconds: 30,
};

describe('SessionCommands', () => {
  let recognizer: RecognizerStub;
  let player: SoundPlayerStub;
  let session: TimerSession;
  let voice: VoiceControl;
  const leave = vi.fn();

  const advance = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);
  const where = () => `${session.phase()?.kind} ${session.phase()?.round}`;
  /** Says something, and returns what the app answers. */
  const say = (...alternatives: string[]) => {
    voice.show('');
    recognizer.onPhrase?.(alternatives);
    return voice.feedback()?.message;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    leave.mockReset();
    recognizer = new RecognizerStub();
    player = new SoundPlayerStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SpeechRecognizer, useValue: recognizer },
        { provide: SoundPlayer, useValue: player },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    session = TestBed.inject(TimerSession);
    voice = TestBed.inject(VoiceControl);
    voice.connect(TestBed.inject(SessionCommands).target(leave));
    voice.start();
    await session.start({ kind: 'timer', settings: SETTINGS });
  });

  afterEach(() => {
    session.stop();
    vi.useRealTimers();
  });

  it('pauses and goes on, with a sound', () => {
    expect(say('Stopp')).toBe('Angehalten');
    expect(session.status()).toBe('paused');
    expect(say('Weiter')).toBe('Weiter geht’s');
    expect(session.status()).toBe('running');
    expect(player.played).toEqual(['signals/beep-low', 'signals/beep-high']);
  });

  it('skips to the next round or the next phase', () => {
    expect(say('Nächste Runde')).toBe('Runde 1 von 3');
    expect(where()).toBe('work 1');
    expect(say('Überspringen')).toBe('Übersprungen');
    expect(where()).toBe('rest 1');
    say('nächste Runde');
    say('nächste Runde');
    expect(where()).toBe('work 3');
    expect(say('nächste Runde')).toBe('Das ist die letzte Runde.');
    expect(where()).toBe('work 3');
  });

  it('only makes breaks longer', () => {
    expect(say('10 Sekunden länger')).toBe('10 Sekunden länger');
    expect(session.phaseRemaining()).toBe(20);
    say('nächste Runde');
    expect(say('10 Sekunden länger')).toBe('Verlängern lassen sich nur Pausen.');
  });

  it('answers questions out loud', () => {
    advance(25);
    say('Zeit');
    say('Gesamtzeit');
    say('Welche Runde ist das');
    expect(player.spoken).toEqual(['45 Sekunden', '3 Minuten 45 Sekunden', 'Runde 1 von 3']);
  });

  it('does not end or replace a running training', () => {
    TestBed.inject(Favorites).create({ ...SETTINGS, rounds: 9 }, { name: 'Sparring' });
    for (const command of ['Beenden', 'Nochmal', 'Starte Sparring', 'Starte letzten Timer']) {
      expect(say(command), command).toBe('Sag zuerst „Stopp“.');
    }
    expect(session.status()).toBe('running');
    expect(session.program()).toMatchObject({ settings: { rounds: 3 } });

    say('Stopp');
    expect(say('Starte Sparring')).toBe('„Sparring“ gestartet');
    expect(session.program()).toMatchObject({ name: 'Sparring' });
  });

  it('ends a paused training', () => {
    say('Stopp');
    expect(say('Training beenden')).toBe('Training beendet');
    expect(leave).toHaveBeenCalledOnce();
  });

  it('ignores talk and everything the app says itself', () => {
    advance(12);
    for (const talk of ['Die Runde war gut', 'Letzte Runde', 'Starte nicht so schnell', 'Jab']) {
      expect(say(talk), talk).toBe('');
    }
    player.said = ['Nächste Runde', 'Stopp'];
    expect(say('nächste Runde Stopp')).toBe('');
    player.said = ['Jab'];
    expect(say('Jab Stopp')).toBe('Angehalten');
    expect(where()).toBe('work 1');
  });

  it('goes through the parts of a workout', async () => {
    const steps = [
      { ...createTimerStep(), settings: SETTINGS, title: 'Technik' },
      createBreakStep(60),
    ];
    const workout = { id: 'w', name: 'Boxen', description: '', steps };
    await session.start({ kind: 'workout', workout });
    expect(say('Nächster Teil')).toBe(session.part()?.title);
    expect(session.partIndex()).toBe(1);
    expect(say('Nächster Teil')).toBe('Das ist der letzte Teil.');
    say('eine Minute länger');
    expect(session.phaseRemaining()).toBe(120);
  });
});

describe('VoiceControl', () => {
  it('keeps listening only if the next page takes commands', async () => {
    const recognizer = new RecognizerStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SpeechRecognizer, useValue: recognizer },
        { provide: SoundPlayer, useValue: new SoundPlayerStub() },
      ],
    });
    const voice = TestBed.inject(VoiceControl);
    const target = { strict: false, execute: () => 'ok' };
    const nextTask = () => new Promise((resolve) => setTimeout(resolve));

    const closeFirst = voice.connect({ ...target });
    voice.start();
    closeFirst();
    const closeSecond = voice.connect({ ...target });
    await nextTask();
    expect(recognizer.listening()).toBe(true);

    closeSecond();
    await nextTask();
    expect(recognizer.listening()).toBe(false);
  });
});
