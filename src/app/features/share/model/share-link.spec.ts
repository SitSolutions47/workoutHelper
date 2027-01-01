import { dataFromLink, decodeFromLink, encodeForLink, fromBase64, toBase64 } from './share-link';

describe('share link encoding', () => {
  const value = { name: 'Boxen für Anfänger 🥊', list: Array.from({ length: 50 }, (_, i) => i) };

  it('survives the round trip and only uses characters that are safe in links', async () => {
    const text = await encodeForLink(value);

    expect(text).toMatch(/^[\w-]+$/);
    expect(await decodeFromLink(text)).toEqual(value);
  });

  it('works without compression in older browsers', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    Reflect.deleteProperty(globalThis, 'CompressionStream');
    const text = await encodeForLink(value);
    vi.unstubAllGlobals();

    expect(text[0]).toBe('p');
    expect(await decodeFromLink(text)).toEqual(value);
  });

  it('rejects damaged data', async () => {
    const text = await encodeForLink(value);

    await expect(decodeFromLink(text.slice(0, 30))).rejects.toThrow();
    await expect(decodeFromLink('%%%')).rejects.toThrow();
  });
});

describe('dataFromLink', () => {
  it('finds the data in a link, also within other text', () => {
    expect(dataFromLink('https://example.org/app/#share=pabc')).toBe('pabc');
    expect(dataFromLink('Mein Timer: https://example.org/#share=pabc\n')).toBe('pabc');
    expect(dataFromLink('https://example.org/')).toBeUndefined();
    expect(dataFromLink('https://example.org/#share=')).toBeUndefined();
  });
});

describe('base64', () => {
  it('handles large binary data', () => {
    const data = Uint8Array.from({ length: 100_000 }, (_, i) => i % 251);
    expect(fromBase64(toBase64(data))).toEqual(data);
  });
});
