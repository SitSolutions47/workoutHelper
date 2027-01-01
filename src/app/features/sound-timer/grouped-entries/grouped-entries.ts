import { Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { LongPress } from '../../../shared/long-press/long-press';
import { ListActions } from '../list-actions/list-actions';
import { GroupedList, ListItem } from '../services/grouped-list';
import { TimelineSegment } from '../workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../workout-timeline/workout-timeline';

export interface EntryDescription {
  readonly summary: string;
  readonly segments: readonly TimelineSegment[];
}

/** The favorites or workouts under their groups, each with a button to start it and a menu. */
@Component({
  selector: 'app-grouped-entries',
  imports: [Icon, LongPress, WorkoutTimeline],
  template: `
    @for (section of sections(); track section.group?.id ?? '') {
      <div class="group">
        @if (section.group; as group) {
          <div class="group-header" (appLongPress)="actions().openGroupMenu(group)">
            <h3 class="group-title" [attr.aria-level]="headingLevel()">{{ group.name }}</h3>
            <button
              type="button"
              class="icon-button"
              aria-haspopup="dialog"
              [attr.aria-label]="t().list.groupOptions(group.name)"
              (click)="actions().openGroupMenu(group)"
            >
              <app-icon name="more" />
            </button>
          </div>
        } @else if (sections().length > 1) {
          <!-- Only needed to set these apart from the groups. -->
          <div class="group-header">
            <h3 class="group-title" [attr.aria-level]="headingLevel()">
              {{ t().presets.ungrouped }}
            </h3>
          </div>
        }
        @if (section.entries.length > 0) {
          <ul class="list" role="list">
            @for (entry of section.entries; track entry.item.id) {
              <li class="entry" (appLongPress)="actions().openItemMenu(entry.item)">
                <button type="button" class="entry-main" (click)="opened.emit(entry.item)">
                  <span class="entry-title">{{ entry.item.name }}</span>
                  @if (entry.item.description) {
                    <span class="entry-text">{{ entry.item.description }}</span>
                  }
                  <span class="entry-meta">{{ entry.summary }}</span>
                  <app-workout-timeline [segments]="entry.segments" />
                </button>
                <button
                  type="button"
                  class="entry-more"
                  aria-haspopup="dialog"
                  [attr.aria-label]="t().list.options(entry.item.name)"
                  (click)="actions().openItemMenu(entry.item)"
                >
                  <app-icon name="more" />
                </button>
                @if (entry.segments.length > 0) {
                  <button
                    type="button"
                    class="entry-play"
                    [attr.aria-label]="t().common.start(entry.item.name)"
                    (click)="started.emit(entry.item)"
                  >
                    <app-icon name="play" />
                  </button>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="hint">{{ t().list.emptyGroup }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
  `,
})
export class GroupedEntries<Item extends ListItem> {
  readonly list = input.required<GroupedList<Item>>();
  readonly actions = input.required<ListActions<Item>>();
  readonly describe = input.required<(item: Item) => EntryDescription>();
  /** Depends on the headings above the list. */
  readonly headingLevel = input(3);

  readonly opened = output<Item>();
  readonly started = output<Item>();

  protected readonly t = inject(I18n).t;
  protected readonly sections = computed(() =>
    this.list()
      .sections()
      .map(({ group, items }) => ({
        group,
        entries: items.map((item) => ({ item, ...this.describe()(item) })),
      })),
  );
}
