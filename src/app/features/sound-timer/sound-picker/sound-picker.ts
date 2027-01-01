import { Component, computed, inject, model, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormValueControl } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { OwnSoundDialog } from '../own-sound-dialog/own-sound-dialog';
import { SoundLibrary } from '../services/sound-library';
import { CALLOUT_SOUND_GROUPS, SoundGroup, sortCalloutIds } from '../sounds/sound-catalog';

/** Multi-select of callout sounds, grouped by category. The value holds sound ids. */
@Component({
  selector: 'app-sound-picker',
  imports: [Icon, OwnSoundDialog, RouterLink],
  templateUrl: './sound-picker.html',
  styleUrl: './sound-picker.scss',
})
export class SoundPicker implements FormValueControl<string[]> {
  readonly value = model<string[]>([]);
  readonly touch = output<void>();

  protected readonly library = inject(SoundLibrary);
  protected readonly t = inject(I18n).t;

  protected readonly groups = computed<readonly SoundGroup[]>(() => [
    ...CALLOUT_SOUND_GROUPS,
    { category: 'own', sounds: this.library.own() },
  ]);
  protected readonly selected = computed(() => new Set(this.value()));
  protected readonly selectedCounts = computed(() => {
    const selected = this.selected();
    return new Map(
      this.groups().map((group) => [
        group.category,
        group.sounds.filter((sound) => selected.has(sound.id)).length,
      ]),
    );
  });

  protected toggle(id: string, checked: boolean): void {
    if (checked) {
      this.library.preview(id, 'callouts');
      this.select([id]);
    } else {
      this.value.update((ids) => ids.filter((other) => other !== id));
      this.touch.emit();
    }
  }

  protected selectAll(group: SoundGroup): void {
    this.select(group.sounds.map((sound) => sound.id));
  }

  protected selectNone(group: SoundGroup): void {
    const groupIds = new Set(group.sounds.map((sound) => sound.id));
    this.value.update((ids) => ids.filter((id) => !groupIds.has(id)));
    this.touch.emit();
  }

  protected select(added: readonly string[]): void {
    this.value.update((ids) => sortCalloutIds([...ids, ...added]));
    this.touch.emit();
  }
}
