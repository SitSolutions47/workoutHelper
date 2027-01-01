import {
  HALFWAY_SOUND_ID,
  NO_SOUND,
  countdownSoundId,
  roundSoundIds,
} from '../sounds/sound-catalog';
import { DEFAULT_SIGNALS, TimerSettings, focusedSounds, playsCallouts } from './timer-settings';

export type PhaseKind = 'prep' | 'work' | 'rest';

export interface TimerPhase {
  readonly kind: PhaseKind;
  /** The round this phase belongs to; a rest phase belongs to the round before it. */
  readonly round: number;
  /** Seconds from workout start. */
  readonly start: number;
  readonly end: number;
}

export type CueKind =
  | 'announcement'
  | 'round-start'
  | 'round-info'
  | 'interval'
  | 'countdown'
  | 'callout'
  | 'round-end'
  | 'finish';

export interface TimerCue {
  readonly kind: CueKind;
  /** Seconds from workout start. */
  readonly at: number;
  readonly soundId: string;
  /** Plays right after the first sound, when both together make a sentence. */
  readonly nextSoundId?: string;
}

export interface TimerPlan {
  readonly rounds: number;
  readonly duration: number;
  /** Length of the parts every round is split into; 0 when rounds aren't split. */
  readonly intervalSeconds: number;
  /** How many final seconds of each phase are counted down; 0 when off. */
  readonly countdownSeconds: number;
  readonly phases: readonly TimerPhase[];
  /** Sorted by time. */
  readonly cues: readonly TimerCue[];
}

/** Where a work phase with intervals currently is. */
export interface IntervalPosition {
  /** 1-based. */
  readonly index: number;
  readonly count: number;
  /** Seconds until the next switch, or until the round ends in the last interval. */
  readonly remaining: number;
}

/** Callouts keep this distance to other signals in a round, so sounds don't overlap. */
export const CALLOUT_MARGIN_SECONDS = 1;

/** How long a bell rings before words can be understood. */
export const AFTER_BELL_SECONDS = 1.6;
/** Callouts stay silent this long after something else is said. */
export const ANNOUNCEMENT_SECONDS = 3;
/** And this long before, so they have ended by then. */
const BEFORE_ANNOUNCEMENT_SECONDS = 2;
/** In shorter rounds, there's no time to announce the middle. */
const MIN_HALFWAY_ROUND_SECONDS = 20;

/** Callouts come this much faster in the last round, or at the end of a round. */
const SPEED_UP = 0.5;
/** The final sprint begins this long before the end of a round, or halfway in short rounds. */
export const SPRINT_SECONDS = 30;
/** Faster callouts would talk over each other, unless the user chose an even smaller gap. */
const MIN_FAST_GAP_SECONDS = 2;
/** How much more often a focused callout comes up. */
const FOCUS_WEIGHT = 3;

/** A stretch of time without callouts; its borders are free. */
interface Quiet {
  readonly from: number;
  readonly to: number;
}

/**
 * Lays out a whole workout upfront, including every randomized callout. Keeping this pure makes
 * the timing testable and lets the running session simply play cues as their time comes.
 */
