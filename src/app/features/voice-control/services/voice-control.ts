import { Service, computed, effect, inject, signal } from '@angular/core';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { SOUND_CHANNELS, VOLUME_LIMITS, Volume } from '../../../core/audio/volume';
import { I18n } from '../../../core/i18n/i18n';
import { SpeechRecognizer } from '../../../core/speech/speech-recognizer';
import { ScreenWakeLock } from '../../../core/wake-lock/screen-wake-lock';
import { settingsTitle } from '../../sound-timer/model/timer-summary';
import { workoutTemplates } from '../../sound-timer/model/workout-templates';
import { Favorites } from '../../sound-timer/services/favorites';
import { TimerStarter } from '../../sound-timer/services/timer-starter';
import { Workouts } from '../../sound-timer/services/workouts';
import { SOUNDS_BY_ID, toPlayableSound } from '../../sound-timer/sounds/sound-catalog';
import { withoutOwnSpeech } from '../model/own-speech';
import { CERTAIN_SCORE, NameMatch, Startable, findSpokenName } from '../model/spoken-name';
import { VoiceCommand, parseVoiceCommand } from '../model/voice-command';

/** Commands that mean the same on every page. */
type GeneralCommand = 'start' | 'start-last' | 'louder' | 'quieter' | 'stop-listening';

/** Commands for the clock on the current page. */
export type ClockCommand = Exclude<VoiceCommand, { readonly kind: GeneralCommand }>;

/** What a page does with voice commands while it's open. */
export interface VoiceTarget {
  /** Whether only clear commands count, see `parseVoiceCommand`. Anything else is talk then. */
  readonly strict: boolean;
  /** Says what to do first if nothing else can be started right now. */
  readonly busy?: () => string | undefined;
  /**
   * Commands only this page knows. They come before all others. Returns what was heard and the
   * outcome, or `undefined` if it's none of them.
   */
  readonly interpret?: (
    transcripts: readonly string[],
  ) => { readonly heard: string; readonly message: string } | undefined;
  /** Carries out a command and describes the outcome; `undefined` if it means nothing here. */
  readonly execute: (command: ClockCommand) => string | undefined;
}

export interface VoiceFeedback {
  /** What was heard; absent for taps on the on-screen controls. */
  readonly heard?: string;
  readonly message: string;
  readonly understood: boolean;
}

interface StartableItem extends Startable {
  /** Ready-made workouts can be started without adding them first. */
  readonly isTemplate: boolean;
  readonly start: () => void;
}

/** Short sounds that confirm a command, since the user may not be looking at the screen. */
const CONFIRMATION_SOUNDS = {
  low: 'signals.beep-low',
  middle: 'signals.beep',
  high: 'signals.beep-high',
} as const;

export type Confirmation = keyof typeof CONFIRMATION_SOUNDS;

const VOLUME_STEP = 2 * VOLUME_LIMITS.step;

/**
 * Listens for voice commands and passes them on to the open page. Starting a saved timer by name
 * opens another page, so listening goes on as long as the next page takes commands as well.
 */
@Service()
export class VoiceControl {
  private readonly i18n = inject(I18n);
  private readonly player = inject(SoundPlayer);
  private readonly volume = inject(Volume);
  private readonly recognizer = inject(SpeechRecognizer);
  private readonly wakeLock = inject(ScreenWakeLock);
  private readonly favorites = inject(Favorites);
  private readonly workouts = inject(Workouts);
  private readonly starter = inject(TimerStarter);
  private readonly t = this.i18n.t;

  private readonly _feedback = signal<VoiceFeedback | undefined>(undefined);
  private target: VoiceTarget | undefined;

  readonly supported = this.recognizer.supported;
  readonly listening = this.recognizer.listening;
  readonly error = this.recognizer.error;
  /** The outcome of the last command. */
  readonly feedback = this._feedback.asReadonly();

  /** Everything that can be started by its name. */
  readonly startables = computed<readonly StartableItem[]>(() => {
    const own: StartableItem[] = [
      ...this.favorites.all().map((favorite) => ({
        name: favorite.name,
        kind: 'timer' as const,
        isTemplate: false,
        start: () => this.starter.startTimer(favorite.settings, favorite.name),
      })),
      ...this.workouts
        .all()
        .filter((workout) => workout.steps.length > 0)
        .map((workout) => ({
          name: workout.name,
          kind: 'workout' as const,
          isTemplate: false,
          start: () => this.starter.startWorkout(workout),
        })),
    ];
    const names = new Set(own.map((item) => item.name));
    const templates = workoutTemplates(this.t())
      .filter((workout) => !names.has(workout.name))
      .map((workout) => ({
        name: workout.name,
        kind: 'workout' as const,
        isTemplate: true,
        start: () => this.starter.startWorkout(workout),
      }));
    return [...own, ...templates];
  });

  constructor() {
    // Browsers stop recognition once the screen locks.
    effect(() => {
      void (this.listening() ? this.wakeLock.request(this) : this.wakeLock.release(this));
    });
  }

