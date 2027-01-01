import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LogEntry } from '../model/log-entry';
import { TrainingLog } from '../services/training-log';
import { LogEntryPage } from './log-entry-page';

describe('LogEntryPage', () => {
  let log: TrainingLog;

  async function open(id?: string) {
    const fixture = TestBed.createComponent(LogEntryPage);
    fixture.componentRef.setInput('id', id);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const type = async (selector: string, value: string) => {
      const field = element.querySelector<HTMLInputElement>(selector);
      if (!field) {
        throw new Error(`No ${selector}`);
      }
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { fixture, element, type };
  }

  const record = (): LogEntry => {
    const entry = log.record({
      startedAt: new Date(2026, 5, 3, 18, 30, 15).getTime(),
      source: 'timer',
      title: 'Sparring',
      seconds: 1234,
      rounds: 3,
      plannedRounds: 5,
    });
    if (!entry) {
      throw new Error('Not recorded');
    }
    return entry;
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'log', children: [] }])] });
    log = TestBed.inject(TrainingLog);
  });

  it('saves notes, effort and details, and keeps the exact time and date', async () => {
    const entry = record();
    const { fixture, element, type } = await open(entry.id);
    expect(log.find(entry.id)).toEqual(entry);

    await type('textarea', 'Deckung höher halten');
    element.querySelectorAll<HTMLInputElement>('input[type=radio]')[3].click();
    [...element.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Angabe hinzufügen'))
      ?.click();
    await fixture.whenStable();
    await type('.detail input', 'Gewicht');
    await type('.detail input:nth-of-type(2)', '72 kg');

    expect(log.find(entry.id)).toEqual({
      ...entry,
      note: 'Deckung höher halten',
      effort: 4,
      details: [{ label: 'Gewicht', value: '72 kg' }],
    });
  });

  it('adds a new training with the first change only', async () => {
    const { type } = await open();
    expect(log.entries()).toEqual([]);

    await type('textarea', 'Sch');
    await type('textarea', 'Schwimmen');

    expect(log.entries()).toHaveLength(1);
    expect(log.entries()[0]).toMatchObject({ source: 'manual', note: 'Schwimmen', seconds: 3600 });
  });

  it('adds a new training without changes when it is confirmed', async () => {
    const { element } = await open();
    element.querySelector<HTMLButtonElement>('.done')?.click();

    expect(log.entries()).toHaveLength(1);
  });
});
