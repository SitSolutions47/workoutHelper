import { Component, computed, inject, viewChild } from '@angular/core';
import { form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { FavoriteDialog, FavoriteDialogResult } from '../favorite-dialog/favorite-dialog';
import { timerSettingsSchema, workoutDuration } from '../model/timer-settings';
import { settingsTitle, summarizeSettings } from '../model/timer-summary';
import { TimerPresets } from '../services/timer-presets';
import { TimerStarter } from '../services/timer-starter';
import { TimerForm } from '../timer-form/timer-form';
import { timerSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

/** Sets up a single timer and starts it. Changes are kept as a draft. */
@Component({
  selector: 'app-timer-setup',
  imports: [RouterLink, Icon, PageHeader, TimerForm, WorkoutTimeline, FavoriteDialog, ShareDialog],
  templateUrl: './timer-setup.html',
  styleUrl: './timer-setup.scss',
})
export class TimerSetup {
  private readonly presets = inject(TimerPresets);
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

  private readonly favoriteDialog = viewChild.required(FavoriteDialog);
  private readonly shareDialog = viewChild.required(ShareDialog);

  protected start(): void {
    if (this.settingsForm().valid()) {
      this.starter.startTimer(this.draft());
    }
  }

  protected share(): void {
    const settings = this.draft();
    const name = settingsTitle(settings, this.t());
    this.shareDialog().open({ kind: 'timer', name, description: '', settings });
  }

  protected openSaveDialog(): void {
    this.favoriteDialog().open(
      { name: settingsTitle(this.draft(), this.t()), description: '' },
      'create',
    );
  }

  protected saveFavorite(result: FavoriteDialogResult): void {
    this.presets.addFavorite(result.name, this.draft(), {
      description: result.description,
      groupId: this.presets.resolveGroup(result.group),
    });
    this.toaster.show({ message: this.t().timer.favoriteSaved(result.name) });
  }
}
