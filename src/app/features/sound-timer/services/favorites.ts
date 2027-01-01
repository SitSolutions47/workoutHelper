import { Service } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { FAVORITE_LIMITS, Favorite, parseFavorite } from '../model/favorite';
import { TimerSettings, copyTimerSettings, withoutSound } from '../model/timer-settings';
import { GroupedList } from './grouped-list';

/** Stores the user's favorite timers. */
@Service()
export class Favorites extends GroupedList<Favorite> {
  constructor() {
    super(
      { items: 'sound-timer.favorites.v1', groups: 'sound-timer.favorite-groups.v1' },
      parseFavorite,
    );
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
