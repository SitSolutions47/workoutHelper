import { Component, computed, inject, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { NameDialog } from '../../../shared/name-dialog/name-dialog';
import { PageHeader } from '../../../shared/page-header/page-header';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { FavoriteDialog, FavoriteDialogResult } from '../favorite-dialog/favorite-dialog';
import { FAVORITE_LIMITS, Favorite, FavoriteGroup, groupFavorites } from '../model/favorite';
import { TimerSettings } from '../model/timer-settings';
import { summarizeSettings } from '../model/timer-summary';
import { TimerPresets } from '../services/timer-presets';
import { timerSegments } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

@Component({
  selector: 'app-timer-presets-page',
  imports: [Icon, PageHeader, FavoriteDialog, NameDialog, ShareDialog, WorkoutTimeline],
  templateUrl: './timer-presets-page.html',
  styleUrl: './timer-presets-page.scss',
})
export class TimerPresetsPage {
  private readonly presets = inject(TimerPresets);
  private readonly i18n = inject(I18n);
  private readonly backNavigation = inject(BackNavigation);
  private readonly toaster = inject(Toaster);

  protected readonly t = this.i18n.t;

  protected readonly sections = computed(() => {
    const groups = this.presets.groups();
    return groupFavorites(this.presets.favorites(), groups, true).map((section) => ({
      group: section.group,
      // Ungrouped favorites only need a heading to set them apart from groups.
      heading: section.group?.name ?? (groups.length > 0 ? this.t().presets.ungrouped : undefined),
      favorites: section.favorites.map((favorite) => ({
        favorite,
        summary: summarizeSettings(favorite.settings, this.t()),
        segments: timerSegments(favorite.settings),
      })),
    }));
  });

  private readonly dateFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { dateStyle: 'medium', timeStyle: 'short' }),
  );
  protected readonly history = computed(() =>
    this.presets.history().map((entry) => ({
      entry,
      summary: summarizeSettings(entry.settings, this.t()),
      usedAt: this.dateFormat().format(entry.usedAt),
    })),
  );

  private readonly favoriteDialog = viewChild.required(FavoriteDialog);
  private readonly groupDialog = viewChild.required(NameDialog);
  protected readonly limits = FAVORITE_LIMITS;
  private readonly shareDialog = viewChild.required(ShareDialog);

  private editingFavoriteId: string | undefined;
  /** Undefined while the group dialog creates a new group. */
  private renamingGroupId: string | undefined;

  protected apply(settings: TimerSettings): void {
    this.presets.load(settings);
    this.backNavigation.back('/timer');
  }

  protected edit(favorite: Favorite): void {
    this.editingFavoriteId = favorite.id;
    this.favoriteDialog().open(favorite, 'edit');
  }

  protected saveFavorite(result: FavoriteDialogResult): void {
    if (this.editingFavoriteId) {
      this.presets.updateFavorite(this.editingFavoriteId, {
        name: result.name,
        description: result.description,
        groupId: this.presets.resolveGroup(result.group),
      });
    }
  }

  protected share(favorite: Favorite): void {
    const { name, description, settings } = favorite;
    this.shareDialog().open({ kind: 'timer', name, description, settings });
  }

  protected remove(favorite: Favorite): void {
    const index = this.presets.removeFavorite(favorite.id);
    if (index >= 0) {
      this.offerUndo(this.t().presets.deleted(favorite.name), () =>
        this.presets.restoreFavorite(favorite, index),
      );
    }
  }

  protected createGroup(): void {
    this.renamingGroupId = undefined;
    this.openGroupDialog(this.t().presets.createGroupTitle);
  }

  protected renameGroup(group: FavoriteGroup): void {
    this.renamingGroupId = group.id;
    this.openGroupDialog(this.t().presets.renameGroupTitle, group.name);
  }

  protected saveGroup(name: string): void {
    if (this.renamingGroupId) {
      this.presets.renameGroup(this.renamingGroupId, name);
    } else {
      this.presets.addGroup(name);
    }
  }

  protected removeGroup(group: FavoriteGroup): void {
    const removed = this.presets.removeGroup(group.id);
    if (removed) {
      this.offerUndo(this.t().presets.groupDeleted(group.name), () =>
        this.presets.restoreGroup(removed),
      );
    }
  }

  private openGroupDialog(title: string, name?: string): void {
    const { groupNameLabel, groupNameRequired } = this.t().presets;
    this.groupDialog().open({ title, name, label: groupNameLabel, required: groupNameRequired });
  }

  private offerUndo(message: string, undo: () => void): void {
    this.toaster.show({
      message,
      action: { label: this.t().common.undo, run: undo },
      focusAction: true,
    });
  }
}
