import { fromBase64, toBase64 } from './base64';

describe('base64', () => {
  it('handles large binary data', () => {
    const data = Uint8Array.from({ length: 100_000 }, (_, i) => i % 251);
    expect(fromBase64(toBase64(data))).toEqual(data);
  });
});
