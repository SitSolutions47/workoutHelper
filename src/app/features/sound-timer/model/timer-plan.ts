import {
  HALFWAY_SOUND_ID,
  NO_SOUND,
  countdownSoundId,
  roundSoundIds,
  stationSoundId,
  turnSoundId,
} from '../sounds/sound-catalog';
import { StationPosition, roundLayouts } from './round-layout';
import {
  DEFAULT_SIGNALS,
  PartnerRole,
  TimerSettings,
  focusedSounds,
  playsCallouts,
} from './timer-settings';

export type PhaseKind = 'prep' | 'work' | 'rest';

export interface TimerPhase {
  readonly kind: PhaseKind;
  /** The round this phase belongs to; a rest phase belongs to the round before it. */
  readonly round: number;
  /** Seconds from workout start. */
  readonly start: number;
  readonly end: number;
  /** In a circuit: the station of this round, or the one that comes after this phase. */
  readonly station?: StationPosition;
}

export type PartnerSide = 'a' | 'b';

/** A stretch of a round in which the same partner works. */
export interface PartnerTurn {
  readonly side: PartnerSide;
  readonly start: number;
  readonly end: number;
}

export type CueKind =
  | 'announcement'
  | 'round-start'
  | 'round-info'
  | 'station'
  | 'turn'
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
  /** The station whose name is said after the sound. */
  readonly station?: StationPosition;
}

export interface TimerPlan {
  readonly rounds: number;
  readonly duration: number;
  /** What the partners do in {@link turns}, if there are two. */
  readonly partnerRole?: PartnerRole;
  readonly turns: readonly PartnerTurn[];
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
/** A signal between two turns is shorter than a bell. */
const AFTER_SIGNAL_SECONDS = 1;
/** Shorter breaks end before the next station is named; it's named when it begins then. */
const MIN_STATION_BREAK_SECONDS = 4;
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
  const turns: PartnerTurn[] = [];
  const { signals } = settings;
  const layouts = roundLayouts(settings);
  let time = 0;
  let previousCalloutId: string | undefined;
  const focused = focusedSounds(settings);

  const cue = (kind: CueKind, at: number, soundId: string, nextSoundId?: string) => {
    if (soundId !== NO_SOUND) {
      cues.push({ kind, at, soundId, ...(nextSoundId && { nextSoundId }) });
    }
  };

  /**
   * Counts down the last seconds of a phase, leaving out ticks that fall on an interval switch or
   * that nobody would understand because something is said before `from`.
   */
  const countdown = (phase: TimerPhase, switches: readonly number[] = [], from = phase.start) => {
    for (let secondsLeft = settings.countdownSeconds; secondsLeft >= 1; secondsLeft--) {
      const at = phase.end - secondsLeft;
      if (at > phase.start && at >= from && !switches.includes(at)) {
        cue('countdown', at, countdownSoundId(signals.countdown, secondsLeft));
      }
    }
  };

  /** Names the station that comes after a break, as early as it can be understood. */
  const nextStation = (phase: TimerPhase, delay: number): number | undefined => {
    if (!phase.station || phase.end - phase.start < MIN_STATION_BREAK_SECONDS) {
      return undefined;
    }
    const at = phase.start + delay;
    cues.push({
      kind: 'station',
      at,
      soundId: stationSoundId(phase.kind === 'prep' ? 'first' : 'next'),
      station: phase.station,
    });
    return at + ANNOUNCEMENT_SECONDS;
  };

  let isStationNamed = false;
  if (settings.prepSeconds > 0) {
    const prep: TimerPhase = {
      kind: 'prep',
      round: 1,
      start: 0,
      end: settings.prepSeconds,
      ...(layouts[0].station && { station: layouts[0].station }),
    };
    phases.push(prep);
    const namedUntil = nextStation(prep, 0);
    isStationNamed = namedUntil !== undefined;
    countdown(prep, [], namedUntil);
    time = prep.end;
  }

