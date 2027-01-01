/** Helpers for data of unknown shape: storage written by older versions, files and shared links. */

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** The text, cut to `maxLength`; empty for anything that isn't text. */
export function asText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

/** The number clamped into the range, or undefined for anything that isn't a finite number. */
export function asNumber(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : undefined;
}

/** Parses every item of a list and leaves out the ones that aren't usable. */
export function parseList<T>(value: unknown, parse: (item: unknown) => T | undefined): T[] {
  return Array.isArray(value)
    ? value.map((item) => parse(item)).filter((item): item is T => item !== undefined)
    : [];
}
