import { groupItems, moveElement } from './group';

describe('groupItems', () => {
  const boxing = { id: 'g1', name: 'Boxen' };
  const strength = { id: 'g2', name: 'Kraft' };

  it('lists groups in their order, followed by ungrouped items', () => {
    const sections = groupItems(
      [{ id: 'a' }, { id: 'b', groupId: strength.id }, { id: 'c', groupId: boxing.id }],
      [boxing, strength],
    );

    expect(sections.map((s) => [s.group?.name, s.items.map((item) => item.id)])).toEqual([
      ['Boxen', ['c']],
      ['Kraft', ['b']],
      [undefined, ['a']],
    ]);
  });

  it('treats items of a missing group as ungrouped', () => {
    const item = { id: 'a', groupId: 'deleted' };

    expect(groupItems([item], [])).toEqual([{ group: undefined, items: [item] }]);
  });

  it('keeps empty groups but not an empty ungrouped section', () => {
    expect(groupItems([], [boxing])).toEqual([{ group: boxing, items: [] }]);
  });
});

describe('moveElement', () => {
  it('moves an element and ignores positions outside the list', () => {
    const list = ['a', 'b', 'c'];

    expect(moveElement(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveElement(list, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveElement(list, 0, -1)).toBe(list);
    expect(moveElement(list, 2, 3)).toBe(list);
  });
});
