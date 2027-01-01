/** Not `crypto.randomUUID()`: that's missing on plain-http LAN addresses used for phone testing. */
export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
