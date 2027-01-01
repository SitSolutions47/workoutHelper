import { PlayableSound } from '../../../core/audio/sound-player';
import { ToneName } from '../../../core/audio/tone-synth';
import { LOCALES, Language } from '../../../core/i18n/language';
import type { PartnerRole } from '../model/timer-settings';
import SPOKEN_WORDS from './spoken-words.json';

export type CalloutCategory =
  | 'numbers'
  | 'combos'
  | 'punches'
  | 'defense'
  | 'footwork'
  | 'commands'
  | 'exercises'
  | 'directions'
  | 'colors'
  | 'signals'
  | 'own';

/** Announcements for the parts of a workout; too long or specific for random callouts. */
export type AnnouncementCategory = 'sections' | 'breaks';

export type SoundCategory = CalloutCategory | AnnouncementCategory;

interface SoundBase {
  /** `<category>.<name>`, stored in saved settings, so don't rename existing ids. */
  readonly id: string;
  readonly category: SoundCategory | 'bells' | 'rounds' | 'partner' | 'stations';
  readonly name: string;
  readonly label: Readonly<Record<Language, string>>;
  /** CSS color shown next to color callouts. */
  readonly swatch?: string;
}

/** A word with one recording per language: `sounds/<language>/<category>/<name>.mp3`. */
export interface SpokenSound extends SoundBase {
  readonly kind: 'spoken';
}

/** A language-neutral signal: `sounds/<category>/<name>.mp3`. */
export interface ToneSound extends SoundBase {
  readonly kind: 'tone';
  /** Synthesized stand-in until the file exists. */
  readonly tone: ToneName;
}

/** A sound the user recorded or imported; its audio is stored on the device. */
export interface OwnSound extends SoundBase {
  readonly kind: 'own';
  readonly seconds: number;
}

/** Sounds that ship with the app. */
export type BuiltInSound = SpokenSound | ToneSound;

export type SoundDefinition = BuiltInSound | OwnSound;

export interface SoundGroup<Sound extends SoundDefinition = SoundDefinition> {
  readonly category: SoundCategory;
  readonly sounds: readonly Sound[];
}

function spoken(
  category: SoundCategory | 'rounds' | 'partner' | 'stations',
  name: string,
  de: string,
  en: string,
  swatch?: string,
): SpokenSound {
  return { id: `${category}.${name}`, kind: 'spoken', category, name, label: { de, en }, swatch };
}

function tone(
  category: CalloutCategory | 'bells',
  name: string,
  toneName: ToneName,
  de: string,
  en: string,
): ToneSound {
  return {
    id: `${category}.${name}`,
    kind: 'tone',
    category,
    name,
    tone: toneName,
    label: { de, en },
  };
}

function spokenWords(category: keyof typeof SPOKEN_WORDS): SpokenSound[] {
  return SPOKEN_WORDS[category].map(([name, de, en]) => spoken(category, name, de, en));
}

const NUMBERS = Array.from({ length: 30 }, (_, i) => {
  const digits = String(i + 1);
  return spoken('numbers', digits, digits, digits);
});

const COLORS = [
  spoken('colors', 'red', 'Rot', 'Red', '#d32f2f'),
  spoken('colors', 'blue', 'Blau', 'Blue', '#1e63d6'),
  spoken('colors', 'green', 'Grün', 'Green', '#2e9e44'),
  spoken('colors', 'yellow', 'Gelb', 'Yellow', '#f2c500'),
  spoken('colors', 'orange', 'Orange', 'Orange', '#f07c00'),
  spoken('colors', 'purple', 'Lila', 'Purple', '#8e3fc4'),
  spoken('colors', 'black', 'Schwarz', 'Black', '#111111'),
  spoken('colors', 'white', 'Weiß', 'White', '#ffffff'),
];

const DIRECTIONS = [
  spoken('directions', 'left', 'Links', 'Left'),
  spoken('directions', 'right', 'Rechts', 'Right'),
  spoken('directions', 'up', 'Hoch', 'Up'),
  spoken('directions', 'down', 'Runter', 'Down'),
  spoken('directions', 'forward', 'Vor', 'Forward'),
  spoken('directions', 'back', 'Zurück', 'Back'),
];

