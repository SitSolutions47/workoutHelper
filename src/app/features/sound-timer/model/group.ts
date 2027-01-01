import { asRecord, asText } from '../../../core/storage/parse';

export const GROUP_NAME_LIMIT = 30;

export interface Group {
  readonly id: string;
  readonly name: string;
}

/** A timer or workout that can be sorted into a group. */
export interface Groupable {
  readonly id: string;
  /** Ungrouped when undefined or when the group no longer exists. */
  readonly groupId?: string;
}

export interface Section<Item> {
  /** Undefined for the items without a group. */
  readonly group: Group | undefined;
  readonly items: readonly Item[];
}

/** Sorts items into their groups, in group order, followed by the ungrouped ones if there are any. */
export function groupItems<Item extends Groupable>(
  items: readonly Item[],
  groups: readonly Group[],
): Section<Item>[] {
  const sections: Section<Item>[] = groups.map((group) => ({
    group,
    items: items.filter((item) => item.groupId === group.id),
  }));
  const groupIds = new Set(groups.map((group) => group.id));
  const ungrouped = items.filter(
    (item) => item.groupId === undefined || !groupIds.has(item.groupId),
  );
  return ungrouped.length > 0 ? [...sections, { group: undefined, items: ungrouped }] : sections;
}

/** Moves the element at `from` so it ends up at index `to`. */
export function moveElement<T>(list: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return list;
  }
  const rest = list.filter((_, index) => index !== from);
  return [...rest.slice(0, to), list[from], ...rest.slice(to)];
}

export function parseGroup(value: unknown): Group | undefined {
  const record = asRecord(value);
  return record && typeof record['id'] === 'string' && typeof record['name'] === 'string'
    ? { id: record['id'], name: asText(record['name'], GROUP_NAME_LIMIT) }
    : undefined;
}
