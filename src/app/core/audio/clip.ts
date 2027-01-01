/** Rate clips are stored with: clear enough for speech and signals, and small. */
const CLIP_RATE = 24000;
/** Level below which the start and end of a recording count as silence. */
const SILENCE = 0.02;
/** Kept around the sound, so soft beginnings and endings aren't cut off. */
const PADDING_SECONDS = 0.05;
const WAV_HEADER_BYTES = 44;

export interface AudioClip {
  /** A mono WAV file. */
  readonly data: ArrayBuffer;
  readonly seconds: number;
}

/**
 * Turns a recording or an audio file into a short clip: decoded, without silence around it, cut to
 * `maxSeconds` and as a small mono file every browser can play. Rejects when it isn't audio.
 */
export async function createClip(file: Blob, maxSeconds: number): Promise<AudioClip> {
  const data = await file.arrayBuffer();
  const decoded = await new OfflineAudioContext(1, 1, CLIP_RATE).decodeAudioData(data);
  const sound = audibleRange(decoded.getChannelData(0), decoded.sampleRate);
  const seconds = Math.min(maxSeconds, sound.end - sound.start);
  if (seconds <= 0) {
    throw new Error('The recording is silent.');
  }
  const context = new OfflineAudioContext(1, Math.ceil(seconds * CLIP_RATE), CLIP_RATE);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start(0, sound.start);
  const rendered = await context.startRendering();
  return { data: encodeWav(rendered.getChannelData(0), CLIP_RATE), seconds };
}

/** Start and end of the audible part in seconds; both 0 when everything is silent. */
export function audibleRange(
  samples: Float32Array,
  sampleRate: number,
): { readonly start: number; readonly end: number } {
  let first = samples.findIndex((sample) => Math.abs(sample) > SILENCE);
  if (first < 0) {
    return { start: 0, end: 0 };
  }
  let last = samples.length - 1;
  while (Math.abs(samples[last]) <= SILENCE) {
    last--;
  }
  const padding = PADDING_SECONDS * sampleRate;
  first = Math.max(0, first - padding);
  return { start: first / sampleRate, end: Math.min(samples.length, last + padding) / sampleRate };
}

/** 16-bit mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // Length of the format section.
  view.setUint16(20, 1, true); // Uncompressed.
  view.setUint16(22, 1, true); // One channel.
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Bytes per second.
  view.setUint16(32, 2, true); // Bytes per sample.
  view.setUint16(34, 16, true); // Bits per sample.
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const clipped = Math.max(-1, Math.min(1, sample));
    view.setInt16(WAV_HEADER_BYTES + i * 2, Math.round(clipped * 0x7fff), true);
  });
  return buffer;
}
