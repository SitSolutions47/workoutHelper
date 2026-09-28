import { VoiceCommand, parseVoiceCommand } from './voice-command';

function expectCommands(cases: readonly [string, VoiceCommand | undefined][]): void {
  for (const [transcript, expected] of cases) {
    expect(parseVoiceCommand(transcript), transcript).toEqual(expected);
  }
}

describe('parseVoiceCommand', () => {
  it('starts a timer with a length', () => {
    expectCommands([
      ['start timer 30 seconds', { kind: 'timer', seconds: 30 }],
      ['Timer starten 1 Minute 30 Sekunden', { kind: 'timer', seconds: 90 }],
      ['Starte einen Timer für eineinhalb Minuten', { kind: 'timer', seconds: 90 }],
      ['Timer 3 Minuten', { kind: 'timer', seconds: 180 }],
      ['set a timer for 5 minutes', { kind: 'timer', seconds: 300 }],
      ['Countdown 45 Sekunden', { kind: 'timer', seconds: 45 }],
      ['start 2 minutes', { kind: 'timer', seconds: 120 }],
    ]);
  });

  it('starts a timer with the last length when none is said', () => {
    expectCommands([
      ['start timer', { kind: 'timer', seconds: undefined }],
      ['Timer starten', { kind: 'timer', seconds: undefined }],
    ]);
  });

  it('does not guess a missing unit', () => {
    expect(parseVoiceCommand('Timer 3')).toBeUndefined();
  });

  it('starts a break with a length', () => {
    expectCommands([
      ['Pause 1 Minute', { kind: 'rest', seconds: 60 }],
      ['break 30 seconds', { kind: 'rest', seconds: 30 }],
      ['Starte eine Pause von 90 Sekunden', { kind: 'rest', seconds: 90 }],
    ]);
  });

  it('starts endless rounds with breaks', () => {
    const rounds: VoiceCommand = { kind: 'timer', seconds: 180, restSeconds: 60 };
    expectCommands([
      ['Timer 3 Minuten 1 Minute Pause', rounds],
      ['Timer 3 Minuten, 1 Minute Pause', rounds],
      ['Timer 3 Minuten mit 1 Minute Pause', rounds],
      ['Timer 3 Minuten mit einer Minutenpause', rounds],
      ['Timer 3 Minuten Pause 1 Minute', rounds],
      ['3 Minuten Runden 1 Minute Pause', rounds],
      ['3 Minuten Arbeit, 1 Minute Pause', rounds],
      ['Intervall 3 Minuten Pause 1 Minute', rounds],
      ['Runden von 3 Minuten mit einer Minute Pause', rounds],
      ['start timer 3 minutes with 1 minute break', rounds],
      ['3 minutes work 1 minute rest', rounds],
      ['rounds of 3 minutes with a 1 minute break', rounds],
      ['timer 3 minutes break 1 minute', rounds],
    ]);
  });

  it('splits rounds with switches', () => {
    expectCommands([
      ['Timer 3 Minuten mit 30er Wechsel', { kind: 'timer', seconds: 180, switchSeconds: 30 }],
      ['Timer 3 Minuten mit dreißiger Wechsel', { kind: 'timer', seconds: 180, switchSeconds: 30 }],
      ['Timer 2 Minuten mit Zwanzigerwechsel', { kind: 'timer', seconds: 120, switchSeconds: 20 }],
      [
        'Timer 3 Minuten mit 30-Sekunden-Wechsel',
        { kind: 'timer', seconds: 180, switchSeconds: 30 },
      ],
      [
        'Timer 3 Minuten, Wechsel alle 30 Sekunden',
        { kind: 'timer', seconds: 180, switchSeconds: 30 },
      ],
      [
        'timer 3 minutes, switch every 30 seconds',
        { kind: 'timer', seconds: 180, switchSeconds: 30 },
      ],
      [
        'timer 3 minutes with 30 second switches',
        { kind: 'timer', seconds: 180, switchSeconds: 30 },
      ],
      ['timer 3 minutes switch every minute', { kind: 'timer', seconds: 180, switchSeconds: 60 }],
    ]);
  });

  it('combines breaks and switches', () => {
    const program: VoiceCommand = {
      kind: 'timer',
      seconds: 180,
      restSeconds: 60,
      switchSeconds: 30,
    };
    expectCommands([
      ['Timer 3 Minuten mit 30er Wechsel und 1 Minute Pause', program],
      ['Timer 3 Minuten, 1 Minute Pause, Wechsel alle 30 Sekunden', program],
      ['3 Minuten Runden, 1 Minute Pause, 30er Wechsel', program],
      ['start timer 3 minutes with 1 minute break and switch every 30 seconds', program],
    ]);
  });

  it('changes the last timer when no round length is said', () => {
    expectCommands([
      ['Timer mit 30er Wechsel', { kind: 'timer', seconds: undefined, switchSeconds: 30 }],
      ['Timer mit 1 Minute Pause', { kind: 'timer', seconds: undefined, restSeconds: 60 }],
      ['start with 20 second switches', { kind: 'timer', seconds: undefined, switchSeconds: 20 }],
    ]);
  });

  it('adds switches to what is running', () => {
    expectCommands([
      ['mit 30er Wechsel', { kind: 'switch', seconds: 30 }],
      ['Wechsel alle 20 Sekunden', { kind: 'switch', seconds: 20 }],
      ['switch every 45 seconds', { kind: 'switch', seconds: 45 }],
      ['Stoppuhr mit 30er Wechsel', { kind: 'stopwatch', switchSeconds: 30 }],
    ]);
  });

  it('starts the stopwatch', () => {
    expectCommands([
      ['start stopwatch', { kind: 'stopwatch' }],
      ['start stop watch', { kind: 'stopwatch' }],
      ['Stoppuhr starten', { kind: 'stopwatch' }],
      ['Stopp Uhr starten', { kind: 'stopwatch' }],
      ['Stoppuhr', { kind: 'stopwatch' }],
    ]);
  });

  it('restarts', () => {
    expectCommands([
      ['restart stopwatch', { kind: 'restart', target: 'stopwatch' }],
      ['Stoppuhr neu starten', { kind: 'restart', target: 'stopwatch' }],
      ['Starte die Stoppuhr neu', { kind: 'restart', target: 'stopwatch' }],
      ['start the stopwatch again', { kind: 'restart', target: 'stopwatch' }],
      ['Timer neu starten', { kind: 'restart', target: 'timer' }],
      ['restart', { kind: 'restart', target: undefined }],
      ['nochmal', { kind: 'restart', target: undefined }],
      ['von vorne', { kind: 'restart', target: undefined }],
    ]);
  });

  it('restarts with a new length as a new timer', () => {
    expect(parseVoiceCommand('restart timer 2 minutes')).toEqual({ kind: 'timer', seconds: 120 });
  });

  it('pauses', () => {
    expectCommands([
      ['pause', { kind: 'pause' }],
      ['Pause', { kind: 'pause' }],
      ['stop', { kind: 'pause' }],
      ['Stopp', { kind: 'pause' }],
      ['anhalten', { kind: 'pause' }],
      ['stop timer', { kind: 'pause' }],
      ['Stoppuhr stoppen', { kind: 'pause' }],
      ['time out', { kind: 'pause' }],
    ]);
  });

  it('resumes', () => {
    expectCommands([
      ['weiter', { kind: 'resume' }],
      ['mach weiter', { kind: 'resume' }],
      ['continue', { kind: 'resume' }],
      ['resume', { kind: 'resume' }],
      ['go on', { kind: 'resume' }],
      ['Pause beenden', { kind: 'resume' }],
      ['los', { kind: 'resume' }],
      ['start', { kind: 'resume' }],
    ]);
  });

  it('starts a new round', () => {
    expectCommands([
      ['new round', { kind: 'new-round' }],
      ['next round', { kind: 'new-round' }],
      ['neue Runde', { kind: 'new-round' }],
      ['nächste Runde', { kind: 'new-round' }],
      ['Runde', { kind: 'new-round' }],
      ['lap', { kind: 'new-round' }],
    ]);
  });

  it('resets', () => {
    expectCommands([
      ['reset', { kind: 'reset' }],
      ['zurücksetzen', { kind: 'reset' }],
      ['Stoppuhr zurücksetzen', { kind: 'reset' }],
      ['beenden', { kind: 'reset' }],
      ['cancel timer', { kind: 'reset' }],
    ]);
  });

  it('asks for the time', () => {
    expectCommands([
      ['time', { kind: 'time' }],
      ['Zeit', { kind: 'time' }],
      ['wie viel Zeit noch', { kind: 'time' }],
      ['how long', { kind: 'time' }],
    ]);
  });

  it('ignores conversation and the spoken time', () => {
    expectCommands([
      ['', undefined],
      ['Hallo, wie geht es dir', undefined],
      ['nice punch', undefined],
      ['2 Minuten 30 Sekunden', undefined],
      ['1 minute 5 seconds', undefined],
    ]);
  });
});
