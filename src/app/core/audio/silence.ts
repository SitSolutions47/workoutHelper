const SAMPLE_RATE = 8000;
const HEADER_BYTES = 44;
/** The middle of the range of 8 bit samples. */
const SILENT_SAMPLE = 128;

/** A WAV file with nothing to hear. Some things only happen while a browser plays a file. */
export function silentWav(seconds: number): Blob {
  const length = Math.round(seconds * SAMPLE_RATE);
  const bytes = new Uint8Array(HEADER_BYTES + length).fill(SILENT_SAMPLE, HEADER_BYTES);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, HEADER_BYTES - 8 + length, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE, true); // bytes per second
  view.setUint16(32, 1, true); // bytes per sample
  view.setUint16(34, 8, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, length, true);
  return new Blob([bytes], { type: 'audio/wav' });
}
