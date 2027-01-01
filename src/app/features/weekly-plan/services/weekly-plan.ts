import { Service, computed, effect, inject, signal } from '@angular/core';
import { CurrentDay } from '../../../core/date/current-day';
import { I18n } from '../../../core/i18n/i18n';
import { createId } from '../../../core/id/create-id';
import { LocalStorage } from '../../../core/storage/local-storage';
import { asNumber, parseList } from '../../../core/storage/parse';
import { StorageProtection } from '../../../core/storage/storage-protection';
import { workoutDuration } from '../../sound-timer/model/timer-settings';
import { totalDuration } from '../../sound-timer/model/workout';
import { Favorites } from '../../sound-timer/services/favorites';
import { TimerStarter } from '../../sound-timer/services/timer-starter';
import { Workouts } from '../../sound-timer/services/workouts';
import { TrainingLog } from '../../training-log/services/training-log';
import { PLAN_LIMITS, PlanItem, itemsOn, parsePlanItem, weekdayOf } from '../model/plan-item';

const PLAN_KEY = 'weekly-plan.v1';
const REMINDER_KEY = 'weekly-plan.reminder.v1';
const DEFAULT_REMINDER_MINUTES = 30;
const MAX_REMINDER_MINUTES = 1440;

/** A planned training with what is known about it right now. */
export interface PlannedTraining {
  readonly item: PlanItem;
  readonly title: string;
  /** 0 when unknown. */
  readonly seconds: number;
  /** Missing if there is nothing to start: no timer, or it was deleted. */
  readonly start?: () => void;
}

/** What the user trains on which day of the week. */
@Service()
export class WeeklyPlan {
  private readonly storage = inject(LocalStorage);
  private readonly protection = inject(StorageProtection);
  private readonly workouts = inject(Workouts);
  private readonly favorites = inject(Favorites);
  private readonly starter = inject(TimerStarter);
  private readonly log = inject(TrainingLog);
  private readonly currentDay = inject(CurrentDay);
  private readonly t = inject(I18n).t;

  private readonly _items = signal(parseList(this.storage.read(PLAN_KEY), parsePlanItem));
  readonly items = this._items.asReadonly();
  readonly isFull = computed(() => this._items().length >= PLAN_LIMITS.items);
  /** How long before a training the calendar reminds of it. */
  readonly reminderMinutes = signal(
    asNumber(this.storage.read(REMINDER_KEY), 0, MAX_REMINDER_MINUTES) ?? DEFAULT_REMINDER_MINUTES,
  );

  /** Today's trainings and whether the log has one of the same name. */
  readonly today = computed(() => {
    const today = this.currentDay.date();
    const done = new Set(
      this.log
        .entries()
        .filter((entry) => new Date(entry.startedAt).toDateString() === today.toDateString())
        .map((entry) => entry.title),
    );
    return itemsOn(this._items(), weekdayOf(today)).map((item) => {
      const training = this.describe(item);
      return { ...training, isDone: done.has(training.title) };
    });
  });

  constructor() {
    effect(() => this.storage.write(PLAN_KEY, this._items()));
    effect(() => this.storage.write(REMINDER_KEY, this.reminderMinutes()));
  }

  describe(item: PlanItem): PlannedTraining {
    const workout = item.kind === 'workout' ? this.workouts.find(item.targetId ?? '') : undefined;
    const favorite = item.kind === 'timer' ? this.favorites.find(item.targetId ?? '') : undefined;
    if (workout) {
      return {
        item,
        title: workout.name,
        seconds: totalDuration(workout),
        ...(workout.steps.length > 0 && { start: () => this.starter.startWorkout(workout) }),
      };
    }
    if (favorite) {
      return {
        item,
        title: favorite.name,
        seconds: workoutDuration(favorite.settings),
        start: () => this.starter.startTimer(favorite.settings, favorite.name),
      };
    }
    return { item, title: item.title || this.t().plan.untitled, seconds: 0 };
  }

  add(item: Omit<PlanItem, 'id'>): void {
    this.protection.request();
    this._items.update((items) => [...items, { ...item, id: createId() }]);
  }

  update(id: string, changes: Omit<PlanItem, 'id'>): void {
    this._items.update((items) =>
      items.map((item) => (item.id === id ? { ...changes, id } : item)),
    );
  }

  /** Returns what to call to undo it. */
  remove(id: string): () => void {
    const before = this._items();
    this._items.set(before.filter((item) => item.id !== id));
    return () => this._items.set(before);
  }
}
