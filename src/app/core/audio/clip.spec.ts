import { audibleRange, encodeWav } from './clip';

describe('audibleRange', () => {
  const rate = 1000;

  it('cuts silence around the sound but keeps a little padding', () => {
    const samples = new Float32Array(3000);
    samples.fill(0.5, 1000, 2000);

    const range = audibleRange(samples, rate);

    expect(range.start).toBeCloseTo(0.95, 2);
    expect(range.end).toBeCloseTo(2.05, 2);
  });

  it('never reaches beyond the recording', () => {
    expect(audibleRange(new Float32Array(100).fill(0.5), rate)).toEqual({ start: 0, end: 0.1 });
  });

  it('is empty for silence', () => {
    expect(audibleRange(new Float32Array(100).fill(0.001), rate)).toEqual({ start: 0, end: 0 });
  });
});

describe('encodeWav', () => {
  it('writes a valid mono file and limits loud samples', () => {
    const view = new DataView(encodeWav(Float32Array.of(0, 1, -2), 24000));
    const text = (offset: number) =>
      String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(offset + i)));

    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint32(4, true)).toBe(view.byteLength - 8);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint32(40, true)).toBe(6);
    expect([44, 46, 48].map((offset) => view.getInt16(offset, true))).toEqual([0, 32767, -32767]);
  });
});
