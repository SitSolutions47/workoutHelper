import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, FormRoot, form, maxLength, validate } from '@angular/forms/signals';
import { AudioRecorder, RecordingError } from '../../../core/audio/audio-recorder';
import { AudioClip, createClip } from '../../../core/audio/clip';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Translations } from '../../../core/i18n/de';
import { createId } from '../../../core/id/create-id';
import { Icon } from '../../../shared/icon/icon';
import { OWN_SOUND_LIMITS, SoundLibrary } from '../services/sound-library';
import { OwnSound } from '../sounds/sound-catalog';

type Step = 'choose' | 'recording' | 'processing' | 'review';

/** Adds an own sound: record it or pick an audio file, listen to it, and give it a name. */
@Component({
  selector: 'app-own-sound-dialog',
  imports: [FormField, FormRoot, Icon],
  templateUrl: './own-sound-dialog.html',
  styleUrl: './own-sound-dialog.scss',
})
export class OwnSoundDialog {
  readonly added = output<OwnSound>();

  private readonly library = inject(SoundLibrary);
  private readonly recorder = inject(AudioRecorder);
  private readonly player = inject(SoundPlayer);
  protected readonly t = inject(I18n).t;
  protected readonly limits = OWN_SOUND_LIMITS;

  protected readonly step = signal<Step>('choose');
  protected readonly error = signal<keyof Translations['ownSounds']['errors'] | undefined>(
    undefined,
  );
  private readonly recordedSeconds = signal(0);
  protected readonly recordingTime = computed(
    () => `${formatClock(this.recordedSeconds())} / ${formatClock(OWN_SOUND_LIMITS.seconds)}`,
  );
  protected readonly clip = signal<(AudioClip & { readonly id: string }) | undefined>(undefined);

  private readonly model = signal({ name: '' });
  protected readonly nameForm = form(
    this.model,
    (path) => {
      maxLength(path.name, OWN_SOUND_LIMITS.name);
      validate(path.name, ({ value }) =>
        value().trim() === '' ? { kind: 'required' } : undefined,
      );
    },
    { submission: { action: (field) => this.save(field.name().value().trim()) } },
  );
  protected readonly showNameError = computed(
    () => this.nameForm.name().touched() && this.nameForm.name().invalid(),
  );

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  /** The control to continue with in each step, since the one used before is gone. */
  private readonly next = viewChild<ElementRef<HTMLElement>>('next');
  private ticking: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
    afterRenderEffect(() => {
      this.step();
      if (this.dialog().nativeElement.open) {
        this.next()?.nativeElement.focus();
      }
    });
  }

  open(): void {
    this.reset();
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  /** Also called when the dialog is closed with Escape or the back gesture. */
  protected reset(): void {
    clearInterval(this.ticking);
    this.recorder.cancel();
    this.player.silence();
    this.step.set('choose');
    this.error.set(undefined);
    this.clip.set(undefined);
  }

  protected async record(): Promise<void> {
    this.error.set(undefined);
    this.player.silence();
    try {
      if (!(await this.recorder.start())) {
        return;
      }
    } catch (error) {
      this.error.set(error instanceof RecordingError ? error.reason : 'unsupported');
      return;
    }
    this.step.set('recording');
    this.recordedSeconds.set(0);
    const startedAt = performance.now();
    this.ticking = setInterval(() => {
      const seconds = (performance.now() - startedAt) / 1000;
      this.recordedSeconds.set(Math.floor(seconds));
      if (seconds >= OWN_SOUND_LIMITS.seconds) {
        void this.stopRecording();
      }
    }, 100);
  }

  protected async stopRecording(): Promise<void> {
    clearInterval(this.ticking);
    const recording = await this.recorder.stop();
    if (recording) {
      await this.prepare(recording, this.t().ownSounds.defaultName);
    }
  }

  protected chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared, so picking the same file again still counts as a change.
    input.value = '';
    if (file) {
      void this.prepare(file, file.name.replace(/\.[^.]*$/, ''));
    }
  }

  protected preview(): void {
    const clip = this.clip();
    if (clip) {
      const sound = {
        url: clip.id,
        // A copy: decoding takes the data away from the original, which still has to be saved.
        load: async () => clip.data.slice(0),
        fallback: { kind: 'tone', tone: 'double-beep' },
      } as const;
      this.player.silence();
      this.player.unlock();
      void this.player.preload([sound]).then(() => this.player.play(sound, 'callouts'));
    }
  }

  protected retry(): void {
    this.reset();
  }

  private async prepare(audio: Blob, name: string): Promise<void> {
    this.error.set(undefined);
    this.step.set('processing');
    try {
      const clip = await createClip(audio, OWN_SOUND_LIMITS.seconds);
      if (this.step() !== 'processing') {
        return;
      }
      this.clip.set({ ...clip, id: `draft.${createId()}` });
      this.nameForm().reset({ name: name.slice(0, OWN_SOUND_LIMITS.name) });
      this.step.set('review');
    } catch {
      this.step.set('choose');
      this.error.set('unreadable');
    }
  }

  private async save(name: string): Promise<void> {
    const clip = this.clip();
    if (!clip) {
      return;
    }
    try {
      const sound = await this.library.add(name, clip);
      this.close();
      this.added.emit(sound);
    } catch {
      this.error.set('storage');
    }
  }
}