export function buildTimerPlan(
  settings: TimerSettings,
  random: () => number = Math.random,
): TimerPlan {
  const phases: TimerPhase[] = [];
  const cues: TimerCue[] = [];
  const { signals } = settings;
  let time = 0;
  let previousCalloutId: string | undefined;
  const focused = focusedSounds(settings);

  const cue = (kind: CueKind, at: number, soundId: string, nextSoundId?: string) => {
    if (soundId !== NO_SOUND) {
      cues.push({ kind, at, soundId, ...(nextSoundId && { nextSoundId }) });
    }
  };

  /** Counts down the last seconds of a phase, leaving out ticks that fall on an interval switch. */
  const countdown = (phase: TimerPhase, switches: readonly number[] = []) => {
    for (let secondsLeft = settings.countdownSeconds; secondsLeft >= 1; secondsLeft--) {
      const at = phase.end - secondsLeft;
      if (at > phase.start && !switches.includes(at)) {
        cue('countdown', at, countdownSoundId(signals.countdown, secondsLeft));
      }
    }
  };

  if (settings.prepSeconds > 0) {
    const prep: TimerPhase = { kind: 'prep', round: 1, start: 0, end: settings.prepSeconds };
    phases.push(prep);
    countdown(prep);
    time = prep.end;
  }

  for (let round = 1; round <= settings.rounds; round++) {
    const work: TimerPhase = { kind: 'work', round, start: time, end: time + settings.workSeconds };
    phases.push(work);
    cue('round-start', work.start, signals.roundStart);

    const switches = intervalSwitches(work, settings.intervalSeconds);
    for (const at of switches) {
      cue('interval', at, signals.interval);
    }
    countdown(work, switches);

    const quiet: Quiet[] = switches.map((at) => ({
      from: at - CALLOUT_MARGIN_SECONDS,
      to: at + CALLOUT_MARGIN_SECONDS,
    }));
    for (const info of roundInfo(work, settings, switches)) {
      cue('round-info', info.at, ...info.sounds);
      quiet.push({
        from: info.at - BEFORE_ANNOUNCEMENT_SECONDS,
        to: info.at + ANNOUNCEMENT_SECONDS,
      });
    }

    if (playsCallouts(settings)) {
      const gapAfter = (at: number) => {
        const gap =
          settings.minGapSeconds + random() * (settings.maxGapSeconds - settings.minGapSeconds);
        const faster = gap * gapFactor(settings, work, at);
        return Math.max(faster, Math.min(gap, MIN_FAST_GAP_SECONDS));
      };
      const last = work.end - settings.countdownSeconds - CALLOUT_MARGIN_SECONDS;
      for (let at = work.start + gapAfter(work.start); at <= last; at += gapAfter(at)) {
        if (quiet.some(({ from, to }) => at > from && at < to)) {
          continue;
        }
        const soundId = pickSound(settings.soundIds, focused, previousCalloutId, random);
        cue('callout', at, soundId);
        previousCalloutId = soundId;
      }
    }

    const isLast = round === settings.rounds;
    cue(isLast ? 'finish' : 'round-end', work.end, isLast ? signals.finish : signals.roundEnd);
    time = work.end;

    if (!isLast && settings.breakSeconds > 0) {
      const rest: TimerPhase = {
        kind: 'rest',
        round,
        start: time,
        end: time + settings.breakSeconds,
      };
      phases.push(rest);
      countdown(rest);
      time = rest.end;
    }
  }

  // Stable sort: cues at the same time keep their order, e.g. a round end before the next start.
  cues.sort((a, b) => a.at - b.at);

  return {
    rounds: settings.rounds,
    duration: time,
    intervalSeconds: settings.intervalSeconds,
    countdownSeconds: settings.countdownSeconds,
    phases,
    cues,
  };
}

/** A plan that only rests, for a break between the timers of a workout. */
export function buildBreakPlan(seconds: number, countdownSeconds: number): TimerPlan {
  const cues: TimerCue[] = [];
  for (let secondsLeft = Math.min(countdownSeconds, seconds - 1); secondsLeft >= 1; secondsLeft--) {
    cues.push({ kind: 'countdown', at: seconds - secondsLeft, soundId: DEFAULT_SIGNALS.countdown });
  }
  return {
    rounds: 0,
    duration: seconds,
    intervalSeconds: 0,
    countdownSeconds,
    phases: [{ kind: 'rest', round: 0, start: 0, end: seconds }],
    cues,
  };
}

/** Times inside a work phase where one interval ends and the next begins. */
function intervalSwitches(work: TimerPhase, intervalSeconds: number): number[] {
  if (intervalSeconds <= 0) {
    return [];
  }
  const count = Math.round((work.end - work.start) / intervalSeconds);
  return Array.from({ length: count - 1 }, (_, i) => work.start + (i + 1) * intervalSeconds);
}

