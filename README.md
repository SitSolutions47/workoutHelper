# Workout Helper

A mobile-first training app, built for boxing workouts. German is the default
language, English is available at runtime; light and dark themes follow the device or an explicit
choice.

## Tools

The bottom navigation leads to the four main areas: **Timer**, **Workouts**, **Training log** and
**Settings**. The Active Listener is linked from the timer page.

### Timer

A round timer with optional callouts: random commands while the round runs — numbers, punches,
combinations, colors, signal tones — so you react instead of anticipating.

- Rounds, round duration, break, a preparation countdown, intervals within a round, and a countdown
  at the end of each phase
- Rounds are all equal, rise and fall like a pyramid (1-2-3-2-1 minutes), only get longer or shorter,
  or form a circuit: named stations with a short change between them, done for several laps. The next
  station is announced during the break
- Partner mode says whose turn it is ("Partner A, attack!"), switching with every round or within the
  rounds. Each partner can have their own callouts
- Callouts are off by default; once turned on, pick any of about 200 sounds and the random gap
  between them (e.g. 5–10 s). Some of them can come up more often, and they can get faster from round
  to round or in the last 30 seconds of a round
- Rounds can be announced: "Round 3 of 6", "Last round", and the middle of each round
- The last used timer starts with one tap; any configuration can be saved as a named favorite, and a
  changed favorite can be updated or saved as a new one, which starts with the same name and
  description. No two favorites can have the same name; received and duplicated ones get a number
- The screen stays awake while a timer runs. The large display fills it in landscape, to be read from
  across the gym

### Workouts

