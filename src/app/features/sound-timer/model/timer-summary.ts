import { formatClock } from '../../../core/format/format-clock';
import { Translations } from '../../../core/i18n/de';
import { isLadder, roundCount } from './round-layout';
import { TimerSettings, playsCallouts } from './timer-settings';
import { Workout, totalDuration, totalRounds } from './workout';

/** One line describing a configuration, e.g. `3 × 3:00 · Break 1:00 · Every 0:30 · 5–10 s · 6 sounds`. */
export function summarizeSettings(settings: TimerSettings, t: Translations): string {
  return [settingsTitle(settings, t), summarizeDetails(settings, t)].filter(Boolean).join(' · ');
}

/** What {@link settingsTitle} leaves out, e.g. `Break 1:00 · Every 0:30`. May be empty. */
export function summarizeDetails(settings: TimerSettings, t: Translations): string {
  const s = t.presets.summary;
  const parts: string[] = [];
  if (settings.pattern === 'circuit') {
    parts.push(
      s.perStation(formatClock(settings.workSeconds)),
      s.change(formatClock(settings.breakSeconds)),
    );
  } else if (roundCount(settings) > 1) {
    // A single round has no breaks.
    parts.push(s.rest(formatClock(settings.breakSeconds)));
  }
  if (settings.partnerMode !== 'off') {
    parts.push(s.partner);
  }
  if (settings.intervalSeconds > 0) {
    parts.push(s.interval(formatClock(settings.intervalSeconds)));
  }
  if (playsCallouts(settings)) {
    parts.push(
      s.callouts(settings.minGapSeconds, settings.maxGapSeconds, settings.soundIds.length),
    );
  }
  return parts.join(' · ');
}

/** Short title for a configuration the user hasn't named, e.g. `3 × 3:00`. */
export function settingsTitle(settings: TimerSettings, t: Translations): string {
  const { pattern, rounds, workSeconds, peakSeconds, stations, laps } = settings;
  if (pattern === 'circuit') {
    return t.presets.circuitName(stations.length, laps);
  }
  return isLadder(pattern)
    ? t.presets.ladderNames[pattern](formatClock(workSeconds), formatClock(peakSeconds))
    : t.presets.defaultName(rounds, formatClock(workSeconds));
}

/** One line describing a workout, e.g. `7 parts · 8 rounds · 46 min`. */
export function summarizeWorkout(workout: Workout, t: Translations): string {
  return workout.steps.length === 0
    ? t.workouts.empty
    : t.workouts.summary(
        workout.steps.length,
        totalRounds(workout),
        t.units.roughDuration(totalDuration(workout)),
      );
}
