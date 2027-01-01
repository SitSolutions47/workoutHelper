import { Component, computed, inject, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n';
import { Toaster } from '../../core/toast/toaster';
import { Icon } from '../../shared/icon/icon';
import { LongPress } from '../../shared/long-press/long-press';
import { MenuOption } from '../../shared/options-menu/options-menu';
import { PageHeader } from '../../shared/page-header/page-header';
import { SharedEntry } from '../share/model/shared-item';
import { GroupedEntries } from '../sound-timer/grouped-entries/grouped-entries';
import { ListActions } from '../sound-timer/list-actions/list-actions';
import { Favorite } from '../sound-timer/model/favorite';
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
import { Favorites } from '../sound-timer/services/favorites';
import { TimerPresets } from '../sound-timer/services/timer-presets';
import { TimerStarter } from '../sound-timer/services/timer-starter';
import { timerSegments } from '../sound-timer/workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../sound-timer/workout-timeline/workout-timeline';
import { InstallHint } from './install-hint/install-hint';

/** A timer that isn't a favorite. */
interface RecentTimer {
  /** Missing for the default timer, which was never used. */
  readonly id?: string;
  readonly title: string;
  readonly settings: TimerSettings;
}

/** Start page for single timers: the last one within one tap, then favorites and recent ones. */
@Component({
  selector: 'app-home',
  imports: [
    RouterLink,
    GroupedEntries,
    Icon,
    InstallHint,
    ListActions,
    LongPress,
    PageHeader,
    WorkoutTimeline,
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly presets = inject(TimerPresets);
  protected readonly favorites = inject(Favorites);
  private readonly starter = inject(TimerStarter);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  protected readonly t = inject(I18n).t;

  /** The last used timer, or the default one on the first visit. */
  protected readonly quickStart = computed(() => {
    const last = this.presets.history()[0];
    const settings = last?.settings ?? DEFAULT_TIMER_SETTINGS;
    const favorite = this.favoriteFor(settings);
    return { ...this.describe(settings), id: last?.id, name: favorite?.name, favorite };
  });

  protected readonly hasFavorites = computed(
    () => this.favorites.all().length + this.favorites.groups().length > 0,
  );
  protected readonly describeFavorite = computed(() => {
    const t = this.t();
    return ({ settings }: Favorite) => ({
      summary: summarizeSettings(settings, t),
      segments: timerSegments(settings),
    });
  });

  /** Recently used timers, without the quick start and the ones already listed as a favorite. */
  protected readonly recent = computed(() =>
    this.presets
      .history()
      .slice(1)
      .filter((entry) => !this.favoriteFor(entry.settings))
      .map((entry) => ({ id: entry.id, ...this.describe(entry.settings) })),
  );

  private readonly actions = viewChild.required<ListActions<Favorite>>(ListActions);

  protected readonly toShared = ({ name, description, settings }: Favorite): SharedEntry => ({
    kind: 'timer',
    name,
    description,
    settings,
  });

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

  protected openQuickMenu(): void {
    const quick = this.quickStart();
    if (quick.favorite) {
      this.actions().openItemMenu(quick.favorite);
    } else {
      this.openRecentMenu(quick);
    }
  }

  protected openRecentMenu({ id, title, settings }: RecentTimer): void {
    const t = this.t();
    this.actions().openMenu(title, [
      {
        icon: 'star-outline',
        label: t.list.addFavorite,
        run: () =>
          this.actions().askDetails(t.presets.saveTitle, title, (details) => {
            this.favorites.create(settings, details);
            this.toaster.show({ message: t.timer.favoriteSaved(details.name) });
          }),
      },
      {
        icon: 'share',
        label: t.common.share,
        run: () => this.actions().share({ kind: 'timer', name: title, description: '', settings }),
      },
      ...(id ? [this.removeOption(id)] : []),
    ]);
  }

  private removeOption(id: string): MenuOption {
    const t = this.t();
    return {
      icon: 'delete',
      label: t.list.removeRecent,
      isDanger: true,
      run: () => {
        const undo = this.presets.removeFromHistory(id);
        this.toaster.show({
          message: t.list.removedRecent,
          action: { label: t.common.undo, run: undo },
          focusAction: true,
        });
      },
    };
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
    return this.favorites.all().find((favorite) => sameTimerSettings(favorite.settings, settings));
  }
}
