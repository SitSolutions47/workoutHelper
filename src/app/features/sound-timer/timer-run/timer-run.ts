import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LargeDisplay } from '../../../core/display/large-display';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { MusicBar } from '../../music/music-bar/music-bar';
import { MusicLibrary } from '../../music/services/music-library';
import { PunchCount } from '../../punch-counter/punch-count/punch-count';
import { pace, totalPunches } from '../../punch-counter/model/punches';
import { TrainingPunches } from '../../punch-counter/services/training-punches';
import { RemoteAction } from '../../remote/model/remote-keys';
import { RemoteControl } from '../../remote/services/remote-control';
import { SessionCommands } from '../../voice-control/services/session-commands';
import { VoiceControl } from '../../voice-control/services/voice-control';
import { VoiceToggle } from '../../voice-control/voice-toggle/voice-toggle';
import { SoundLibrary } from '../services/sound-library';
import { TimerSession } from '../services/timer-session';

/** Full-screen view of a running timer or workout. Leaving the page ends the training. */
@Component({
  selector: 'app-timer-run',
  imports: [Icon, MusicBar, PunchCount, RouterLink, VoiceToggle],
  templateUrl: './timer-run.html',
  styleUrls: ['./timer-run.scss', './large-display.scss'],
  host: {
    '[class]': `'phase-' + phaseKind()`,
    '[class.large]': 'display.isOn()',
    '[class.titled]': 'roundTitle() !== undefined',
  },
})
export class TimerRun {
  private readonly i18n = inject(I18n);
  private readonly backNavigation = inject(BackNavigation);
  private readonly library = inject(SoundLibrary);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  protected readonly music = inject(MusicLibrary);
  protected readonly punches = inject(TrainingPunches);
  protected readonly voice = inject(VoiceControl);
  protected readonly session = inject(TimerSession);
  protected readonly display = inject(LargeDisplay);
  protected readonly t = this.i18n.t;

  protected readonly status = this.session.status;
  protected readonly phaseKind = computed(() =>
    this.status() === 'finished' ? 'done' : (this.session.phase()?.kind ?? 'prep'),
  );
  protected readonly isWorkout = computed(() => this.session.program()?.kind === 'workout');

  protected readonly heading = computed(() => {
    const t = this.t().run;
    const part = this.session.part();
    switch (this.phaseKind()) {
      case 'done':
        return t.finished;
      case 'work':
        return this.roundTitle() ?? t.work;
      case 'rest':
        return part?.kind === 'break' ? part.title : t.rest;
      default:
        return t.prep;
    }
  });

  /** What the two partners do right now. */
  private readonly partner = computed(() => {
    const turn = this.session.turn();
    const role = this.session.plan()?.partnerRole;
    return turn && role ? this.t().run.partner[role][turn.side] : undefined;
  });

  /** The station of a circuit that is running, or the one after the break. */
  private readonly stationName = computed(() => {
    const station = this.session.phase()?.station;
    return station && (station.name.trim() || this.t().run.station(station.station));
  });

  /** What a round is about, if it's more than a number. */
  protected readonly roundTitle = computed(() =>
    this.phaseKind() === 'work' ? (this.partner()?.active ?? this.stationName()) : undefined,
  );

  /** Title of the current timer of a workout; a break's title is already the heading. */
  protected readonly partTitle = computed(() => {
    const part = this.session.part();
    if (this.status() === 'finished') {
      const program = this.session.program();
      return program?.kind === 'workout' ? program.workout.name : '';
    }
    return part?.kind === 'timer' ? part.title : '';
  });