const SIGNALS = [
  tone('signals', 'beep', 'beep', 'Piepton', 'Beep'),
  tone('signals', 'beep-high', 'beep-high', 'Hoher Ton', 'High beep'),
  tone('signals', 'beep-low', 'beep-low', 'Tiefer Ton', 'Low beep'),
  tone('signals', 'double-beep', 'double-beep', 'Doppelton', 'Double beep'),
  tone('signals', 'whistle', 'whistle', 'Pfiff', 'Whistle'),
  tone('signals', 'clap', 'clap', 'Klatschen', 'Clap'),
  tone('signals', 'air-horn', 'beep-low', 'Drucklufthorn', 'Air horn'),
  tone('signals', 'buzzer', 'beep-low', 'Buzzer', 'Buzzer'),
  tone('signals', 'siren', 'whistle', 'Sirene', 'Siren'),
  tone('signals', 'alarm', 'double-beep', 'Alarm', 'Alarm'),
  tone('signals', 'gong', 'bell', 'Gong', 'Gong'),
  tone('signals', 'chime', 'bell', 'Glockenspiel', 'Chime'),
  tone('signals', 'cowbell', 'beep', 'Kuhglocke', 'Cowbell'),
  tone('signals', 'wood-block', 'clap', 'Holzblock', 'Wood block'),
  tone('signals', 'triple-beep', 'double-beep', 'Dreifachton', 'Triple beep'),
  tone('signals', 'long-beep', 'beep-low', 'Langer Ton', 'Long beep'),
  tone('signals', 'rising', 'beep-high', 'Aufsteigend', 'Rising'),
  tone('signals', 'falling', 'beep-low', 'Absteigend', 'Falling'),
  tone('signals', 'ping', 'beep-high', 'Ping', 'Ping'),
  tone('signals', 'ding-dong', 'bell', 'Ding-Dong', 'Ding-dong'),
  tone('signals', 'sonar', 'beep-high', 'Sonar', 'Sonar'),
  tone('signals', 'laser', 'beep-high', 'Laser', 'Laser'),
  tone('signals', 'coin', 'double-beep', 'Münze', 'Coin'),
  tone('signals', 'power-up', 'double-beep', 'Power-up', 'Power-up'),
  tone('signals', 'fanfare', 'triple-bell', 'Fanfare', 'Fanfare'),
  tone('signals', 'drum', 'clap', 'Trommel', 'Drum'),
  tone('signals', 'double-drum', 'clap', 'Doppeltrommel', 'Double drum'),
  tone('signals', 'snare', 'clap', 'Snare', 'Snare'),
  tone('signals', 'drum-roll', 'clap', 'Trommelwirbel', 'Drum roll'),
  tone('signals', 'triple-clap', 'clap', 'Dreimal klatschen', 'Triple clap'),
  tone('signals', 'anvil', 'bell', 'Amboss', 'Anvil'),
  tone('signals', 'school-bell', 'triple-bell', 'Schulglocke', 'School bell'),
  tone('signals', 'klaxon', 'beep-low', 'Hupe', 'Klaxon'),
  tone('signals', 'ship-horn', 'beep-low', 'Schiffshorn', 'Ship horn'),
  tone('signals', 'double-whistle', 'whistle', 'Doppelpfiff', 'Double whistle'),
  tone('signals', 'long-whistle', 'whistle', 'Langer Pfiff', 'Long whistle'),
];

const COMMANDS = spokenWords('commands');
const EXERCISES = spokenWords('exercises');
const SECTIONS = spokenWords('sections');
const BREAKS = spokenWords('breaks');

/** Selectable callouts, in display order. The user's own sounds come on top of these. */
export const CALLOUT_SOUND_GROUPS: readonly SoundGroup<BuiltInSound>[] = [
  { category: 'numbers', sounds: NUMBERS },
  { category: 'combos', sounds: spokenWords('combos') },
  { category: 'punches', sounds: spokenWords('punches') },
  { category: 'defense', sounds: spokenWords('defense') },
  { category: 'footwork', sounds: spokenWords('footwork') },
  { category: 'commands', sounds: COMMANDS },
  { category: 'exercises', sounds: EXERCISES },
  { category: 'directions', sounds: DIRECTIONS },
  { category: 'colors', sounds: COLORS },
  { category: 'signals', sounds: SIGNALS },
];

export const CALLOUT_SOUNDS: readonly BuiltInSound[] = CALLOUT_SOUND_GROUPS.flatMap(
  (group) => group.sounds,
);

export const ROUND_START_SOUND = tone('bells', 'round-start', 'bell', 'Glocke', 'Bell');
export const ROUND_END_SOUND = tone(
  'bells',
  'round-end',
  'triple-bell',
  'Dreifache Glocke',
  'Triple bell',
);

/** Sounds that can mark timer events such as a round start or an interval switch. */
export const SIGNAL_SOUND_GROUPS: readonly SoundGroup<BuiltInSound>[] = [
  { category: 'signals', sounds: [ROUND_START_SOUND, ROUND_END_SOUND, ...SIGNALS] },
  { category: 'commands', sounds: COMMANDS },
];

/** Sounds that can announce a part of a workout. */
export const ANNOUNCEMENT_SOUND_GROUPS: readonly SoundGroup<BuiltInSound>[] = [
  { category: 'sections', sounds: SECTIONS },
  { category: 'breaks', sounds: BREAKS },
  { category: 'exercises', sounds: EXERCISES },
  ...SIGNAL_SOUND_GROUPS,
];

