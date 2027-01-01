/** Marks the shared data in a link: `…/workoutHelper/#share=<data>`. */
export const SHARE_PARAMETER = 'share=';

/** First character of the data, so links stay readable if the encoding ever changes. */
const COMPRESSED = 'z';
const PLAIN = 'p';

/** Packs JSON data into text that fits into a link or QR code. */
export async function encodeForLink(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  if (!('CompressionStream' in globalThis)) {
    return PLAIN + toBase64Url(json);
  }
  return COMPRESSED + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

/** Reads {@link encodeForLink}'s text. Rejects when it's damaged or isn't such a text. */
export async function decodeFromLink(text: string): Promise<unknown> {
  const data = fromBase64(text.slice(1).replaceAll('-', '+').replaceAll('_', '/'));
  const json =
    text[0] === COMPRESSED ? await pipe(data, new DecompressionStream('deflate-raw')) : data;
  return JSON.parse(new TextDecoder().decode(json));
}

/** The shared data in a link, or undefined when there is none. */
export function dataFromLink(link: string): string | undefined {
  const start = link.indexOf(`#${SHARE_PARAMETER}`);
  const data = start < 0 ? '' : link.slice(start + SHARE_PARAMETER.length + 1).trim();
  return data === '' ? undefined : data;
}

export function toBase64(data: Uint8Array): string {
  let binary = '';
  // In slices: too many arguments at once overflow the stack.
  for (let i = 0; i < data.length; i += 0x8000) {
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

function toBase64Url(data: Uint8Array): string {
  return toBase64(data).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function pipe(
  data: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Response(data).body?.pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