  protected readonly detail = computed(() => {
    const t = this.t().run;
    const rounds = this.session.plan()?.rounds ?? 0;
    const phase = this.session.phase();
    if (this.status() === 'finished') {
      const laps = this.session.plan()?.phases[0]?.station?.laps;
      const outcome = this.isWorkout()
        ? t.workoutFinished
        : laps !== undefined
          ? t.finishedLaps(laps)
          : t.finishedDetail(rounds);
      return [outcome, this.punchSummary()].filter(Boolean).join(' ');
    }
    if (!phase || rounds === 0) {
      return '';
    }
    const { station } = phase;
    if (station) {
      const position = [
        t.stationOf(station.station, station.stations),
        station.laps > 1 ? t.lapOf(station.lap, station.laps) : '',
      ];
      return phase.kind === 'work'
        ? [this.partner()?.passive, this.partner() && this.stationName(), ...position]
            .filter(Boolean)
            .join(' · ')
        : t.nextStation(this.stationName() ?? '');
    }
    const interval = this.session.interval();
    const intervalText =
      this.partner()?.passive ?? (interval ? t.intervalOf(interval.index, interval.count) : '');
    // "Round 1 of 1" says nothing.
    if (rounds === 1) {
      return phase.kind === 'work' ? intervalText : '';
    }
    if (phase.kind !== 'work') {
      return t.nextRound(phase.kind === 'rest' ? phase.round + 1 : 1, rounds);
    }
    return [
      this.partner() && intervalText,
      t.roundOf(phase.round, rounds),
      !this.partner() && intervalText,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  private readonly punchSummary = computed(() => {
    const rounds = this.punches.rounds();
    const total = totalPunches(rounds);
    const t = this.t().punches;
    return total > 0 ? `${total} ${t.hits(total)}, ${t.average(pace(rounds))}.` : '';
  });

  /** The workout's parts as a strip, sized by their duration. */
  protected readonly parts = computed(() => {
    const current = this.session.partIndex();
    const finished = this.status() === 'finished';
    return this.session.parts().map((part, index) => ({
      seconds: part.plan.duration,
      state: finished || index < current ? 'done' : index === current ? 'current' : 'todo',
    }));
  });
  protected readonly partPosition = computed(() =>
    this.t().run.partOf(this.session.partIndex() + 1, this.session.parts().length),
  );
  protected readonly nextPart = computed(() => {
    const next = this.session.nextPart();
    return next ? this.t().run.nextPart(next.title) : this.t().run.lastPart;
  });

  /** Time to the next interval switch; not announced, like the clock. */
  protected readonly nextSwitch = computed(() => {
    const interval = this.session.interval();
    return interval && interval.index < interval.count && this.status() !== 'finished'
      ? this.t().run.nextSwitch(formatClock(Math.ceil(interval.remaining - 0.001)))
      : '';
  });

  protected readonly countdown = this.session.countdown;

  /** Changes on every interval switch after the first, to replay the switch flash. */
  protected readonly switchFlash = computed(() => {
    const interval = this.session.interval();
    return interval && interval.index > 1 ? [interval.index] : [];
  });

  /** Positions of interval switches on the progress bar, in percent. */
  protected readonly intervalMarks = computed(() => {
    const interval = this.session.interval();
    return interval
      ? Array.from({ length: interval.count - 1 }, (_, i) => ((i + 1) / interval.count) * 100)
      : [];
  });

  /** The rounds as a strip, sized by their length. Of a circuit, only the current lap is shown. */
  protected readonly roundMarks = computed(() => {
    const phases = this.session.plan()?.phases ?? [];
    const phase = this.session.phase();
    const finished = this.status() === 'finished';
    const lap = phase ? phase.station?.lap : phases.at(-1)?.station?.lap;
    return phases
      .filter(({ kind, station }) => kind === 'work' && station?.lap === lap)
      .map(({ round, start, end }) => ({
        seconds: end - start,
        state:
          finished ||
          (phase && (round < phase.round || (round === phase.round && phase.kind === 'rest')))
            ? 'done'
            : phase?.kind === 'work' && round === phase.round
              ? 'current'
              : 'todo',
      }));
  });

  /** Spoken on phase changes only; the ticking clock itself is not announced. */
  protected readonly announcement = computed(() => {
    switch (this.status()) {
      case 'loading':
        return this.t().run.loading;
      case 'paused':
        return this.t().run.paused;
      default:
        return [this.partTitle(), this.heading(), this.detail()].filter(Boolean).join('. ');
    }
  });

  protected readonly clock = computed(() =>
    // Rounded up so a phase shows 3:00 at its start and 0:00 only when it's over.
    formatClock(Math.ceil(this.session.phaseRemaining() - 0.001)),
  );
  protected readonly totalRemaining = computed(() =>
    formatClock(Math.ceil(this.session.totalRemaining() - 0.001)),
  );
  protected readonly progressTransform = computed(
    () => `scaleX(${Math.min(1, Math.max(0, this.session.phaseProgress()))})`,
  );

  protected readonly callout = computed(() => {
    const cue = this.session.lastCallout();
    const sound = cue && this.library.find(cue.soundId);
    if (!cue || !sound) {
      return undefined;
    }
    const label = this.library.label(sound);
    // Combinations are longer than single words and would otherwise wrap a lot.
    return { at: cue.at, label, swatch: sound.swatch, isLong: label.length > 9 };
  });

  protected readonly hasVoice = computed(() => this.voice.supported && !this.session.isMirror());
  protected readonly hasMusic = computed(
    () => this.music.isActive() && !this.session.isMirror() && this.status() !== 'finished',
  );

  private readonly againButton = viewChild<ElementRef<HTMLButtonElement>>('againButton');

  constructor() {
    const closeDisplay = this.display.open();
    // Commands are for the device that runs the training, which also hears them.
    const disconnectVoice = this.session.isMirror()
      ? () => undefined
      : this.voice.connect(inject(SessionCommands).target(() => this.leave()));
    const disconnectRemote = inject(RemoteControl).connect((action) => this.control(action));
    inject(DestroyRef).onDestroy(() => {
      closeDisplay();
      disconnectVoice();
      disconnectRemote();
      this.end();
    });
    // Once finished, the pause button is gone; move focus to the next likely action.
    afterRenderEffect(() => this.againButton()?.nativeElement.focus());
  }

  protected leave(): void {
    const start = this.isWorkout() ? '/workouts' : '/';
    this.backNavigation.back(this.session.isMirror() ? '/sync' : start);
  }

  /** For a button of a remote. */
  private control(action: RemoteAction | undefined): boolean {
    const status = this.status();
    switch (action) {
      case 'toggle':
        if (status === 'finished') {
          this.session.restart();
        } else if (status !== 'loading') {
          this.session.togglePause();
        }
        return true;
      case 'skip':
        this.session.skipPhase();
        return true;
      case 'back':
        this.session.goBack();
        return true;
      default:
        return false;
    }
  }

  private end(): void {
    const wasFinished = this.status() === 'finished';
    this.session.stop();
    const entry = this.session.logEntry();
    // A finished training offered the note on this page already.
    if (entry && !wasFinished) {
      const { saved, savedAction } = this.t().run;
      this.toaster.show({
        message: saved,
        action: { label: savedAction, run: () => void this.router.navigate(['/log', entry.id]) },
      });
    }
  }
}