A complete training made of several timers and breaks that run one after another. Each part has a
title, a note shown while it runs, and an announcement ("Technique", "3 minute break", an own
sound, or the title read by the device's voice). Ready-made workouts can be started right away or added
and changed. The ones with a focus (technique, anaerobic endurance, strength, speed, defense, partner
training …) are put into the list once, in a group called "Vorlagen" / "Templates", which can be
changed or deleted like anything else.

### Menus, order and groups

Holding a timer, workout, group or part of a workout opens a menu: rename, duplicate, share, delete,
add to favorites, and so on, depending on the item. The ⋮ button and a right click open the same
menu. Favorites and workouts can be put into groups and sorted by drag and drop, also between groups.

### Training log

Every timer or workout that ran for at least 30 seconds is logged automatically, with the time
actually trained and the rounds done. Notes, effort and own details (e.g. weight) can be added, and
other trainings can be entered by hand. Of the Active Listener, only workouts from its log mode are
logged, with every set; they can be edited and exported, one by one or all at once.

### Own sounds

Record a sound or pick an audio file (up to 15 seconds) and use it as a callout, signal or
announcement. The audio is kept in IndexedDB on the device.

### Sharing

Timers, workouts and whole groups go to another device as a QR code scanned in the app (works
offline), as a file through the system's share menu (Bluetooth, Quick Share, AirDrop …), or as a link.
Files include the own sounds that are used; QR codes and links don't. Nothing is uploaded: the link
carries the data in its fragment.

### Weekly plan

Saved timers, workouts or own entries for each day of the week, with an optional time. Today's
trainings are on the start page, can be started there, and are marked as done once they are in the
log. Reminders come from the phone's calendar: the plan can be exported as an iCalendar file with
weekly events, which also works while the app is closed.

### Music

Own songs play during trainings: quieter while something is announced and, if wanted, in breaks. They
are kept in IndexedDB and aren't part of backups. Music from YouTube Music, Spotify and others keeps
playing next to the timer, see the notes below; a link to a playlist can be put on the start page.

### Remote and headset

Bluetooth presenters, media remotes, page turners and keyboards start, pause, skip and go back. Any
other button can be assigned by pressing it. Headset buttons work while the app plays own music, or
after turning them on in the settings.

### Punch counter

The microphone counts the hits on a heavy bag or on pads in every round; the log then shows number and
pace per round. How loud a hit has to be depends on the place, so a test page measures the surroundings
and some hits and sets the sensitivity. Nothing is recorded. Voice control needs the microphone for
itself, so the counter pauses while it listens.

### Reaction test

Five attempts to tap the screen or hit the bag as fast as possible after a signal that comes at a random
moment. Average and best time are kept to show the progress. Times of hits include the delay of the
microphone, so they only compare with each other.

### Same timer on several devices

One device runs the training, others in the same network show it at the same time, e.g. a tablet on the
wall. Their buttons work for all. There's no server: two QR codes, one scanned in each direction, carry
what browsers need for a direct WebRTC connection. The devices build the same training from the same
settings and random seed, so only positions are sent, and each goes on alone if the connection breaks.
Only the leading device plays sounds (the others can, if wanted) and writes the log.

### Backup

Everything lives on the device only. The settings lead to a page that saves all of it — favorites,
workouts, log, own sounds with their audio, and settings — into one file, and restores it. Restoring
replaces what is on the device; if it doesn't fit, nothing changes. New stored values are included
automatically, except for the ones listed as `DEVICE_KEYS` in `features/backup/model/backup.ts`.

### Active Listener (voice control)

A timer and stopwatch you control by voice, hands-free, in German or English. Saved timers and
workouts can be started by their name as well. Tap **Start listening** once, then just say what you
need:

| Say (German / English)                                                          | Does                                                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| „Starte Sparring“, „Workout Tabata“ / "Start Sparring", "Workout Tabata"        | Starts the favorite or workout of that name, or a ready-made workout       |
| „Starte letzten Timer“ / "Start last timer"                                     | Starts the timer used last                                                 |
| „Timer 3 Minuten“ / "Start timer 3 minutes"                                     | Counts a round down; without a length, reuses the last one                 |
| „6 Runden 3 Minuten, 1 Minute Pause“ / "6 rounds of 3 minutes, 1 minute break"  | Rounds and breaks take turns; endlessly if no number of rounds is given    |
| „Timer 3 Minuten mit 30er Wechsel“ / "Timer 3 minutes, switch every 30 seconds" | Splits each round with a signal every 30 seconds                           |
| „Mit 30er Wechsel“ / "Switch every 30 seconds"                                  | Adds switches to what's running (timer or stopwatch)                       |
| „Pause 1 Minute“ / "Break 1 minute"                                             | Counts a single break down; in a timer with breaks, the next round follows |
| „Stoppuhr starten“ / "Start stopwatch"                                          | Starts the stopwatch from zero                                             |
| „Pause“, „Stopp“ / "Pause", "Stop"                                              | Pauses                                                                     |
| „Weiter“ / "Continue", "Resume"                                                 | Resumes                                                                    |
| „Nächste Runde“ / "Next round"                                                  | Goes to the next round, or takes a stopwatch lap                           |
| „Überspringen“ / "Skip"                                                         | Ends the round or break early                                              |
| „Nächster Teil“ / "Next part"                                                   | Goes to the next part of a workout                                         |
| „30 Sekunden länger“ / "30 seconds longer"                                      | Extends the break or countdown                                             |
| „Zeit“, „Gesamtzeit“, „Welche Runde?“ / "Time", "Total time", "Which round?"    | Speaks the time left, the time until the end, or the round                 |
| „Nochmal“, „Stoppuhr neu starten“ / "Restart", "Restart stopwatch"              | Starts over                                                                |
| „Beenden“, „Zurücksetzen“ / "End", "Reset"                                      | Ends everything                                                            |
| „Lauter“, „Leiser“ / "Louder", "Quieter"                                        | Changes the volume of callouts and signals                                 |
| „Zuhören beenden“ / "Stop listening"                                            | Turns the microphone off                                                   |

- Durations are understood as digits or words: „1 Minute 30“, „eineinhalb Minuten“, "thirty
  seconds", "1:30", „30er“ or „Dreißiger“ (seconds)
- In one phrase, each duration gets its meaning from the word next to it: „Timer 3 Minuten“,
  „1 Minute Pause“, „30er Wechsel“, „Wechsel alle 30 Sekunden“. Break and switches combine:
  „Timer 3 Minuten mit 30er Wechsel und 1 Minute Pause“
- Names don't have to be recognized letter by letter: words that sound alike count, and a part of the
  name is enough if only one fits. Numbers have to be right („12 mal 3“ finds "12 × 3:00"). If
  several names fit, the app asks for the full name
- Every command is confirmed with a sound (bell, beep); a countdown ends with the triple bell
- Commands in both languages are always understood; the recognizer listens in the app language,
  so the other language works best for words both share ("Timer", "Stopp", "Pause")
- Words that aren't a command are ignored, so talking during a workout does nothing

**During a training**, the microphone button at the top switches voice control on; after starting
something by name, it's on already. Since people talk there, only phrases that hold nothing but a
command count. Ending, starting over and starting something else need a „Stopp“ first. What the app
says itself is taken out of what the microphone heard, so its own "Round 3 of 6" changes nothing.

### Workout log (log mode of the Active Listener)

Writes a workout down while it's done, mostly for resistance training: exercises, sets, and the
times nobody wants to stop by hand. **Workout-Log** at the top of the Active Listener, or saying
„Workout starten“ there, leads to it. Everything can be said in German and English, and mixed:

| Say (German / English)                                                         | Does                                                                  |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| „Workout starten“, „Ende“ / "Start workout", "End"                             | Begins the workout, and saves it in the training log                  |
| „Neue Übung Bankdrücken“ / "New exercise bench press"                          | The next exercise, or back to an earlier one                          |
| „Warm-up Satz 10 mal 45 Kilo“ / "Warm-up set 10x45kg"                          | Warm-up set                                                           |
| „Satz 5 mal 55 Kilo, 2 RIR“ / "Set 5x 55kg, 2 reps in reserve"                 | Working set, also with „RPE 8“; „Dropsatz“ for drop sets              |
| „Satz 45 Sekunden“, „Satz 400 Meter in 1:30“ / "Set 45 seconds"                | By time (with a signal at the end), distance or calories              |
| „Noch ein Satz“, „Satz 6 gleiches Gewicht“ / "Another set"                     | Takes over what isn't said from the set before                        |
| „Weiter“ / "Next"                                                              | Starts a set without values; they can be said afterwards              |
| „Pause“, „Satz fertig“, „Pause 2 Minuten“ / "Rest", "Done", "Rest 2 minutes"   | Ends the set and measures the break, with a signal if it has a length |
| „4 Wiederholungen“, „1 RIR“, „Korrektur 6 mal 50 Kilo“ / "4 reps", "Correct …" | Completes or changes the last set                                     |
| „Notiz enger Griff“, „Übung umbenennen in Dips“ / "Note …", "Rename …"         | Adds a note to the set or exercise, changes the exercise's name       |
| „Satz löschen“, „Rückgängig“ / "Delete set", "Undo"                            | Takes something back                                                  |
| „Workout fortsetzen“ / "Continue workout"                                      | Goes on after „Ende“                                                  |

- A set lasts from „Satz …“ to „Pause“, or to the next set if nobody says „Pause“. Breaks are the
  time in between, also between exercises
- Common exercises are recognized even if the microphone got them slightly wrong, and so are the ones
  used before; anything else is taken as it was heard
- The workout survives closing the app. One that was forgotten ends with its last set
- All of it works by tapping as well, and every set can be changed by hand, also later in the log
- Export: a table (CSV, one row per set, which opens in Excel, Numbers and Google Sheets with the
  separators of the app's language) with values, set duration and break; or as text to share

## Development

```bash
npm start     # dev server on http://localhost:4200
npm test      # unit tests (Vitest)
npm run build # production build
```

To try it on a phone on the same network, serve on all interfaces: `npx ng serve --host 0.0.0.0`,
then open `http://<your-ip>:4200`. Note that a plain-http origin is not a secure context, so the
screen wake lock stays off there.

## Structure

```
src/app/
  core/          i18n, theme, storage, audio playback, speech recognition, wake lock, navigation
  shared/        controls and dialogs used by several features, page header, bottom navigation
  features/
    home/        start page for single timers
    settings/    language, volumes, theme, updates
    weekly-plan/ trainings by day of the week, calendar export
    music/       own songs, and the audio element that plays during a training
    remote/      keys of Bluetooth remotes, and what they do
    backup/      saving and restoring everything as a file
    sound-timer/ timers and workouts
      model/       settings, workouts, validation, and the pure timer-plan builder
      services/    running session (clock + cues), stored timers and workouts, sound library
      timer-*/     setup and run screens
      grouped-entries/, list-actions/, order-page/  lists with groups, their menus and sorting
      workout*/, step-editor/, templates-page/  workout list, editor and ready-made workouts
      own-sound*/  recording and managing own sounds
      stations-editor/  the stations of a circuit
      sounds/      the sound catalog
    training-log/ the log and its entries
    punch-counter/ finds hits in what the microphone hears (`hit-detector.ts`, fed by the audio
                 worklet `public/hit-levels.js`), counts them per round, test page, chart
    reaction-test/ the test, its history and trend
    device-sync/ the same training on several devices
      model/       connection codes, messages, clock comparison
      services/    the connection, and leading or following a training
    share/       QR codes, files and links for timers and workouts
    active-listener/ the voice-controlled timer and stopwatch
      services/    the clock (countdown, break, stopwatch with rounds)
    workout-log/   its log mode
      model/       pure: what was said, the workout as it grows, its description and export
      services/    recording the workout, and carrying out commands
      workout-log-page/, exercise-list/, set-dialog/, export-menu/  the screens
    voice-control/ voice commands on every page that takes them
      model/       pure parsers: durations, commands (German + English), names, the app's own speech
      services/    listening and general commands, commands for a running training
      voice-toggle/  microphone button on the run screen
tools/sounds/    scripts that generate public/sounds (see its README)
```

A whole timer — every phase and every randomized callout — is laid out upfront by
`buildTimerPlan()`, a pure function. The session then just plays cues as their time comes, which
keeps the timing logic testable and makes pause, resume and skip trivial.

## Sounds

`public/sounds/` holds about 500 generated mp3 files (~2 MB): spoken callouts and announcements per
language, plus signal tones and the round bells. If a file is missing, the app falls back to the Web
Speech API for words and synthesized tones for signals, so it still runs. See
`tools/sounds/README.md` for the file layout and how to regenerate them with a different voice.

Every sound is brought to the same loudness at playback and runs through a soft clipper, so the
volumes in the settings can go up to 200% without harsh clipping (see `core/audio/`). Callouts and
bells have separate volumes; what counts is what a sound is used for, not what it is.

## Notes on mobile behavior

- A service worker stores the app and its sounds on the device, so it starts instantly and works
  offline. Updates are downloaded in the background; the app then offers to restart with them, except
  during a training. Otherwise they are used on the next start. `npm start` doesn't use the service
  worker.
- On Android, holding the app icon offers to start the last timer or open the workouts or the log
  (`shortcuts` in the manifests, which can't be translated at runtime). iOS doesn't support this.
  Without a tap inside the app, the timer waits paused if the browser would keep it silent.
- Android colors the system navigation bar of an installed app after the web app manifest, not after
  the page. The theme setting therefore switches between three manifests in `public/`; an installed
  app picks up the change with Chrome's periodic manifest check, not immediately.
- Android browsers offer to install the app themselves. iOS has no install prompt, so the home page
  shows iPhone and iPad users how to add it to the home screen, until it's installed or dismissed.
- Audio is unlocked by the tap on **Start**; browsers block sound that no gesture initiated.
- A screen wake lock is held while a workout runs, because browsers throttle timers on a locked
  screen. If the lock is denied, the workout still runs off the wall clock.
- Cues that come due while the page was throttled in the background are skipped rather than fired
  as a burst when the page comes back.
- On iPhones, the hardware silent switch mutes Web Audio. Ring mode must be on.
- Bells and callouts are played with Web Audio, which phones mix with the music of other apps. Only on
  Android can a web app make that music quieter: Chrome asks for it ("may duck") while an audio file of
  up to 5 seconds plays, so a silent one goes along with every sound (`core/audio/other-apps-audio.ts`).
  A longer file, such as own music, stops the other app instead.
- Browsers pass headset buttons on only while an audio file longer than 5 seconds plays. Without own
  music that is a silent one, which also stops other apps, so it's off by default.
- Volume keys never reach a website. Camera shutter remotes send those, so they can't be used.
- Devices that run the same timer need to reach each other directly. Public Wi-Fi often prevents that; a
  hotspot on one of them works. A locked screen ends the connection, so it stays on while connected.
- Voice control uses the browser's Web Speech API: Chrome, Edge and Safari support it, Firefox
  doesn't. Chrome sends the audio to Google's speech service, so it needs a network connection.
  The microphone needs a secure context (https or localhost) and the user's permission.
- Recognition stops while the page is hidden or the screen is locked; the screen therefore stays awake
  while the app is listening, and listening resumes when the page is shown again.
