import { silentWav } from './silence';

describe('silentWav', () => {
  it('is a valid file of the given length', async () => {
    const wav = silentWav(0.5);
    expect(wav.size).toBe(44 + 4000);
    const bytes = new Uint8Array(await wav.arrayBuffer());
    expect(String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 16))).toBe(
      'RIFFWAVEfmt ',
    );
    expect(bytes.subarray(44).every((sample) => sample === 128)).toBe(true);
  });
});
