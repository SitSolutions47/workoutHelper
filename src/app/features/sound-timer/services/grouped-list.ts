import { Signal, computed, effect, inject, signal } from '@angular/core';
import { createId } from '../../../core/id/create-id';
import { LocalStorage } from '../../../core/storage/local-storage';
import { parseList } from '../../../core/storage/parse';
import { StorageProtection } from '../../../core/storage/storage-protection';
import { Group, Groupable, Section, groupItems, moveElement, parseGroup } from '../model/group';

/** What favorites and workouts have in common. */
export interface ListItem extends Groupable {
  readonly name: string;
  readonly description: string;
}

/** What {@link GroupedList.removeGroup} changed, so it can be undone. */
export interface RemovedGroup {
  readonly group: Group;
  readonly index: number;
  /** Items that were in the group and are ungrouped now. */
  readonly itemIds: readonly string[];
}

/** A stored list that the user sorts and groups. Every change is saved right away. */
export abstract class GroupedList<Item extends ListItem> {
  private readonly _all;
  private readonly _groups;
  private readonly protection = inject(StorageProtection);

  /** All items. Within a group, they keep the order they have here. */
  readonly all: Signal<readonly Item[]>;
  readonly groups: Signal<readonly Group[]>;
  readonly sections: Signal<readonly Section<Item>[]>;

  protected constructor(
    keys: { readonly items: string; readonly groups: string },
    parseItem: (value: unknown) => Item | undefined,
  ) {
    const storage = inject(LocalStorage);
    this._all = signal<readonly Item[]>(parseList(storage.read(keys.items), parseItem));
    this._groups = signal<readonly Group[]>(parseList(storage.read(keys.groups), parseGroup));
    this.all = this._all.asReadonly();
    this.groups = this._groups.asReadonly();
    this.sections = computed(() => groupItems(this._all(), this._groups()));
    effect(() => storage.write(keys.items, this._all()));
    effect(() => storage.write(keys.groups, this._groups()));
  }

  /** An independent copy with new ids. */
  protected abstract copy(item: Item, name: string): Item;

  find(id: string): Item | undefined {
    return this._all().find((item) => item.id === id);
  }

  add(item: Item, index = 0): void {
    this.protection.request();
    this._all.update((all) => [...all.slice(0, index), item, ...all.slice(index)]);
  }

  update(id: string, changes: Partial<Omit<Item, 'id'>>): void {
    this.updateAll((item) => (item.id === id ? { ...item, ...changes } : item));
  }

  /** Adds a copy right after the original. */
  duplicate(item: Item, name: string): Item {
    const copy = this.copy(item, name);
    this.add(copy, this._all().findIndex(({ id }) => id === item.id) + 1);
    return copy;
  }

  /** Returns the removed item's index, so it can be added back there, or -1 if not found. */
  remove(id: string): number {
    const index = this._all().findIndex((item) => item.id === id);
    if (index >= 0) {
      this._all.update((all) => all.filter((item) => item.id !== id));
    }
    return index;
  }

  /** Moves an item to a position within a group, or to the group's end. */
  move(id: string, groupId: string | undefined, position = Infinity): void {
    const item = this.find(id);
    if (!item) {
      return;
    }
    const others = this._all().filter((other) => other.id !== id);
    const inGroup =
      groupItems(others, this._groups()).find(({ group }) => group?.id === groupId)?.items ?? [];
    const next = inGroup[position];
    const last = inGroup.at(-1);
    // Positions in the whole list follow from the neighbor in the group.
    const index = next ? others.indexOf(next) : last ? others.indexOf(last) + 1 : others.length;
    this._all.set([...others.slice(0, index), { ...item, groupId }, ...others.slice(index)]);
  }

  addGroup(name: string): Group {
    const group: Group = { id: createId(), name };
    this._groups.update((groups) => [...groups, group]);
    return group;
  }

  /**
   * Adds a group of items that come with the app, at the end. Unlike for the user's own ones, this
   * doesn't ask the browser to protect the data, as some browsers show a question then.
   */
  addProvided(groupName: string, items: readonly Item[]): void {
    const { id: groupId } = this.addGroup(groupName);
    this._all.update((all) => [...all, ...items.map((item) => ({ ...item, groupId }))]);
  }

  renameGroup(id: string, name: string): void {
    this._groups.update((groups) =>
      groups.map((group) => (group.id === id ? { ...group, name } : group)),
    );
  }

  moveGroup(from: number, to: number): void {
    this._groups.update((groups) => moveElement(groups, from, to));
  }

  /** Deletes a group; its items are kept without a group. */
  removeGroup(id: string): RemovedGroup | undefined {
    const index = this._groups().findIndex((group) => group.id === id);
    if (index < 0) {
      return undefined;
    }
    const group = this._groups()[index];
    const itemIds = this._all()
      .filter((item) => item.groupId === id)
      .map((item) => item.id);
    this._groups.update((groups) => groups.filter((other) => other.id !== id));
    this.updateAll((item) => (item.groupId === id ? { ...item, groupId: undefined } : item));
    return { group, index, itemIds };
  }

  restoreGroup({ group, index, itemIds }: RemovedGroup): void {
    this._groups.update((groups) => [...groups.slice(0, index), group, ...groups.slice(index)]);
    this.updateAll((item) => (itemIds.includes(item.id) ? { ...item, groupId: group.id } : item));
  }

  protected updateAll(change: (item: Item) => Item): void {
    this._all.update((all) => all.map(change));
  }
}
