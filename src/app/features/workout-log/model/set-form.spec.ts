import { fromSetForm, readField, toSetForm } from './set-form';

describe('set form', () => {
  it('keeps a set that is only looked at', () => {
    const set = {
      kind: 'work',
      reps: 5,
      weight: 52.5,
      unit: 'kg',
      meters: 5000,
      note: 'eng',
      from: 10,
      to: 45,
    } as const;
    const form = toSetForm(set, ',');
    expect(form).toMatchObject({ weight: '52,5', meters: '5000', took: '0:35' });
    expect(fromSetForm(form, set)).toEqual(set);
  });

  it('moves the end of the set when its duration is changed', () => {
    const set = { kind: 'work', from: 10, to: 300 } as const;
    expect(fromSetForm({ ...toSetForm(set, ','), took: '40' }, set)).toMatchObject({ to: 50 });
  });

  it('drops emptied values', () => {
    const set = { kind: 'work', reps: 5, weight: 50, unit: 'kg' } as const;
    expect(fromSetForm({ ...toSetForm(set, ','), weight: '' }, set)).toEqual({
      kind: 'work',
      reps: 5,
    });
  });

  it('reads numbers and times the way people type them', () => {
    expect(readField('weight', '52,5')).toBe(52.5);
    expect(readField('weight', '52.5')).toBe(52.5);
    expect(readField('seconds', '90')).toBe(90);
    expect(readField('seconds', '1:30')).toBe(90);
    expect(readField('reps', '')).toBeUndefined();
    for (const wrong of ['viel', '-3', '2,5', '0', '1000']) {
      expect(readField('reps', wrong)).toBeNull();
    }
    expect(readField('seconds', '1:75')).toBeNull();
  });
});
