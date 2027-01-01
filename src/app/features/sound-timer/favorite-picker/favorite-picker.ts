import { Component, ElementRef, computed, inject, output, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Favorite } from '../model/favorite';
import { summarizeSettings } from '../model/timer-summary';
import { TimerPresets } from '../services/timer-presets';

/** Modal to choose one of the saved timers. */
@Component({
  selector: 'app-favorite-picker',
  template: `
    <dialog #dialog class="dialog" aria-labelledby="favorite-picker-title">
      <div class="dialog-body">
        <h2 id="favorite-picker-title" class="section-heading">{{ t().workouts.pickFavorite }}</h2>
        <ul class="list" role="list">
          @for (item of favorites(); track item.favorite.id) {
            <li class="entry">
              <button type="button" class="entry-main" (click)="pick(item.favorite)">
                <span class="entry-title">{{ item.favorite.name }}</span>
                <span class="entry-meta">{{ item.summary }}</span>
              </button>
            </li>
          }
        </ul>
        <div class="dialog-actions">
          <button type="button" class="button button--secondary" (click)="close()">
            {{ t().common.cancel }}
          </button>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    .entry {
      background: var(--color-surface-muted);
    }
  `,
})
export class FavoritePicker {
  readonly picked = output<Favorite>();

  private readonly presets = inject(TimerPresets);
  protected readonly t = inject(I18n).t;
  protected readonly favorites = computed(() =>
    this.presets.favorites().map((favorite) => ({
      favorite,
      summary: summarizeSettings(favorite.settings, this.t()),
    })),
  );
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected pick(favorite: Favorite): void {
    this.close();
    this.picked.emit(favorite);
  }
}
