import { Service } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { FAVORITE_LIMITS, Favorite, parseFavorite } from '../model/favorite';
import {
  TimerSettings,
  copyTimerSettings,
  sameTimerSettings,
  withoutSound,
} from '../model/timer-settings';
import { GroupedList } from './grouped-list';

export const FAVORITES_KEY = 'sound-timer.favorites.v1';

/** Stores the user's favorite timers. */
@Service()
export class Favorites extends GroupedList<Favorite> {
  constructor() {
    super({ items: FAVORITES_KEY, groups: 'sound-timer.favorite-groups.v1' }, parseFavorite);
  }

  create(
    settings: TimerSettings,
    details: Pick<Favorite, 'name'> & Partial<Pick<Favorite, 'description' | 'groupId'>>,
  ): Favorite {
    const favorite: Favorite = {
      description: '',
      ...details,
      id: createId(),
      settings: copyTimerSettings(settings),
    };
    this.add(favorite);
    return favorite;
  }

  /** The first favorite with exactly these settings. */
  findBySettings(settings: TimerSettings): Favorite | undefined {
    return this.all().find((favorite) => sameTimerSettings(favorite.settings, settings));
  }

  /** Returns a function that undoes it. */
  saveSettings(favorite: Favorite, settings: TimerSettings): () => void {
    this.update(favorite.id, { settings: copyTimerSettings(settings) });
    return () => this.update(favorite.id, { settings: favorite.settings });
  }

  /** Removes a deleted sound from every favorite. */
  forgetSound(soundId: string): void {
    this.updateAll((favorite) => ({
      ...favorite,
      settings: withoutSound(favorite.settings, soundId),
    }));
  }

  protected copy(favorite: Favorite, name: string): Favorite {
    return {
      ...favorite,
      id: createId(),
      name: name.slice(0, FAVORITE_LIMITS.name),
      settings: copyTimerSettings(favorite.settings),
    };
  }
}