/** More rounds than this can't be set, see `TIMER_LIMITS`. */
const MAX_ROUNDS = 30;
/** "Round 3" and "of 6", played one after the other. The last round has its own announcement. */
const ROUND_SOUNDS = [
  ...Array.from({ length: MAX_ROUNDS - 1 }, (_, i) =>
    spoken('rounds', `round-${i + 1}`, `Runde ${i + 1}`, `Round ${i + 1}`),
  ),
  ...Array.from({ length: MAX_ROUNDS - 1 }, (_, i) =>
    spoken('rounds', `of-${i + 2}`, `von ${i + 2}`, `of ${i + 2}`),
  ),
];

/** What announces a round, in playing order. */
export function roundSoundIds(round: number, total: number): readonly string[] {
  return round === total
    ? ['commands.last-round']
    : [`rounds.round-${round}`, `rounds.of-${total}`];
}

/** Said before the name of a station, e.g. "Als Nächstes" and "Kniebeugen". */
const STATION_SOUNDS = spokenWords('stations');

export function stationSoundId(which: 'first' | 'next'): string {
  return `stations.${which}`;
}

/** Say whose turn it is, e.g. "Partner A, Angriff!". */
const PARTNER_SOUNDS = spokenWords('partner');

export function turnSoundId(role: PartnerRole, side: 'a' | 'b'): string {
  return `partner.${side}-${role}`;
}

export const HALFWAY_SOUND_ID = 'commands.halfway';

const SIGNAL_IDS = groupIds(SIGNAL_SOUND_GROUPS);
const ANNOUNCEMENT_IDS = groupIds(ANNOUNCEMENT_SOUND_GROUPS);

/** Signal choice that plays nothing. */
export const NO_SOUND = 'none';
/** Countdown choice that speaks the remaining seconds, using the number callouts. */
export const SPOKEN_COUNTDOWN = 'spoken';
/** Announcement choice that reads the title aloud with the device's voice. */
export const SPOKEN_TITLE = 'title';

export const SOUNDS_BY_ID: ReadonlyMap<string, BuiltInSound> = new Map(
  [
    ...CALLOUT_SOUNDS,
    ...ANNOUNCEMENT_SOUND_GROUPS.flatMap((group) => group.sounds),
    ROUND_START_SOUND,
    ROUND_END_SOUND,
    ...ROUND_SOUNDS,
    ...STATION_SOUNDS,
    ...PARTNER_SOUNDS,
  ].map((sound) => [sound.id, sound]),
);

const OWN_SOUND_PREFIX = 'own.';

export function ownSound(name: string, label: string, seconds: number): OwnSound {
  return {
    id: OWN_SOUND_PREFIX + name,
    kind: 'own',
    category: 'own',
    name,
    label: { de: label, en: label },
    seconds,
  };
}

/** Whether an id belongs to an own sound, whether or not that sound (still) exists. */
export function isOwnSoundId(id: string): boolean {
  return id.startsWith(OWN_SOUND_PREFIX);
}

/** Whether a stored id is a valid sound for a timer event. */
export function isSignalId(id: string): boolean {
  return id === NO_SOUND || SIGNAL_IDS.has(id) || isOwnSoundId(id);
}

/** Whether a stored id is a valid announcement for a part of a workout. */
export function isAnnouncementId(id: string): boolean {
  return id === NO_SOUND || id === SPOKEN_TITLE || ANNOUNCEMENT_IDS.has(id) || isOwnSoundId(id);
}

function groupIds(groups: readonly SoundGroup[]): ReadonlySet<string> {
  return new Set(groups.flatMap((group) => group.sounds.map((sound) => sound.id)));
}

/** The sound id a countdown choice plays with `secondsLeft` remaining. */
export function countdownSoundId(choice: string, secondsLeft: number): string {
  return choice === SPOKEN_COUNTDOWN ? `numbers.${secondsLeft}` : choice;
}

/** Drops unknown and duplicate ids and orders the rest like the catalog, own sounds last. */
export function sortCalloutIds(ids: Iterable<string>): string[] {
  const wanted = new Set(ids);
  return [
    ...CALLOUT_SOUNDS.filter((sound) => wanted.has(sound.id)).map((sound) => sound.id),
    ...[...wanted].filter(isOwnSoundId),
  ];
}

/** Own sounds are played by the sound library, which has their audio. */
export function toPlayableSound(sound: BuiltInSound, language: Language): PlayableSound {
  if (sound.kind === 'spoken') {
    return {
      url: `sounds/${language}/${sound.category}/${sound.name}.mp3`,
      fallback: { kind: 'speech', text: sound.label[language], locale: LOCALES[language] },
    };
  }
  return {
    url: `sounds/${sound.category}/${sound.name}.mp3`,
    fallback: { kind: 'tone', tone: sound.tone },
  };
}
