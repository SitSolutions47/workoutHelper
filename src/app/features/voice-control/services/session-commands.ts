import { Service, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { TimerSession } from '../../sound-timer/services/timer-session';
import { ClockCommand, VoiceControl, VoiceTarget } from './voice-control';

/**
 * Voice commands for a running timer or workout. People talk during a training, so nothing that
 * ends it works before it's paused, as with the buttons on the screen.
 */
@Service()
export class SessionCommands {
  private readonly session = inject(TimerSession);
  private readonly voice = inject(VoiceControl);
  private readonly t = inject(I18n).t;

  /** `leave` ends the training and goes back to the previous page. */
  target(leave: () => void): VoiceTarget {
    const busy = () =>
      this.session.status() === 'running' ? this.t().voice.pauseFirst : undefined;
    return { strict: true, busy, execute: (command) => this.execute(command, busy, leave) };
  }

  private execute(
    command: ClockCommand,
    busy: () => string | undefined,
    leave: () => void,
  ): string | undefined {
    const { session, voice } = this;
    const t = this.t();
    const isOver = session.status() === 'finished';
    switch (command.kind) {
      case 'reset': {
        const first = busy();
        if (first === undefined) {
          leave();
        }
        return first ?? t.voice.ended;
      }
      case 'restart': {
        const first = busy();
        if (first === undefined) {
          voice.confirm('high');
          session.restart();
        }
        return first ?? t.listener.feedback.restart;
      }
      case 'timer':
      case 'rest':
      case 'stopwatch':
      case 'switch':
      case 'log':
        return t.voice.onlyInListener;
    }
    // Everything else is about the time that is running.
    if (isOver || session.status() === 'loading') {
      return undefined;
    }
    switch (command.kind) {
      case 'pause':
        if (session.status() === 'running') {
          session.pause();
          voice.confirm('low');
        }
        return t.run.paused;
      case 'resume':
        if (session.status() !== 'paused') {
          return undefined;
        }
        voice.confirm('high');
        session.resume();
        return t.listener.feedback.resumed;
      case 'skip':
        session.skipPhase();
        return this.confirmSkip(t.voice.skipped);
      case 'new-round':
        return session.skipToRound() ? this.confirmSkip(this.round()) : t.voice.lastRound;
      case 'next-part': {
        const next = session.nextPart();
        session.skipPart();
        return next ? this.confirmSkip(next.title) : t.voice.lastPart;
      }
      case 'extend':
        if (!session.lengthenBreak(command.seconds)) {
          return t.voice.onlyBreaks;
        }
        voice.confirm('middle');
        return t.voice.extended(t.units.duration(command.seconds));
      case 'time':
        return voice.say(t.units.duration(wholeSeconds(session.phaseRemaining())));
      case 'total':
        return voice.say(t.units.duration(wholeSeconds(session.totalRemaining())));
      case 'which-round':
        return voice.say(this.round());
    }
  }

  /** A paused training stays silent after a skip, so that needs its own sound. */
  private confirmSkip(message: string): string {
    if (this.session.status() === 'paused') {
      this.voice.confirm('middle');
    }
    return message;
  }

  /** E.g. "Runde 3 von 6" or "Kniebeugen"; in a break, what comes after it. */
  private round(): string {
    const t = this.t().run;
    const phase = this.session.phase();
    if (phase?.station) {
      const name = phase.station.name.trim() || t.station(phase.station.station);
      return phase.kind === 'work' ? name : t.nextStation(name);
    }
    const rounds = this.session.plan()?.rounds ?? 0;
    if (!phase || rounds === 0) {
      return this.session.part()?.title ?? '';
    }
    return phase.kind === 'work'
      ? t.roundOf(phase.round, rounds)
      : t.nextRound(phase.kind === 'rest' ? phase.round + 1 : 1, rounds);
  }
}

/** Rounded up like the clock on the screen. */
function wholeSeconds(seconds: number): number {
  return Math.max(0, Math.ceil(seconds - 0.001));
}
