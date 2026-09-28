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