  /** Call this while a page that takes commands is open. Returns what to do when it closes. */
  connect(target: VoiceTarget): () => void {
    this.target = target;
    return () => {
      if (this.target !== target) {
        return;
      }
      this.target = undefined;
      // The next page opens right after this one closes.
      setTimeout(() => {
        if (!this.target) {
          this.stop();
        }
      });
    };
  }

  /** Call this directly from a tap: it's what allows the microphone and sounds. */
  start(): void {
    this.player.unlock();
    void this.player.preload(
      Object.values(CONFIRMATION_SOUNDS).flatMap((id) => this.confirmationSound(id) ?? []),
    );
    this._feedback.set(undefined);
    this.recognizer.start(this.i18n.locale(), (alternatives) => this.hear(alternatives));
  }

  stop(): void {
    this.recognizer.stop();
    this._feedback.set(undefined);
  }

  /** Shows a message as if it was the outcome of a command. */
  show(message: string): void {
    this._feedback.set({ message, understood: true });
  }

  /** Answers a question out loud. */
  say(text: string): string {
    this.player.speak(text, this.i18n.locale());
    return text;
  }

  confirm(confirmation: Confirmation): void {
    const sound = this.confirmationSound(CONFIRMATION_SOUNDS[confirmation]);
    if (sound) {
      this.player.play(sound, 'signals');
    }
  }

  private confirmationSound(id: string) {
    const sound = SOUNDS_BY_ID.get(id);
    return sound && toPlayableSound(sound, this.i18n.language());
  }

  /** Carries out the first alternative transcript that reads as a command. */
  private hear(alternatives: readonly string[]): void {
    const target = this.target;
    if (!target) {
      return;
    }
    const said = this.player.recentlySaid();
    const heard = alternatives.map((transcript) => withoutOwnSpeech(transcript, said));
    // The likeliest one is nothing but the app itself.
    if (heard[0] === '') {
      return;
    }
    const outcome = this.react(
      heard.filter((transcript) => transcript !== ''),
      target,
    );
    if (outcome) {
      const { heard, message } = outcome;
      this._feedback.set({ heard, message, understood: true });
    } else if (!target.strict && !heard.includes('')) {
      const message = this.t().listener.notUnderstood;
      this._feedback.set({ heard: heard[0], message, understood: false });
    }
  }

  private react(
    transcripts: readonly string[],
    target: VoiceTarget,
  ): { heard: string; message: string } | undefined {
    const special = target.interpret?.(transcripts);
    if (special) {
      return special;
    }
    const { strict } = target;
    const commands = transcripts.flatMap((heard) => {
      const command = parseVoiceCommand(heard, { strict });
      return command ? [{ heard, command }] : [];
    });
    const first = commands.at(0);
    const named = findSpokenName(transcripts, this.startables());
    // "Starte Pause kurz" may be a name, but "Starte Stoppuhr" isn't the timer "Stoppuhr 2".
    const isVague = !first || first.command.kind === 'start' || first.command.kind === 'resume';
    if (named && (isVague || named.score >= CERTAIN_SCORE)) {
      return { heard: named.heard, message: this.startNamed(named, target) };
    }
    const message = first && this.execute(first.command, target);
    return first && message !== undefined ? { heard: first.heard, message } : undefined;
  }

  private startNamed({ items }: NameMatch<StartableItem>, target: VoiceTarget): string {
    const t = this.t().voice;
    const [item] = items;
    if (items.length > 1) {
      return t.severalFit(items.map(({ name }) => name));
    }
    return target.busy?.() ?? this.startItem(item.name, item.start);
  }

  private startItem(name: string, start: () => void): string {
    start();
    this.confirm('high');
    return this.t().voice.started(name);
  }

  private execute(command: VoiceCommand, target: VoiceTarget): string | undefined {
    const t = this.t();
    switch (command.kind) {
      case 'start':
        // While something is running, it was probably just talk.
        return target.busy?.() === undefined ? t.voice.notFound(command.name) : undefined;
      case 'start-last': {
        const { settings, name } = this.starter.lastTimer();
        return (
          target.busy?.() ??
          this.startItem(name ?? settingsTitle(settings, t), () =>
            this.starter.startTimer(settings, name),
          )
        );
      }
      case 'louder':
        return this.changeVolume(VOLUME_STEP);
      case 'quieter':
        return this.changeVolume(-VOLUME_STEP);
      case 'stop-listening':
        this.recognizer.stop();
        this.confirm('low');
        return t.voice.stopped;
      default:
        return target.execute(command);
    }
  }

  private changeVolume(change: number): string {
    for (const channel of SOUND_CHANNELS) {
      const percent = this.volume.percent(channel) + change;
      const { min, max } = VOLUME_LIMITS;
      this.volume.setPercent(channel, Math.min(max, Math.max(min, percent)));
    }
    this.confirm('middle');
    return this.t().voice.volume(this.volume.percent('callouts'), this.volume.percent('signals'));
  }
}
