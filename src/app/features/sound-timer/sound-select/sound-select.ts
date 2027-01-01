import { Component, computed, inject, input, model, output } from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { SoundLibrary } from '../services/sound-library';
import {
  ANNOUNCEMENT_SOUND_GROUPS,
  NO_SOUND,
  SIGNAL_SOUND_GROUPS,
  SPOKEN_COUNTDOWN,
  SPOKEN_TITLE,
  SoundGroup,
  countdownSoundId,
} from '../sounds/sound-catalog';

/** What the sound is for, which decides the choices on offer. */
export type SoundPurpose = 'signal' | 'countdown' | 'announcement';

/** Picks one sound, grouped by category, with a button to hear it first. */
@Component({
  selector: 'app-sound-select',
  imports: [SelectField, Icon],
  template: `
    <app-select-field
      class="select"
      [label]="label()"
      [options]="options()"
      [stacked]="stacked()"
      [describedBy]="describedBy()"
      [(value)]="value"
      (touch)="touch.emit()"
    />
    <button
      type="button"
      class="icon-button preview"
      [attr.aria-label]="t().common.play(label())"
      [disabled]="!canPreview()"
      (click)="preview()"
    >
      <app-icon name="volume-up" />
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: end;
      gap: 0.25rem;
      min-height: 3.5rem;
      container-type: inline-size;
    }
    .select {
      flex: 1;
      min-width: 0;
    }
    .preview {
      margin-right: -0.5rem;

      &:disabled {
        color: var(--color-text-disabled);
        cursor: default;
      }
    }
    :host(:not(:has(.stacked))) {
      align-items: center;
    }
    // The select-field stacks its label at the same width.
    @container (max-width: 17rem) {
      .preview {
        align-self: flex-end;
      }
    }
  `,
})
export class SoundSelect implements FormValueControl<string> {
  readonly value = model(NO_SOUND);
  readonly touch = output<void>();
  readonly label = input.required<string>();
  readonly purpose = input<SoundPurpose>('signal');
  readonly stacked = input(false);
  readonly describedBy = input<string>();

  private readonly library = inject(SoundLibrary);
  protected readonly t = inject(I18n).t;

  /** The title is read by the device's voice while the workout runs, so there's no file to play. */
  protected readonly canPreview = computed(() => this.library.find(this.previewId()) !== undefined);

  protected readonly options = computed<SelectOption<string>[]>(() => {
    const t = this.t().sounds;
    const purpose = this.purpose();
    const option = (value: string, label: string): SelectOption<string> => ({ value, label });
    const special = [option(NO_SOUND, t.none)];
    if (purpose === 'countdown') {
      special.unshift(option(SPOKEN_COUNTDOWN, t.spokenCountdown));
    } else if (purpose === 'announcement') {
      special.push(option(SPOKEN_TITLE, t.spokenTitle));
    }
    const builtIn: readonly SoundGroup[] =
      purpose === 'announcement' ? ANNOUNCEMENT_SOUND_GROUPS : SIGNAL_SOUND_GROUPS;
    const groups: readonly SoundGroup[] = [
      { category: 'own', sounds: this.library.own() },
      ...builtIn,
    ];
    const options = [
      ...special,
      ...groups.flatMap(({ category, sounds }) =>
        sounds.map((sound) => ({
          ...option(sound.id, this.library.label(sound)),
          group: t.categories[category],
        })),
      ),
    ];
    // Can't happen for sounds deleted in this app, but for settings that came without their sound.
    if (!options.some(({ value }) => value === this.value())) {
      options.push(option(this.value(), t.missing));
    }
    return options;
  });

  protected preview(): void {
    this.library.preview(
      this.previewId(),
      this.purpose() === 'announcement' ? 'callouts' : 'signals',
    );
  }

  /** Spoken countdowns are previewed with the number heard first in a 3-second countdown. */
  private previewId(): string {
    return countdownSoundId(this.value(), 3);
  }
}