/** What is said during a round, and when. */
function roundInfo(
  work: TimerPhase,
  settings: TimerSettings,
  switches: readonly number[],
): { readonly at: number; readonly sounds: readonly [string, string?] }[] {
  const info: { at: number; sounds: readonly [string, string?] }[] = [];
  const countdownStart = work.end - settings.countdownSeconds;
  const start = work.start + AFTER_BELL_SECONDS;
  // "Round 1 of 1" says nothing.
  if (
    settings.announceRounds &&
    settings.rounds > 1 &&
    start + ANNOUNCEMENT_SECONDS <= countdownStart
  ) {
    const [first, next] = roundSoundIds(work.round, settings.rounds);
    info.push({ at: start, sounds: [first, next] });
  }
  if (settings.announceHalfway && settings.workSeconds >= MIN_HALFWAY_ROUND_SECONDS) {
    const middle = (work.start + work.end) / 2;
    // With an even number of intervals, one of them ends in the middle, with its own signal.
    const at = switches.includes(middle) ? middle + AFTER_BELL_SECONDS : middle;
    if (at + ANNOUNCEMENT_SECONDS <= countdownStart) {
      info.push({ at, sounds: [HALFWAY_SOUND_ID] });
    }
  }
  return info;
}

/** What callout gaps are multiplied with at a certain time; smaller is faster. */
function gapFactor(settings: TimerSettings, work: TimerPhase, at: number): number {
  let factor = 1;
  if (settings.fasterRounds && settings.rounds > 1) {
    factor *= 1 - SPEED_UP * ((work.round - 1) / (settings.rounds - 1));
  }
  if (settings.finalSprint) {
    const sprintSeconds = Math.min(SPRINT_SECONDS, settings.workSeconds / 2);
    if (at >= work.end - sprintSeconds) {
      factor *= SPEED_UP;
    }
  }
  return factor;
}

/**
 * Random pick that avoids calling the same sound twice in a row when there's a choice. Focused
 * sounds may repeat, or with few sounds they couldn't come up more often.
 */
function pickSound(
  ids: readonly string[],
  focused: readonly string[],
  previous: string | undefined,
  random: () => number,
): string {
  const candidates = ids.flatMap((id) =>
    focused.includes(id)
      ? Array.from({ length: FOCUS_WEIGHT }, () => id)
      : id !== previous || ids.length === 1
        ? [id]
        : [],
  );
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}

/** The same plan with a break, or the time before the first round, that lasts longer. */
export function lengthenPhase(plan: TimerPlan, phase: TimerPhase, seconds: number): TimerPlan {
  const later = (time: number) => (time >= phase.end ? time + seconds : time);
  const cues = plan.cues.map((cue) => {
    // The countdown moves along, also when it has already begun.
    const isCountdown = cue.kind === 'countdown' && cue.at > phase.start && cue.at < phase.end;
    return { ...cue, at: isCountdown ? cue.at + seconds : later(cue.at) };
  });
  return {
    ...plan,
    duration: plan.duration + seconds,
    phases: plan.phases.map((other) => ({
      ...other,
      start: later(other.start),
      end: later(other.end),
    })),
    cues: cues.sort((a, b) => a.at - b.at),
  };
}

export function phaseAt(plan: TimerPlan, elapsed: number): TimerPhase | undefined {
  return plan.phases.find((phase) => elapsed >= phase.start && elapsed < phase.end);
}

export function intervalAt(
  plan: TimerPlan,
  phase: TimerPhase,
  elapsed: number,
): IntervalPosition | undefined {
  if (phase.kind !== 'work' || plan.intervalSeconds <= 0) {
    return undefined;
  }
  const count = Math.round((phase.end - phase.start) / plan.intervalSeconds);
  const index = Math.min(count, Math.floor((elapsed - phase.start) / plan.intervalSeconds) + 1);
  return {
    index,
    count,
    remaining: phase.start + index * plan.intervalSeconds - elapsed,
  };
}
