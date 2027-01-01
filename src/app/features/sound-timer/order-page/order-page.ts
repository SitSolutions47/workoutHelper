import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { BackNavigation } from '../../../core/navigation/back-navigation';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Section } from '../model/group';
import { Favorites } from '../services/favorites';
import { ListItem } from '../services/grouped-list';
import { Workouts } from '../services/workouts';

/** Sorts favorites or workouts, also between groups: by dragging, or with the arrow buttons. */
@Component({
  selector: 'app-order-page',
  imports: [CdkDrag, CdkDragHandle, CdkDropList, Icon, PageHeader],
  template: `
    <app-page-header [heading]="t().order.heading" [backLink]="homeLink()">
      <button type="button" class="text-button" (click)="done()">{{ t().common.done }}</button>
    </app-page-header>

    <main class="page">
      <p class="hint">{{ t().order.hint }}</p>

      @for (section of sections(); track section.id) {
        <section class="group" [attr.aria-label]="section.name">
          @if (section.group) {
            <div class="group-header">
              <h2 class="group-title">{{ section.name }}</h2>
              @if (groupCount() > 1) {
                <button
                  type="button"
                  class="icon-button"
                  [attr.data-move]="section.id + 'up'"
                  [attr.aria-label]="t().order.moveUp(section.name)"
                  [disabled]="$first"
                  (click)="moveGroup(section.id, section.name, $index, -1)"
                >
                  <app-icon name="arrow-up" />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [attr.data-move]="section.id + 'down'"
                  [attr.aria-label]="t().order.moveDown(section.name)"
                  [disabled]="$index === groupCount() - 1"
                  (click)="moveGroup(section.id, section.name, $index, 1)"
                >
                  <app-icon name="arrow-down" />
                </button>
              }
            </div>
          } @else if (groupCount() > 0) {
            <div class="group-header">
              <h2 class="group-title">{{ section.name }}</h2>
            </div>
          }
          <ul
            class="list drop-list"
            role="list"
            cdkDropList
            cdkDropListLockAxis="y"
            [id]="section.id"
            [cdkDropListData]="section.group?.id"
            [cdkDropListConnectedTo]="listIds()"
            (cdkDropListDropped)="drop($event)"
          >
            @for (item of section.items; track item.id) {
              <li class="entry" cdkDrag [cdkDragData]="item">
                <span class="name">{{ item.name }}</span>
                <button
                  type="button"
                  class="icon-button"
                  [attr.data-move]="item.id + 'up'"
                  [attr.aria-label]="t().order.moveUp(item.name)"
                  [disabled]="$first && section.isFirst"
                  (click)="moveItem(item, -1)"
                >
                  <app-icon name="arrow-up" />
                </button>
                <button
                  type="button"
                  class="icon-button"
                  [attr.data-move]="item.id + 'down'"
                  [attr.aria-label]="t().order.moveDown(item.name)"
                  [disabled]="$last && section.isLast"
                  (click)="moveItem(item, 1)"
                >
                  <app-icon name="arrow-down" />
                </button>
                <!-- For pointers only: the buttons do the same for everyone else. -->
                <span class="drag-handle" cdkDragHandle><app-icon name="drag-handle" /></span>
              </li>
            } @empty {
              <li class="empty hint">{{ t().order.emptyGroup }}</li>
            }
          </ul>
        </section>
      }
      <p class="visually-hidden" role="status">{{ message() }}</p>
    </main>
  `,
  styles: `
    .drop-list {
      min-height: 3.5rem;
    }
    .entry {
      align-items: center;
      min-height: 3.5rem;
      padding-left: 1rem;
    }
    .name {
      flex: 1;
      min-width: 0;
      padding: 0.5rem 0;
      font-weight: 700;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
    .icon-button {
      width: 2.75rem;
      color: var(--color-text-muted);

      &:disabled {
        visibility: hidden;
      }
      &:focus-visible {
        outline-offset: -3px;
      }
    }
    .empty {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 3.5rem;
      border: 2px dashed var(--color-control-border);
      border-radius: var(--radius);
    }
    // The dragged entry takes its place instead.
    .cdk-drop-list-dragging .empty {
      display: none;
    }
  `,
})
export class OrderPage {
  /** Route data. */
  readonly kind = input.required<'timers' | 'workouts'>();

  private readonly favorites = inject(Favorites);
  private readonly workouts = inject(Workouts);
  private readonly backNavigation = inject(BackNavigation);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(I18n).t;

  private readonly list = computed(() =>
    this.kind() === 'timers' ? this.favorites : this.workouts,
  );
  protected readonly homeLink = computed(() => (this.kind() === 'timers' ? '/' : '/workouts'));
  protected readonly groupCount = computed(() => this.list().groups().length);

  protected readonly sections = computed(() => {
    const sections: Section<ListItem>[] = [...this.list().sections()];
    if (sections.every(({ group }) => group)) {
      // Shown even when empty, so items can be taken out of their group.
      sections.push({ group: undefined, items: [] });
    }
    return sections.map(({ group, items }, index) => ({
      // Used as an element id, which must not start with a digit.
      id: `section-${group?.id ?? 'none'}`,
      name: group?.name ?? this.t().presets.ungrouped,
      group,
      items,
      isFirst: index === 0,
      isLast: index === sections.length - 1,
    }));
  });
  protected readonly listIds = computed(() => this.sections().map(({ id }) => id));
  /** Tells screen readers where a moved item ended up. */
  protected readonly message = signal('');

  protected done(): void {
    this.backNavigation.back(this.homeLink());
  }

  /** The data of each list is the id of its group. */
  protected drop(event: CdkDragDrop<string | undefined, string | undefined, ListItem>): void {
    this.list().move(event.item.data.id, event.container.data, event.currentIndex);
  }

  /** One position up or down; from the end of a group, into the next one. */
  protected moveItem(item: ListItem, offset: 1 | -1): void {
    const sections = this.sections();
    const from = sections.findIndex(({ items }) => items.includes(item));
    const position = sections[from].items.indexOf(item) + offset;
    if (position >= 0 && position < sections[from].items.length) {
      this.list().move(item.id, sections[from].group?.id, position);
    } else {
      this.list().move(item.id, sections[from + offset].group?.id, offset > 0 ? 0 : Infinity);
    }
    const section = this.sections().find(({ items }) => items.some(({ id }) => id === item.id));
    if (section) {
      const index = section.items.findIndex(({ id }) => id === item.id);
      const group = this.groupCount() > 0 ? section.name : undefined;
      this.message.set(this.t().order.moved(item.name, index + 1, section.items.length, group));
    }
    this.keepFocus(item.id, offset);
  }

  protected moveGroup(id: string, name: string, index: number, offset: 1 | -1): void {
    this.list().moveGroup(index, index + offset);
    this.message.set(this.t().order.moved(name, index + offset + 1, this.groupCount()));
    this.keepFocus(id, offset);
  }

  /** Moving the element drops the focus. At either end, only the other button still works. */
  private keepFocus(id: string, offset: 1 | -1): void {
    afterNextRender(
      () => {
        const buttons = [
          ...this.element.nativeElement.querySelectorAll<HTMLButtonElement>('[data-move]'),
        ];
        const [up, down] = ['up', 'down'].map((direction) =>
          buttons.find((button) => button.dataset['move'] === id + direction),
        );
        const [preferred, other] = offset < 0 ? [up, down] : [down, up];
        (preferred?.disabled ? other : preferred)?.focus();
      },
      { injector: this.injector },
    );
  }
}
