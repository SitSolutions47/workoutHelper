import {
  LOG_LIMITS,
  LogEntry,
  groupByMonth,
  parseLogEntry,
  startOfWeek,
  sumEntries,
  weekDays,
} from './log-entry';

function entry(startedAt: Date, changes: Partial<LogEntry> = {}): LogEntry {
  return {
    id: startedAt.toISOString(),
    startedAt: startedAt.getTime(),
    source: 'timer',
    title: 'Training',
    seconds: 600,
    rounds: 3,
    plannedRounds: 3,
    note: '',
    details: [],
    ...changes,
  };
}

describe('startOfWeek', () => {
  it('is Monday, also on Sundays and across months', () => {
    const monday = new Date(2026, 5, 29);
    expect(startOfWeek(new Date(2026, 5, 29, 0, 0))).toEqual(monday);
    expect(startOfWeek(new Date(2026, 6, 2, 12))).toEqual(monday);
    expect(startOfWeek(new Date(2026, 6, 5, 23, 59))).toEqual(monday);
  });
});

describe('weekDays', () => {
  it('marks today and the days with a training', () => {
    const days = weekDays(
      [entry(new Date(2026, 5, 29, 18)), entry(new Date(2026, 6, 1, 7))],
      new Date(2026, 5, 29),
      new Date(2026, 6, 2, 12),
    );

    expect(days.map((day) => day.trained)).toEqual([true, false, true, false, false, false, false]);
    expect(days.findIndex((day) => day.isToday)).toBe(3);
  });
});

describe('groupByMonth', () => {
  it('lists months and their trainings newest first', () => {
    const groups = groupByMonth([
      entry(new Date(2026, 5, 3)),
      entry(new Date(2026, 6, 1)),
      entry(new Date(2026, 5, 20)),
      entry(new Date(2025, 6, 1)),
    ]);

    expect(groups.map((group) => [group.month.getFullYear(), group.month.getMonth()])).toEqual([
      [2026, 6],
      [2026, 5],
      [2025, 6],
    ]);
    expect(groups[1].entries.map(({ startedAt }) => new Date(startedAt).getDate())).toEqual([
      20, 3,
    ]);
  });
});

describe('sumEntries', () => {
  it('adds up time and rounds', () => {
    const day = new Date(2026, 5, 3);
    expect(sumEntries([entry(day), entry(day, { seconds: 60, rounds: 1 })])).toEqual({
      trainings: 2,
      seconds: 660,
      rounds: 4,
    });
  });
});

describe('parseLogEntry', () => {
  it('reads back what was stored', () => {
    const stored = entry(new Date(2026, 5, 3), {
      note: 'Jab besser',
      effort: 4,
      details: [{ label: 'Gewicht', value: '72 kg' }],
    });
    expect(parseLogEntry(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it('repairs what it can and rejects the rest', () => {
    const parsed = parseLogEntry({
      id: 'a',
      startedAt: 1000,
      effort: 9,
      note: 'x'.repeat(5000),
      details: [null, { label: 'Ort' }],
    });

    expect(parsed).toMatchObject({ source: 'manual', seconds: 0, effort: undefined });
    expect(parsed?.note).toHaveLength(LOG_LIMITS.note);
    expect(parsed?.details).toEqual([{ label: 'Ort', value: '' }]);
    expect(parseLogEntry({ id: 'a' })).toBeUndefined();
    expect(parseLogEntry(null)).toBeUndefined();
  });
});
