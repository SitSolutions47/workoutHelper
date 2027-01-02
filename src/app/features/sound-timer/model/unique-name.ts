/** Whether two names look the same to the user. */
export function isSameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The name with something added. The name is cut if that gets too long, not what was added. */
export function withSuffix(name: string, suffix: string, maxLength: number): string {
  return name.slice(0, maxLength - suffix.length).trimEnd() + suffix;
}

/** The name or, if that's taken, the name with the first free number, e.g. `Sparring (2)`. */
export function findFreeName(
  name: string,
  isTaken: (name: string) => boolean,
  maxLength: number,
): string {
  const base = name.replace(/ \(\d+\)$/, '');
  let free = name;
  for (let number = 2; isTaken(free); number++) {
    free = withSuffix(base, ` (${number})`, maxLength);
  }
  return free;
}
