import { DOCUMENT, Service, inject } from '@angular/core';
import { fromBase64, toBase64 } from '../../../core/files/base64';
import { Favorites } from '../../sound-timer/services/favorites';
import { OWN_SOUND_LIMITS, SoundLibrary } from '../../sound-timer/services/sound-library';
import { Workouts } from '../../sound-timer/services/workouts';
import { copyWorkout } from '../../sound-timer/model/workout';
import {
  SharedItem,
  SharedPackage,
  SharedSound,
  UnpackResult,
  entriesOf,
  itemName,
  ownSoundIds,
  pack,
  replaceOwnSounds,
  unpack,
} from '../model/shared-item';
import { SHARE_PARAMETER, dataFromLink, decodeFromLink, encodeForLink } from '../model/share-link';

/** More would be far beyond any file this app writes. */
const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Turns timers, workouts and groups of them into links and files for other devices, and back. */
@Service()
export class Sharing {
  private readonly document = inject(DOCUMENT);
  private readonly library = inject(SoundLibrary);
  private readonly favorites = inject(Favorites);
  private readonly workouts = inject(Workouts);

  /** A link that opens the item in this app. Own sounds are too large for it. */
  async createLink(item: SharedItem): Promise<string> {
    const data = await encodeForLink(pack({ item, sounds: [] }));
    // The start page is the only address that works without a server-side fallback.
    return `${this.document.baseURI.split('#')[0]}#${SHARE_PARAMETER}${data}`;
  }

  /** A file with the item and the own sounds it uses. */
  async createFile(item: SharedItem): Promise<File> {
    const sounds: SharedSound[] = [];
    for (const id of ownSoundIds(item)) {
      const sound = this.library.find(id);
      const data = await this.library.readAudio(id);
      if (sound?.kind === 'own' && data) {
        sounds.push({
          id,
          label: sound.label.de,
          seconds: sound.seconds,
          data: toBase64(new Uint8Array(data)),
        });
      }
    }
    const name =
      itemName(item)
        .replace(/[^\p{L}\p{N} _-]/gu, '')
        .trim() || 'Timer';
    // Plain text, since browsers only let apps share common file types.
    return new File([JSON.stringify(pack({ item, sounds }))], `${name}.txt`, {
      type: 'text/plain',
    });
  }

  async readLink(link: string): Promise<UnpackResult> {
    const data = dataFromLink(link);
    try {
      return data ? unpack(await decodeFromLink(data)) : 'invalid';
    } catch {
      return 'invalid';
    }
  }

  async readFile(file: File): Promise<UnpackResult> {
    if (file.size > MAX_FILE_BYTES) {
      return 'invalid';
    }
    const text = await file.text();
    try {
      return unpack(JSON.parse(text));
    } catch {
      // Some apps send a shared link as a text file.
      return this.readLink(text);
    }
  }

  /**
   * Adds a received item to the favorites or workouts; a group stays one. Returns where it can be
   * found, and whether all of its sounds could be stored.
   */
  async add({ item, sounds }: SharedPackage): Promise<{
    /** As it was added: a name that was taken got a number. */
    readonly name: string;
    readonly path: readonly string[];
    readonly soundsSaved: boolean;
  }> {
    const newIds = new Map<string, string>();
    const used = new Set(ownSoundIds(item));
    const wanted = sounds.filter((sound) => used.has(sound.id));
    for (const sound of wanted) {
      try {
        if (!this.library.isFull()) {
          const added = await this.library.add(sound.label, {
            data: fromBase64(sound.data).buffer,
            seconds: Math.min(sound.seconds, OWN_SOUND_LIMITS.seconds),
          });
          newIds.set(sound.id, added.id);
        }
      } catch {
        // No space or damaged data: the item still works without this sound.
      }
    }
    const soundsSaved = newIds.size === wanted.length;
    const entries = entriesOf(item).map((entry) => replaceOwnSounds(entry, newIds));
    const hasTimers = entries.some((entry) => entry.kind === 'timer');
    const hasWorkouts = entries.some((entry) => entry.kind === 'workout');
    const groupName = item.kind === 'group' ? item.name : undefined;
    const timerGroup = groupName && hasTimers ? this.favorites.addGroup(groupName) : undefined;
    const workoutGroup = groupName && hasWorkouts ? this.workouts.addGroup(groupName) : undefined;
    let name = itemName(item);
    let path = ['/'];
    // New items go to the top, so the last one comes first to keep the order.
    for (const entry of entries.reverse()) {
      if (entry.kind === 'timer') {
        const { description, settings } = entry;
        const details = { name: entry.name, description, groupId: timerGroup?.id };
        const added = this.favorites.create(settings, details);
        name = groupName ?? added.name;
      } else {
        const workout = copyWorkout({ ...entry.workout, groupId: workoutGroup?.id });
        this.workouts.add(workout);
        path = groupName ? ['/workouts'] : ['/workouts', workout.id];
      }
    }
    return { name, path, soundsSaved };
  }
}
