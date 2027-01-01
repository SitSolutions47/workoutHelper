import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { NameDialog } from '../../../shared/name-dialog/name-dialog';
import { OwnSoundDialog } from '../own-sound-dialog/own-sound-dialog';
import { OWN_SOUND_LIMITS, SoundLibrary } from '../services/sound-library';
import { OwnSound } from '../sounds/sound-catalog';

/** Lists the user's own sounds to listen to, rename or delete them. */
@Component({
  selector: 'app-own-sounds-page',
  imports: [Icon, PageHeader, ConfirmDialog, NameDialog, OwnSoundDialog],
  template: `
    <app-page-header [heading]="t().ownSounds.heading" backLink="/settings" />

    <main class="page">
      <p class="hint">{{ t().ownSounds.intro }}</p>
      <button
        type="button"
        class="button button--primary"
        [disabled]="library.isFull()"
        (click)="ownSoundDialog.open()"
      >
        <app-icon name="add" />
        {{ t().ownSounds.add }}
      </button>
      @if (library.isFull()) {
        <p class="hint">{{ t().ownSounds.full }}</p>
      }

      @if (sounds().length > 0) {
        <ul class="list" role="list">
          @for (item of sounds(); track item.sound.id) {
            <li class="entry">
              <button
                type="button"
                class="entry-main"
                (click)="library.preview(item.sound.id, 'callouts')"
              >
                <span class="sound">
                  <app-icon name="volume-up" />
                  <span>
                    <span class="sound-name">{{ item.name }}</span>
                    <span class="entry-meta">{{ item.length }}</span>
                    <span class="visually-hidden">{{ t().settings.volumeTest }}</span>
                  </span>
                </span>
              </button>
              <div class="entry-actions">
                <button
                  type="button"
                  class="icon-button"
                  [attr.aria-label]="t().ownSounds.rename(item.name)"
                  (click)="rename(item.sound)"
                >
                  <app-icon name="edit" />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [attr.aria-label]="t().ownSounds.delete(item.name)"
                  (click)="remove(item.sound)"
                >
                  <app-icon name="delete" />
                </button>
              </div>
            </li>
          }
        </ul>
      } @else {
        <p>{{ t().ownSounds.empty }}</p>
      }
    </main>

    <app-own-sound-dialog #ownSoundDialog (added)="added($event)" />
    <app-name-dialog [maxLength]="limits.name" (saved)="saveName($event)" />
    <app-confirm-dialog />
  `,
  styles: `
    .sound {
      display: flex;
      align-items: center;
      gap: 0.875rem;

      app-icon {
        color: var(--color-accent);
      }
      > span {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
    }
    .sound-name {
      font-weight: 700;
      overflow-wrap: anywhere;
    }
  `,
})
export class OwnSoundsPage {
  protected readonly library = inject(SoundLibrary);
  private readonly toaster = inject(Toaster);
  protected readonly t = inject(I18n).t;
  protected readonly limits = OWN_SOUND_LIMITS;

  protected readonly sounds = computed(() =>
    this.library.own().map((sound) => ({
      sound,
      name: this.library.label(sound),
      length: this.t().units.secondsShort(sound.seconds),
    })),
  );

  private readonly renaming = signal<OwnSound | undefined>(undefined);
  private readonly nameDialog = viewChild.required(NameDialog);
  private readonly confirmDialog = viewChild.required(ConfirmDialog);

  protected added(sound: OwnSound): void {
    this.toaster.show({ message: this.t().ownSounds.saved(this.library.label(sound)) });
  }

  protected rename(sound: OwnSound): void {
    this.renaming.set(sound);
    this.nameDialog().open({
      title: this.t().ownSounds.renameTitle,
      label: this.t().ownSounds.nameLabel,
      required: this.t().ownSounds.nameRequired,
      name: this.library.label(sound),
    });
  }

  protected saveName(name: string): void {
    const sound = this.renaming();
    if (sound) {
      this.library.rename(sound.id, name);
    }
  }

  protected async remove(sound: OwnSound): Promise<void> {
    const t = this.t().ownSounds;
    const confirmed = await this.confirmDialog().ask({
      title: t.deleteTitle(this.library.label(sound)),
      text: t.deleteText,
      confirmLabel: this.t().common.delete,
    });
    if (confirmed) {
      await this.library.remove(sound.id);
    }
  }
}