  for (const [index, { workSeconds, breakSeconds, station }] of layouts.entries()) {
    const round = index + 1;
    const work: TimerPhase = {
      kind: 'work',
      round,
      start: time,
      end: time + workSeconds,
      ...(station && { station }),
    };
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
    /** When the next thing can be said at the start of the round. */
    let speakAt = work.start + AFTER_BELL_SECONDS;
    const isSaidAt = (at: number) =>
      quiet.push({ from: at - BEFORE_ANNOUNCEMENT_SECONDS, to: at + ANNOUNCEMENT_SECONDS });
    if (station && !isStationNamed) {
      cues.push({ kind: 'station', at: speakAt, soundId: NO_SOUND, station });
      isSaidAt(speakAt);
      speakAt += ANNOUNCEMENT_SECONDS;
    }
    for (const info of roundInfo(work, settings, layouts.length, switches, speakAt)) {
      cue('round-info', info.at, ...info.sounds);
      isSaidAt(info.at);
      if (info.at === speakAt) {
        speakAt += ANNOUNCEMENT_SECONDS;
      }
    }

    for (const turn of partnerTurns(work, settings, switches, turns.length)) {
      const at = turn.start === work.start ? speakAt : turn.start + AFTER_SIGNAL_SECONDS;
      turns.push(turn);
      cue('turn', at, turnSoundId(settings.partnerRole, turn.side));
      isSaidAt(at);
    }

    if (playsCallouts(settings)) {
      const gapAfter = (at: number) => {
        const gap =
          settings.minGapSeconds + random() * (settings.maxGapSeconds - settings.minGapSeconds);
        const faster = gap * gapFactor(settings, work, layouts.length, at);
        return Math.max(faster, Math.min(gap, MIN_FAST_GAP_SECONDS));
      };
      const last = work.end - settings.countdownSeconds - CALLOUT_MARGIN_SECONDS;
      for (let at = work.start + gapAfter(work.start); at <= last; at += gapAfter(at)) {
        if (quiet.some(({ from, to }) => at > from && at < to)) {
          continue;
        }
        const side = turns.find((turn) => at >= turn.start && at < turn.end)?.side;
        const ids =
          side === 'b' && settings.partnerSoundIds.length > 0
            ? settings.partnerSoundIds
            : settings.soundIds;
        const soundId = pickSound(ids, focused, previousCalloutId, random);
        cue('callout', at, soundId);
        previousCalloutId = soundId;
      }
    }

    const isLast = round === layouts.length;
    cue(isLast ? 'finish' : 'round-end', work.end, isLast ? signals.finish : signals.roundEnd);
    time = work.end;

    isStationNamed = false;
    if (breakSeconds > 0) {
      const following = layouts.at(index + 1)?.station;
      const rest: TimerPhase = {
        kind: 'rest',
        round,
        start: time,
        end: time + breakSeconds,
        ...(following && { station: following }),
      };
      phases.push(rest);
      const namedUntil = nextStation(rest, AFTER_BELL_SECONDS);
      isStationNamed = namedUntil !== undefined;
      countdown(rest, [], namedUntil);
      time = rest.end;
    }
  }

  // Stable sort: cues at the same time keep their order, e.g. a round end before the next start.
  cues.sort((a, b) => a.at - b.at);

  return {
    rounds: layouts.length,
    duration: time,
    ...(turns.length > 0 && { partnerRole: settings.partnerRole }),
    turns,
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
    turns: [],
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
  rounds: number,
  switches: readonly number[],
  start: number,
): { readonly at: number; readonly sounds: readonly [string, string?] }[] {
  const info: { at: number; sounds: readonly [string, string?] }[] = [];
  const countdownStart = work.end - settings.countdownSeconds;
  // "Round 1 of 1" says nothing, and the rounds of a circuit are stations.
  if (
    settings.announceRounds &&
    rounds > 1 &&
    !work.station &&
    start + ANNOUNCEMENT_SECONDS <= countdownStart
  ) {
    const [first, next] = roundSoundIds(work.round, rounds);
    info.push({ at: start, sounds: [first, next] });
  }
  if (settings.announceHalfway && work.end - work.start >= MIN_HALFWAY_ROUND_SECONDS) {
    const middle = (work.start + work.end) / 2;
    // With an even number of intervals, one of them ends in the middle, with its own signal.
    const at = switches.includes(middle) ? middle + AFTER_BELL_SECONDS : middle;
    if (at + ANNOUNCEMENT_SECONDS <= countdownStart) {
      info.push({ at, sounds: [HALFWAY_SOUND_ID] });
    }
  }
  return info;
}

/** Who works when in a round. Turns alternate throughout, so both partners get the same number. */
function partnerTurns(
  work: TimerPhase,
  { partnerMode }: TimerSettings,
  switches: readonly number[],
  turnsBefore: number,
): PartnerTurn[] {
  if (partnerMode === 'off') {
    return [];
  }
  const starts = [work.start, ...(partnerMode === 'interval' ? switches : [])];
  return starts.map((start, index) => ({
    side: (turnsBefore + index) % 2 === 0 ? 'a' : 'b',
    start,
    end: starts.at(index + 1) ?? work.end,
  }));
}

/** What callout gaps are multiplied with at a certain time; smaller is faster. */
function gapFactor(settings: TimerSettings, work: TimerPhase, rounds: number, at: number): number {
  let factor = 1;
  if (settings.fasterRounds && rounds > 1) {
    factor *= 1 - SPEED_UP * ((work.round - 1) / (rounds - 1));
  }
  if (settings.finalSprint) {
    const sprintSeconds = Math.min(SPRINT_SECONDS, (work.end - work.start) / 2);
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
    turns: plan.turns.map((turn) => ({
      ...turn,
      start: later(turn.start),
      end: later(turn.end),
    })),
    cues: cues.sort((a, b) => a.at - b.at),
  };
}

export function phaseAt(plan: TimerPlan, elapsed: number): TimerPhase | undefined {
  return plan.phases.find((phase) => elapsed >= phase.start && elapsed < phase.end);
}

/** Whose turn it is, during the rounds of two partners. */
export function turnAt(plan: TimerPlan, elapsed: number): PartnerTurn | undefined {
  return plan.turns.find((turn) => elapsed >= turn.start && elapsed < turn.end);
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
