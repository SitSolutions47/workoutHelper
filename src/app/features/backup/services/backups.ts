import { DOCUMENT, Service, inject } from '@angular/core';
import { AudioStore } from '../../../core/storage/audio-store';
import { LocalStorage } from '../../../core/storage/local-storage';
import { RestoreNotice } from '../../../core/storage/restore-notice';
import { isOwnSoundId } from '../../sound-timer/sounds/sound-catalog';
import {
  Backup,
  BackupContents,
  contentsOf,
  deviceValues,
  ownSoundIds,
  parseBackup,
  serializeBackup,
  withoutDeviceValues,
} from '../model/backup';

/** Far more than 100 own sounds of full length take up. */
const MAX_FILE_BYTES = 250 * 1024 * 1024;

/** Saves everything the app keeps on this device into a file, and restores it. */
@Service()
export class Backups {
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(LocalStorage);
  private readonly audio = inject(AudioStore);
  private readonly notice = inject(RestoreNotice);

  /** What is stored on this device right now. */
  contents(): BackupContents {
    return contentsOf(this.storage.readAll());
  }

  async create(): Promise<File> {
    const values = withoutDeviceValues(this.storage.readAll());
    const sounds = new Map<string, ArrayBuffer>();
    for (const id of ownSoundIds(values)) {
      const data = await this.audio.read(id).catch(() => undefined);
      if (data) {
        sounds.set(id, data);
      }
    }
    const createdAt = new Date();
    // Plain text, since browsers only let apps share common file types.
    return new File(
      [serializeBackup({ createdAt, values, sounds })],
      `Workout-Helper-Backup-${localDate(createdAt)}.txt`,
      { type: 'text/plain' },
    );
  }

  async read(file: File): Promise<Backup | 'invalid' | 'newer'> {
    return file.size > MAX_FILE_BYTES ? 'invalid' : parseBackup(await file.text());
  }

  /**
   * Replaces everything on this device and loads the app again with it. Rejects when there isn't
   * enough space; then nothing has changed.
   */
  async restore({ values, sounds }: Backup): Promise<void> {
    const before = await this.audio.keys().catch((): string[] => []);
    const added: string[] = [];
    try {
      for (const [id, data] of sounds) {
        // Ids are random, so the same one means the same recording.
        if (!before.includes(id)) {
          await this.audio.write(id, data);
          added.push(id);
        }
      }
      this.storage.replaceAll({ ...values, ...deviceValues(this.storage.readAll()) });
    } catch (error) {
      await this.deleteAudio(added);
      throw error;
    }
    // Music is stored there as well. It isn't part of backups, so it stays.
    await this.deleteAudio(before.filter((id) => isOwnSoundId(id) && !sounds.has(id)));
    this.notice.set();
    // The running app still has the previous data in memory.
    this.document.location.assign(this.document.baseURI);
  }

  private async deleteAudio(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      await this.audio.delete(id).catch(() => undefined);
    }
  }
}

/** E.g. 2027-01-31, in the device's time zone. */
function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}
