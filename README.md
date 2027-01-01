# Workout Helper

A mobile-first collection of small training tools, built for boxing workouts. German is the default
language, English is available at runtime; light and dark themes follow the device or an explicit
choice.

## Tools

### Kommando-Timer (callout timer)

A round timer that calls out random commands while the round runs — numbers, colors, directions or
signal tones — so you react instead of anticipating.

- Rounds, round duration, break, and a preparation countdown
- A random gap between callouts, drawn from a range you set (e.g. 5–10 s)
- A bell at the start and end of every round
- Pick the callout sounds: numbers 1–30, 8 colors, 6 directions, 14 signal tones
- The last 10 started configurations are kept automatically; any configuration can be saved as a
  named favorite
- The screen stays awake during a workout, and the current configuration is restored on the next
  visit

### Active Listener (voice control)

A timer and stopwatch you control by voice, hands-free, in German or English. Tap **Start
listening** once, then just say what you need:

| Say (German / English)                                                          | Does                                                                       |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| „Timer 3 Minuten“ / "Start timer 3 minutes"                                     | Counts a round down; without a length, reuses the last one                 |
| „Timer 3 Minuten, 1 Minute Pause“ / "Timer 3 minutes, 1 minute break"           | Rounds and breaks take turns, endlessly, counting the rounds               |
| „Timer 3 Minuten mit 30er Wechsel“ / "Timer 3 minutes, switch every 30 seconds" | Splits each round with a signal every 30 seconds                           |
| „Mit 30er Wechsel“ / "Switch every 30 seconds"                                  | Adds switches to what's running (timer or stopwatch)                       |
| „Pause 1 Minute“ / "Break 1 minute"                                             | Counts a single break down; in a timer with breaks, the next round follows |
| „Stoppuhr starten“ / "Start stopwatch"                                          | Starts the stopwatch from zero                                             |
| „Neue Runde“ / "New round"                                                      | Next round: restarts the countdown, or takes a stopwatch lap               |
| „Pause“, „Stopp“ / "Pause", "Stop"                                              | Pauses                                                                     |
| „Weiter“ / "Continue", "Resume"                                                 | Resumes                                                                    |
| „Stoppuhr neu starten“ / "Restart stopwatch"                                    | Starts over; "Restart" alone restarts whatever is running                  |
| „Zeit“ / "Time"                                                                 | Speaks the time left, or the stopwatch time                                |
| „Zurücksetzen“ / "Reset"                                                        | Clears everything                                                          |

- Durations are understood as digits or words: „1 Minute 30“, „eineinhalb Minuten“, "thirty
  seconds", "1:30", „30er“ or „Dreißiger“ (seconds)
- In one phrase, each duration gets its meaning from the word next to it: „Timer 3 Minuten“,
  „1 Minute Pause“, „30er Wechsel“, „Wechsel alle 30 Sekunden“. Break and switches combine:
  „Timer 3 Minuten mit 30er Wechsel und 1 Minute Pause“
- Every command is confirmed with a sound (bell, beep); a countdown ends with the triple bell
- Commands in both languages are always understood; the recognizer listens in the app language,
  so the other language works best for words both share ("Timer", "Stopp", "Pause")
- Words that aren't a command are ignored, so talking during a workout does nothing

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
  shared/        icon, page header, touch stepper (a Signal Forms control)
  features/
    home/        tool list
    settings/    language and theme
    sound-timer/ the callout timer
      model/       settings, validation schema, and the pure timer-plan builder
      services/    running session (clock + cues), presets (draft/history/favorites)
      timer-*/     setup, run and presets screens
      sounds/      the sound catalog
    active-listener/ the voice-controlled timer and stopwatch
      model/       pure parsers: spoken durations and voice commands (German + English)
      services/    the clock (countdown, break, stopwatch with rounds)
tools/sounds/    scripts that generate public/sounds via ComfyUI (see its README)
```

The whole workout — every phase and every randomized callout — is laid out upfront by
`buildTimerPlan()`, a pure function. The session then just plays cues as their time comes, which
keeps the timing logic testable and makes pause, resume and skip trivial.

## Sounds

`public/sounds/` holds 104 generated mp3 files (~341 kB): spoken callouts per language, plus signal
tones and the round bells. If a file is missing, the app falls back to the Web Speech API for words
and synthesized tones for signals, so it still runs. See `tools/sounds/README.md` for the file
layout and how to regenerate them with a different voice.

Every sound is brought to the same loudness at playback and runs through a soft clipper, so the volume in
the settings can go up to 200% without harsh clipping (see `core/audio/`).

## Notes on mobile behavior

- A service worker stores the app and its sounds on the device, so it starts instantly and works
  offline. Updates are downloaded in the background and used on the next start; the button in the
  settings loads them right away. `npm start` doesn't use the service worker.
- Android browsers offer to install the app themselves. iOS has no install prompt, so the home page
  shows iPhone and iPad users how to add it to the home screen, until it's installed or dismissed.
- Audio is unlocked by the tap on **Start**; browsers block sound that no gesture initiated.
- A screen wake lock is held while a workout runs, because browsers throttle timers on a locked
  screen. If the lock is denied, the workout still runs off the wall clock.
- Cues that come due while the page was throttled in the background are skipped rather than fired
  as a burst when the page comes back.
- On iPhones, the hardware silent switch mutes Web Audio. Ring mode must be on.
- Voice control uses the browser's Web Speech API: Chrome, Edge and Safari support it, Firefox
  doesn't. Chrome sends the audio to Google's speech service, so it needs a network connection.
  The microphone needs a secure context (https or localhost) and the user's permission.
- Recognition stops while the page is hidden or the screen is locked; the Active Listener keeps the
  screen awake while listening and resumes listening when the page is shown again.
