import { Component, computed, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { TrainingMedia } from '../services/training-media';

/** The current song during a training, to turn off or skip. */
@Component({
  selector: 'app-music-bar',
  imports: [Icon],
  template: `
    <button
      type="button"
      class="bar-button"
      [attr.aria-label]="t().music.heading"
      [attr.aria-pressed]="!media.isMuted()"
      (click)="media.toggleMuted()"
    >
      <app-icon [name]="media.isMuted() ? 'music-off' : 'music'" />
    </button>
    <p class="title">{{ title() }}</p>
    <button
      type="button"
      class="bar-button"
      [disabled]="media.isMuted()"
      [attr.aria-label]="t().music.next"
      (click)="media.next()"
    >
      <app-icon name="skip-next" />
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      border-radius: 0.875rem;
      border: 2px solid var(--phase-faint);
    }
    .title {
      flex: 1;
      overflow: hidden;
      min-width: 0;
      font-weight: 600;
      text-align: center;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bar-button {
      flex-shrink: 0;
      width: 3rem;
      min-height: 3rem;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--phase-fg);

      &:disabled {
        visibility: hidden;
      }
      &:focus-visible {
        outline-color: var(--phase-fg);
      }
    }
  `,
})
export class MusicBar {
  protected readonly media = inject(TrainingMedia);
  protected readonly t = inject(I18n).t;

  protected readonly title = computed(() =>
    this.media.isMuted() ? this.t().music.muted : (this.media.track()?.name ?? ''),
  );
}
