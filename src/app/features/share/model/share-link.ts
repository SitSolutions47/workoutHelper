import { fromBase64, toBase64 } from '../../../core/files/base64';

/** Marks the shared data in a link: `…/workoutHelper/#share=<data>`. */
export const SHARE_PARAMETER = 'share=';
/** Marks an invitation to run the same timer: `…/workoutHelper/#sync=<data>`. */
export const SYNC_PARAMETER = 'sync=';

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

/** The data behind a parameter in a link, or undefined when there is none. */
export function dataFromLink(link: string, parameter = SHARE_PARAMETER): string | undefined {
  const start = link.indexOf(`#${parameter}`);
  const data = start < 0 ? '' : link.slice(start + parameter.length + 1).trim();
  return data === '' ? undefined : data;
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
