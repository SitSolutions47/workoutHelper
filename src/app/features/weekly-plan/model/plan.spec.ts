import { CalendarEvent, buildCalendar } from './calendar-file';
import { PlanItem, itemsOn, parsePlanItem, weekdayOf } from './plan-item';

const item = (changes: Partial<PlanItem>): PlanItem => ({
  id: 'a',
  day: 0,
  kind: 'other',
  title: 'Running',
  time: '',
  ...changes,
});

describe('weekly plan', () => {
  it('starts weeks on Monday', () => {
    expect(weekdayOf(new Date(2027, 0, 4))).toBe(0);
    expect(weekdayOf(new Date(2027, 0, 3))).toBe(6);
  });

  it('sorts a day by time, with items without a time last', () => {
    const items = [
      item({ id: 'none' }),
      item({ id: 'late', time: '19:00' }),
      item({ id: 'early', time: '07:30' }),
      item({ id: 'other day', day: 3 }),
    ];
    expect(itemsOn(items, 0).map(({ id }) => id)).toEqual(['early', 'late', 'none']);
  });

  it('repairs or rejects what it cannot read', () => {
    const stored = item({ kind: 'workout', targetId: 'w1', time: '18:30' });
    expect(parsePlanItem(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(parsePlanItem({ ...stored, time: '25:99' })?.time).toBe('');
    expect(parsePlanItem({ ...stored, kind: 'party' })).toBeUndefined();
    expect(parsePlanItem('x')).toBeUndefined();
  });
});

describe('buildCalendar', () => {
  // A Friday afternoon.
  const now = new Date(2027, 0, 1, 16, 0);
  const options = { now, reminderMinutes: 30, url: 'https://example.org/' };
  const event = (changes: Partial<CalendarEvent>): CalendarEvent => ({
    id: 'e1',
    day: 0,
    time: '18:30',
    title: 'Technik',
    seconds: 2940,
    ...changes,
  });
  const lines = (changes: Partial<CalendarEvent>) =>
    buildCalendar([event(changes)], options).split('\r\n');

  it('repeats every week from the next time on, with a reminder', () => {
    expect(lines({})).toEqual(
      expect.arrayContaining([
        'UID:e1@workout-helper',
        'DTSTART:20270104T183000',
        'DURATION:PT49M',
        'RRULE:FREQ=WEEKLY',
        'SUMMARY:Technik',
        'TRIGGER:-PT30M',
      ]),
    );
  });

  it('only starts today if the time is still to come', () => {
    expect(lines({ day: 4, time: '18:30' })).toContain('DTSTART:20270101T183000');
    expect(lines({ day: 4, time: '15:00' })).toContain('DTSTART:20270108T150000');
  });

  it('escapes and folds long names', () => {
    const title = `Kraft; Ausdauer, ${'ü'.repeat(80)}`;
    const text = lines({ title });
    expect(text.find((line) => line.startsWith('SUMMARY'))).toContain('Kraft\\; Ausdauer\\,');
    const bytes = text.map((line) => new TextEncoder().encode(line).length);
    expect(Math.max(...bytes)).toBeLessThanOrEqual(75);
  });
});
