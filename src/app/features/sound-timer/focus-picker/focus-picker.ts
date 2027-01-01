import { Component, computed, inject, input, model, output } from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SoundLibrary } from '../services/sound-library';

/** Picks the callouts that come up more often, out of the ones selected for a timer. */
@Component({
  selector: 'app-focus-picker',
  imports: [Icon],
  template: `
    <details class="group">
      <summary class="summary">
        <span class="summary-title">{{ t().timer.focus }}</span>
        <span class="summary-count">
          {{ t().sounds.selectedCount(focusedCount(), sounds().length) }}
        </span>
        <app-icon class="summary-chevron" name="expand-more" />
      </summary>
      <fieldset class="options">
        <legend class="visually-hidden">{{ t().timer.focus }}</legend>
        <p class="hint">{{ t().timer.focusHint }}</p>
        <div class="chips">
          @for (sound of sounds(); track sound.id) {
            <label class="chip">
              <input
                #checkbox
                type="checkbox"
                class="visually-hidden"
                [checked]="value().includes(sound.id)"
                (change)="toggle(sound.id, checkbox.checked)"
              />
              @if (sound.swatch) {
                <span class="swatch" [style.background-color]="sound.swatch"></span>
              }
              <span>{{ library.label(sound) }}</span>
              <app-icon class="check" name="check" />
            </label>
          }
        </div>
      </fieldset>
    </details>
  `,
  styleUrl: '../sound-picker/sound-picker.scss',
  styles: `
    .hint {
      margin-bottom: 0.75rem;
    }
  `,
})
export class FocusPicker implements FormValueControl<string[]> {
  readonly value = model<string[]>([]);
  readonly touch = output<void>();
  /** The callouts to choose from. */
  readonly soundIds = input.required<readonly string[]>();

  protected readonly library = inject(SoundLibrary);
  protected readonly t = inject(I18n).t;

  protected readonly sounds = computed(() =>
    this.soundIds()
      .map((id) => this.library.find(id))
      .filter((sound) => sound !== undefined),
  );
  protected readonly focusedCount = computed(
    () => this.sounds().filter((sound) => this.value().includes(sound.id)).length,
  );

  protected toggle(id: string, checked: boolean): void {
    this.value.update((ids) => (checked ? [...ids, id] : ids.filter((other) => other !== id)));
    this.touch.emit();
  }
}
