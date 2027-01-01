import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n';
import { Icon } from '../../shared/icon/icon';
import { PageHeader } from '../../shared/page-header/page-header';
import { groupFavorites } from '../sound-timer/model/favorite';
import {
  DEFAULT_TIMER_SETTINGS,
  TimerSettings,
  sameTimerSettings,
} from '../sound-timer/model/timer-settings';
import {
  settingsTitle,
  summarizeDetails,
  summarizeSettings,
} from '../sound-timer/model/timer-summary';
import { TimerPresets } from '../sound-timer/services/timer-presets';
import { TimerStarter } from '../sound-timer/services/timer-starter';
import { timerSegments } from '../sound-timer/workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../sound-timer/workout-timeline/workout-timeline';
import { InstallHint } from './install-hint/install-hint';

/** Start page for single timers: the last one within one tap, then favorites and recent ones. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, Icon, InstallHint, PageHeader, WorkoutTimeline],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly presets = inject(TimerPresets);
  private readonly starter = inject(TimerStarter);
  private readonly router = inject(Router);

  protected readonly t = inject(I18n).t;

  /** The last used timer, or the default one on the first visit. */
  protected readonly quickStart = computed(() => {
    const settings = this.presets.history()[0]?.settings ?? DEFAULT_TIMER_SETTINGS;
    const favorite = this.favoriteFor(settings);
    return { ...this.describe(settings), name: favorite?.name, settings };
  });

  /** Favorites by group; groups without favorites are left out. */
  protected readonly favoriteSections = computed(() => {
    const sections = groupFavorites(this.presets.favorites(), this.presets.groups());
    const hasGroups = sections.some((section) => section.group);
    return sections.map((section) => ({
      id: section.group?.id ?? '',
      // Ungrouped favorites only need a heading to set them apart from groups.
      heading: section.group?.name ?? (hasGroups ? this.t().presets.ungrouped : undefined),
      favorites: section.favorites.map((favorite) => ({
        id: favorite.id,
        name: favorite.name,
        description: favorite.description,
        ...this.describe(favorite.settings),
      })),
    }));
  });

  /** Recently used timers, without the quick start and the ones already listed as a favorite. */
  protected readonly recent = computed(() =>
    this.presets
      .history()
      .slice(1)
      .filter((entry) => !this.favoriteFor(entry.settings))
      .map((entry) => ({ id: entry.id, ...this.describe(entry.settings) })),
  );

  protected start(settings: TimerSettings, name?: string): void {
    this.starter.startTimer(settings, name);
  }

  /** Opens the setup screen with this configuration, so it can be reviewed before starting. */
  protected open(settings: TimerSettings): void {
    this.presets.load(settings);
    void this.router.navigateByUrl('/timer');
  }

  protected createTimer(): void {
    this.open(DEFAULT_TIMER_SETTINGS);
  }

  private describe(settings: TimerSettings) {
    return {
      title: settingsTitle(settings, this.t()),
      summary: summarizeSettings(settings, this.t()),
      details: summarizeDetails(settings, this.t()),
      segments: timerSegments(settings),
      settings,
    };
  }

  private favoriteFor(settings: TimerSettings) {
    return this.presets
      .favorites()
      .find((favorite) => sameTimerSettings(favorite.settings, settings));
  }
}
