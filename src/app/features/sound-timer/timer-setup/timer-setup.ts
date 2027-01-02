import { Component, DestroyRef, computed, inject, viewChild } from '@angular/core';
import { form } from '@angular/forms/signals';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { OptionsMenu } from '../../../shared/options-menu/options-menu';
import { PageHeader } from '../../../shared/page-header/page-header';
import { RemoteControl } from '../../remote/services/remote-control';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { DetailsDialog } from '../details-dialog/details-dialog';
import { Favorite } from '../model/favorite';
import { sameTimerSettings, timerSettingsSchema, workoutDuration } from '../model/timer-settings';
import { settingsTitle, summarizeSettings } from '../model/timer-summary';
import { Favorites } from '../services/favorites';
import { TimerPresets } from '../services/timer-presets';
import { TimerStarter } from '../services/timer-starter';
import { TimerForm } from '../timer-form/timer-form';
import { timerSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Sets up a single timer and starts it. Changes are kept as a draft. */
@Component({
  selector: 'app-timer-setup',
  imports: [Icon, PageHeader, TimerForm, WorkoutTimeline, DetailsDialog, OptionsMenu, ShareDialog],
  templateUrl: './timer-setup.html',
  styleUrl: './timer-setup.scss',
})
export class TimerSetup {
  private readonly presets = inject(TimerPresets);
  protected readonly favorites = inject(Favorites);
  private readonly starter = inject(TimerStarter);
  private readonly toaster = inject(Toaster);

  protected readonly t = inject(I18n).t;
  protected readonly draft = this.presets.draft;
  protected readonly settingsForm = form(this.presets.draft, timerSettingsSchema);
  protected readonly segments = computed(() => timerSegments(this.draft()));
  protected readonly totalDuration = computed(() => formatClock(workoutDuration(this.draft())));
  protected readonly timelineLabel = computed(() =>
    this.t().timer.timeline(summarizeSettings(this.draft(), this.t()), this.totalDuration()),
  );

  /** The favorite this timer was opened from. */
  protected readonly favorite = computed(() => {
    const id = this.presets.draftFavoriteId();
    return id === undefined ? undefined : this.favorites.find(id);
  });
  protected readonly isChanged = computed(() => {
    const favorite = this.favorite();
    return favorite !== undefined && !sameTimerSettings(favorite.settings, this.draft());
  });

  private readonly saveMenu = viewChild.required(OptionsMenu);
  private readonly detailsDialog = viewChild.required(DetailsDialog);
  private readonly shareDialog = viewChild.required(ShareDialog);

  constructor() {
    inject(DestroyRef).onDestroy(inject(RemoteControl).connectStart(() => this.start()));
  }

  protected start(): void {
    if (this.settingsForm().valid()) {
      const name = this.isChanged() ? undefined : this.favorite()?.name;
      this.starter.startTimer(this.draft(), name);
    }
  }

  protected share(): void {
    const settings = this.draft();
    const name = settingsTitle(settings, this.t());
    this.shareDialog().open({ kind: 'timer', name, description: '', settings });
  }

  /** A changed favorite can be updated or saved as another one. */
  protected save(): void {
    const t = this.t().timer;
    const favorite = this.favorite();
    if (!favorite || !this.isChanged()) {
      this.openSaveDialog(favorite);
      return;
    }
    this.saveMenu().open(t.saveChanges, [
      {
        icon: 'check',
        label: t.updateFavorite(favorite.name),
        run: () => this.updateFavorite(favorite),
      },
      { icon: 'star-outline', label: t.saveAsNew, run: () => this.openSaveDialog(favorite) },
    ]);
  }

  private updateFavorite(favorite: Favorite): void {
    const undo = this.favorites.saveSettings(favorite, this.draft());
    this.toaster.show({
      message: this.t().timer.favoriteUpdated(favorite.name),
      action: { label: this.t().common.undo, run: undo },
    });
  }

  /** A variant of a favorite starts with its details, as they usually only change a little. */
  private openSaveDialog(original?: Favorite): void {
    const title = settingsTitle(this.draft(), this.t());
    this.detailsDialog().open({
      title: this.t().presets.saveTitle,
      initial: original ?? { name: this.favorites.freeName(title), description: '' },
      save: (details) => {
        this.presets.linkDraft(this.favorites.create(this.draft(), details).id);
        this.toaster.show({ message: this.t().timer.favoriteSaved(details.name) });
      },
    });
  }
}
