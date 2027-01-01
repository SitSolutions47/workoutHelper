/** Offers the file as a download. */
export function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  // The download has to start before the address is taken away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareFile(file: File): boolean {
  return navigator.canShare?.({ files: [file] }) === true;
}

/** Opens the system's share menu. Returns whether that worked. Call it directly from a tap. */
export async function openShareMenu(data: ShareData): Promise<boolean> {
  try {
    await navigator.share(data);
    return true;
  } catch (error) {
    // Closing the share menu without choosing anything isn't a failure.
    return error instanceof DOMException && error.name === 'AbortError';
  }
}
