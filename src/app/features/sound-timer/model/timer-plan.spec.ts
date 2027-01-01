import {
  NO_SOUND,
  ROUND_END_SOUND,
  ROUND_START_SOUND,
  SPOKEN_COUNTDOWN,
} from '../sounds/sound-catalog';
import {
  CALLOUT_MARGIN_SECONDS,
  TimerCue,
  SPRINT_SECONDS,
  buildTimerPlan,
  lengthenPhase,
  intervalAt,
  phaseAt,
  turnAt,
} from './timer-plan';
import { DEFAULT_SIGNALS, DEFAULT_TIMER_SETTINGS, TimerSettings } from './timer-settings';

const BASE: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  prepSeconds: 10,
  rounds: 3,
  workSeconds: 180,
  breakSeconds: 60,
  intervalSeconds: 0,
  countdownSeconds: 0,
  calloutsEnabled: true,
  minGapSeconds: 5,
  maxGapSeconds: 10,
  soundIds: ['numbers.1', 'numbers.2', 'numbers.3'],
  signals: DEFAULT_SIGNALS,
};

/** Deterministic stand-in for Math.random. */
function sequence(values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length];
}

const times = (cues: readonly TimerCue[], kind: TimerCue['kind']) =>
  cues.filter((cue) => cue.kind === kind).map((cue) => cue.at);

describe('buildTimerPlan', () => {
  it('lays out prep, work and rest phases with the example settings', () => {
    const plan = buildTimerPlan(BASE, () => 0.5);

    expect(plan.rounds).toBe(3);
    // 10s prep + 3x180s work + 2x60s break
    expect(plan.duration).toBe(670);
    expect(plan.phases.map((phase) => phase.kind)).toEqual([
      'prep',
      'work',
      'rest',
      'work',
      'rest',
      'work',
    ]);
    expect(plan.phases[1]).toEqual({ kind: 'work', round: 1, start: 10, end: 190 });
    expect(plan.phases[2]).toEqual({ kind: 'rest', round: 1, start: 190, end: 250 });
  });

  it('omits the prep phase when preparation is zero', () => {
    const plan = buildTimerPlan({ ...BASE, prepSeconds: 0 }, () => 0.5);

    expect(plan.phases[0]).toEqual({ kind: 'work', round: 1, start: 0, end: 180 });
  });

  it('omits rest phases when the break is zero, including after the last round', () => {
    const plan = buildTimerPlan({ ...BASE, breakSeconds: 0, prepSeconds: 0 }, () => 0.5);

    expect(plan.phases.every((phase) => phase.kind === 'work')).toBe(true);
    expect(plan.duration).toBe(540);
  });

  it('rings a bell at the start and end of every round, with the finish signal last', () => {
    const plan = buildTimerPlan(
      { ...BASE, signals: { ...DEFAULT_SIGNALS, finish: 'signals.whistle' } },
      () => 0.5,
    );

    const starts = plan.cues.filter((cue) => cue.kind === 'round-start');
    const ends = plan.cues.filter((cue) => cue.kind === 'round-end');
    expect(starts.map((cue) => cue.at)).toEqual([10, 250, 490]);
    expect(ends.map((cue) => cue.at)).toEqual([190, 430]);
    expect(starts.every((cue) => cue.soundId === ROUND_START_SOUND.id)).toBe(true);
    expect(ends.every((cue) => cue.soundId === ROUND_END_SOUND.id)).toBe(true);
    expect(plan.cues.at(-1)).toEqual({ kind: 'finish', at: 670, soundId: 'signals.whistle' });
  });

  it('uses the configured signal sounds and leaves out silenced ones', () => {
    const plan = buildTimerPlan(
      {
        ...BASE,
        signals: { ...DEFAULT_SIGNALS, roundStart: 'signals.clap', roundEnd: NO_SOUND },
      },
      () => 0.5,
    );

    expect(plan.cues.filter((cue) => cue.kind === 'round-start').map((c) => c.soundId)).toEqual([
      'signals.clap',
      'signals.clap',
      'signals.clap',
    ]);
    expect(times(plan.cues, 'round-end')).toEqual([]);
  });

  it('keeps callouts inside the work phase and clear of the end bell', () => {
    const plan = buildTimerPlan(BASE, sequence([0, 0.25, 0.5, 0.75, 1]));

    const workPhases = plan.phases.filter((phase) => phase.kind === 'work');
    for (const cue of plan.cues.filter((cue) => cue.kind === 'callout')) {
      const phase = workPhases.find((p) => cue.at >= p.start && cue.at <= p.end);
      expect(phase).toBeDefined();
      expect(cue.at).toBeGreaterThan(phase!.start);
      expect(cue.at).toBeLessThanOrEqual(phase!.end - CALLOUT_MARGIN_SECONDS);
    }
  });

  it('spaces callouts by a gap inside the configured range', () => {
    const plan = buildTimerPlan(BASE, sequence([0, 0.5, 1]));

    const firstRound = plan.cues.filter((cue) => cue.kind === 'callout' && cue.at < 190);
    expect(firstRound.length).toBeGreaterThan(1);
    expect(firstRound[0].at - 10).toBeGreaterThanOrEqual(BASE.minGapSeconds);
    for (let i = 1; i < firstRound.length; i++) {
      const gap = firstRound[i].at - firstRound[i - 1].at;
      expect(gap).toBeGreaterThanOrEqual(BASE.minGapSeconds);
      expect(gap).toBeLessThanOrEqual(BASE.maxGapSeconds);
    }
  });

  it('never calls the same sound twice in a row', () => {
    const plan = buildTimerPlan({ ...BASE, minGapSeconds: 1, maxGapSeconds: 1 }, Math.random);

    const callouts = plan.cues.filter((cue) => cue.kind === 'callout');
    expect(callouts.length).toBeGreaterThan(20);
    for (let i = 1; i < callouts.length; i++) {
      expect(callouts[i].soundId).not.toBe(callouts[i - 1].soundId);
    }
  });

  it('repeats the only selected sound rather than falling silent', () => {
    const plan = buildTimerPlan({ ...BASE, soundIds: ['colors.red'] }, () => 0.5);

    const callouts = plan.cues.filter((cue) => cue.kind === 'callout');
    expect(callouts.length).toBeGreaterThan(0);
    expect(callouts.every((cue) => cue.soundId === 'colors.red')).toBe(true);
  });

  it('still rings the round bells when no callout sound is selected', () => {
    const plan = buildTimerPlan({ ...BASE, soundIds: [] }, () => 0.5);

    expect(times(plan.cues, 'callout')).toEqual([]);
    expect(plan.cues.length).toBe(6);
  });

  it('plays no callouts when they are turned off, whatever sounds are selected', () => {
    const plan = buildTimerPlan({ ...BASE, calloutsEnabled: false }, () => 0.5);

    expect(times(plan.cues, 'callout')).toEqual([]);
    expect(plan.cues.length).toBe(6);
  });

  it('keeps cues in chronological order', () => {
    const plan = buildTimerPlan(
      { ...BASE, intervalSeconds: 30, countdownSeconds: 3 },
      sequence([0.1, 0.9, 0.4]),
    );

    const cueTimes = plan.cues.map((cue) => cue.at);
    expect([...cueTimes].sort((a, b) => a - b)).toEqual(cueTimes);
  });

  describe('intervals', () => {
    const settings: TimerSettings = { ...BASE, prepSeconds: 0, rounds: 2, intervalSeconds: 30 };

    it('signals every switch inside a round, but not at its start or end', () => {
      const plan = buildTimerPlan({ ...settings, calloutsEnabled: false }, () => 0.5);

      // Round 1 runs 0–180, round 2 runs 240–420.
      expect(times(plan.cues, 'interval')).toEqual([30, 60, 90, 120, 150, 270, 300, 330, 360, 390]);
      expect(
        plan.cues
          .filter((c) => c.kind === 'interval')
          .every((c) => c.soundId === DEFAULT_SIGNALS.interval),
      ).toBe(true);
    });

    it('keeps callouts clear of the switches', () => {
      const plan = buildTimerPlan(
        { ...settings, minGapSeconds: 1, maxGapSeconds: 1.5 },
        Math.random,
      );

      const switches = times(plan.cues, 'interval');
      for (const at of times(plan.cues, 'callout')) {
        for (const switchAt of switches) {
          expect(Math.abs(at - switchAt)).toBeGreaterThanOrEqual(CALLOUT_MARGIN_SECONDS);
        }
      }
    });

    it('stays silent when the interval signal is off', () => {
      const plan = buildTimerPlan(
        { ...settings, signals: { ...DEFAULT_SIGNALS, interval: NO_SOUND } },
        () => 0.5,
      );

      expect(times(plan.cues, 'interval')).toEqual([]);
      expect(plan.intervalSeconds).toBe(30);
    });
  });

  describe('countdown', () => {
    const settings: TimerSettings = {
      ...BASE,
      rounds: 2,
      countdownSeconds: 3,
      calloutsEnabled: false,
    };

    it('counts down the end of the preparation, every round and every break', () => {
      const plan = buildTimerPlan(settings, () => 0.5);

      // Prep 0–10, round 10–190, break 190–250, round 250–430.
      expect(times(plan.cues, 'countdown')).toEqual([
        7, 8, 9, 187, 188, 189, 247, 248, 249, 427, 428, 429,
      ]);
    });

    it('speaks the remaining seconds when set to spoken numbers', () => {
      const plan = buildTimerPlan(
        { ...settings, signals: { ...DEFAULT_SIGNALS, countdown: SPOKEN_COUNTDOWN } },
        () => 0.5,
      );

      const prep = plan.cues.filter((cue) => cue.kind === 'countdown' && cue.at < 10);
      expect(prep.map((cue) => cue.soundId)).toEqual(['numbers.3', 'numbers.2', 'numbers.1']);
    });

    it('only counts seconds that lie inside the phase', () => {
      const plan = buildTimerPlan({ ...settings, prepSeconds: 5, countdownSeconds: 10 }, () => 0.5);

      expect(times(plan.cues, 'countdown').filter((at) => at < 5)).toEqual([1, 2, 3, 4]);
    });

    it('lets an interval switch replace the countdown tick at the same time', () => {
      const plan = buildTimerPlan(
        {
          ...settings,
          prepSeconds: 0,
          rounds: 1,
          workSeconds: 20,
          intervalSeconds: 5,
          countdownSeconds: 6,
        },
        () => 0.5,
      );

      expect(times(plan.cues, 'interval')).toEqual([5, 10, 15]);
      expect(times(plan.cues, 'countdown')).toEqual([14, 16, 17, 18, 19]);
    });

    it('ends the callouts before the countdown begins', () => {
      const plan = buildTimerPlan(
        {
          ...settings,
          calloutsEnabled: true,
          countdownSeconds: 5,
          minGapSeconds: 1,
          maxGapSeconds: 1,
        },
        () => 0.5,
      );

      const firstRoundCallouts = times(plan.cues, 'callout').filter((at) => at < 190);
      expect(Math.max(...firstRoundCallouts)).toBeLessThanOrEqual(190 - 5 - CALLOUT_MARGIN_SECONDS);
    });
  });
});

describe('phaseAt', () => {
  const plan = buildTimerPlan(BASE, () => 0.5);

  it('resolves the phase containing the elapsed time', () => {
    expect(phaseAt(plan, 0)?.kind).toBe('prep');
    expect(phaseAt(plan, 9.9)?.kind).toBe('prep');
    expect(phaseAt(plan, 10)?.kind).toBe('work');
    expect(phaseAt(plan, 200)?.kind).toBe('rest');
  });

  it('has no phase once the workout is over', () => {
    expect(phaseAt(plan, plan.duration)).toBeUndefined();
  });
});

describe('intervalAt', () => {
  const plan = buildTimerPlan({ ...BASE, intervalSeconds: 60 }, () => 0.5);

  it('tracks the current interval of a round and the time to the next switch', () => {
    const work = phaseAt(plan, 10)!;

    expect(intervalAt(plan, work, 10)).toEqual({ index: 1, count: 3, remaining: 60 });
    expect(intervalAt(plan, work, 75)).toEqual({ index: 2, count: 3, remaining: 55 });
    expect(intervalAt(plan, work, 189.5)).toEqual({ index: 3, count: 3, remaining: 0.5 });
  });

  it('is undefined outside rounds and without intervals', () => {
    expect(intervalAt(plan, phaseAt(plan, 0)!, 0)).toBeUndefined();
    const plain = buildTimerPlan(BASE, () => 0.5);
    expect(intervalAt(plain, phaseAt(plain, 10)!, 10)).toBeUndefined();
  });
});

describe('faster callouts', () => {
  /** The gaps between the callouts of every round. */
  function gaps(settings: TimerSettings): number[][] {
    const plan = buildTimerPlan(settings, () => 0.5);
    return plan.phases
      .filter((phase) => phase.kind === 'work')
      .map(({ start, end }) => {
        const at = times(plan.cues, 'callout').filter((time) => time > start && time < end);
        return at.map((time, i) => time - (at[i - 1] ?? start));
      });
  }

  it('come twice as fast in the last round when they get faster from round to round', () => {
    const [first, second, last] = gaps({ ...BASE, fasterRounds: true });
    expect(new Set(first)).toEqual(new Set([7.5]));
    expect(new Set(second)).toEqual(new Set([5.625]));
    expect(new Set(last)).toEqual(new Set([3.75]));
  });

  it('come twice as fast at the end of every round', () => {
    for (const round of gaps({ ...BASE, finalSprint: true })) {
      expect(new Set(round)).toEqual(new Set([7.5, 3.75]));
      const sprint = round.filter((gap) => gap === 3.75);
      expect(sprint).toHaveLength(Math.floor((SPRINT_SECONDS - CALLOUT_MARGIN_SECONDS) / 3.75));
    }
  });

  it('never talk over each other, unless the user asked for an even smaller gap', () => {
    const fast = { ...BASE, fasterRounds: true, finalSprint: true, intervalSeconds: 0 };
    const smallest = (minGapSeconds: number, maxGapSeconds: number) =>
      Math.min(...gaps({ ...fast, minGapSeconds, maxGapSeconds }).flat());
    expect(smallest(3, 3)).toBe(2);
    expect(smallest(1, 1)).toBe(1);
  });
});

describe('focused callouts', () => {
  const share = (settings: TimerSettings, id: string) => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const callouts = buildTimerPlan({ ...settings, rounds: 30 }, random).cues.filter(
      (cue) => cue.kind === 'callout',
    );
    return callouts.filter((cue) => cue.soundId === id).length / callouts.length;
  };

  it('come up about three times as often', () => {
    const soundIds = ['numbers.1', 'numbers.2', 'numbers.3', 'numbers.4', 'numbers.5'];
    const settings = { ...BASE, soundIds, focusIds: ['numbers.1'] };
    expect(share(settings, 'numbers.1') / share(settings, 'numbers.2')).toBeGreaterThan(2.5);
    expect(share(settings, 'numbers.1') / share(settings, 'numbers.2')).toBeLessThan(4.5);
  });

  it('also come up more often when there are only two', () => {
    const settings = { ...BASE, soundIds: ['numbers.1', 'numbers.2'], focusIds: ['numbers.1'] };
    expect(share(settings, 'numbers.1')).toBeGreaterThan(0.7);
  });
});

describe('round info', () => {
  const info = (settings: Partial<TimerSettings>) =>
    buildTimerPlan({ ...BASE, prepSeconds: 0, ...settings }, () => 0.5)
      .cues.filter((cue) => cue.kind === 'round-info')
      .map(({ at, soundId, nextSoundId }) => [at, soundId, nextSoundId].filter(Boolean).join(' '));

  it('announces every round after the bell', () => {
    expect(info({ announceRounds: true })).toEqual([
      '1.6 rounds.round-1 rounds.of-3',
      '241.6 rounds.round-2 rounds.of-3',
      '481.6 commands.last-round',
    ]);
    expect(info({ announceRounds: true, rounds: 1 })).toEqual([]);
  });

  it('announces the middle, after the signal of an interval that ends there', () => {
    expect(info({ announceHalfway: true, rounds: 1 })).toEqual(['90 commands.halfway']);
    expect(info({ announceHalfway: true, rounds: 1, intervalSeconds: 30 })).toEqual([
      '91.6 commands.halfway',
    ]);
  });

  it('leaves out what would collide with the countdown of a short round', () => {
    const short = { announceRounds: true, announceHalfway: true, workSeconds: 10 };
    expect(info({ ...short, countdownSeconds: 10 })).toEqual([]);
    expect(info({ ...short, countdownSeconds: 3, rounds: 2 })).toHaveLength(2);
  });

  it('keeps callouts away from it', () => {
    const settings = { ...BASE, announceRounds: true, announceHalfway: true, minGapSeconds: 1 };
    const plan = buildTimerPlan({ ...settings, maxGapSeconds: 1 }, () => 0.5);
    const callouts = times(plan.cues, 'callout');
    expect(callouts.length).toBeGreaterThan(300);
    for (const at of times(plan.cues, 'round-info')) {
      expect(callouts.filter((time) => time > at - 2 && time < at + 3)).toEqual([]);
    }
  });
});

describe('lengthenPhase', () => {
  it('moves everything after the break, and its countdown', () => {
    const settings = { ...BASE, prepSeconds: 0, rounds: 2, calloutsEnabled: false };
    const plan = buildTimerPlan({ ...settings, countdownSeconds: 3 });
    const rest = plan.phases[1];
    const longer = lengthenPhase(plan, rest, 30);

    expect(longer.duration).toBe(plan.duration + 30);
    expect(longer.phases[0]).toEqual(plan.phases[0]);
    expect(longer.phases[1]).toEqual({ ...rest, end: rest.end + 30 });
    expect(longer.phases[2].start).toBe(rest.end + 30);
    const inFirstRound = (at: number) => at <= rest.start;
    expect(longer.cues).toEqual(
      plan.cues.map((cue) => ({ ...cue, at: inFirstRound(cue.at) ? cue.at : cue.at + 30 })),
    );
  });
});

describe('a circuit', () => {
  const CIRCUIT: TimerSettings = {
    ...BASE,
    calloutsEnabled: false,
    pattern: 'circuit',
    stations: ['Squats', 'Plank'],
    laps: 2,
    workSeconds: 40,
    breakSeconds: 20,
    lapBreakSeconds: 90,
  };
  const named = (settings: TimerSettings) =>
    buildTimerPlan(settings)
      .cues.filter((cue) => cue.kind === 'station')
      .map((cue) => [cue.station?.name, cue.soundId]);

  it('names the next station in every break', () => {
    expect(named(CIRCUIT)).toEqual([
      ['Squats', 'stations.first'],
      ['Plank', 'stations.next'],
      ['Squats', 'stations.next'],
      ['Plank', 'stations.next'],
    ]);
  });

  it('names a station when it begins if there is no time before', () => {
    const plan = buildTimerPlan({ ...CIRCUIT, prepSeconds: 0, breakSeconds: 0 });
    const stations = plan.cues.filter((cue) => cue.kind === 'station');
    const starts = plan.phases.filter((phase) => phase.kind === 'work').map(({ start }) => start);

    // Only the lap break is long enough to say it beforehand.
    expect(stations.map((cue) => cue.soundId)).toEqual([
      NO_SOUND,
      NO_SOUND,
      'stations.next',
      NO_SOUND,
    ]);
    expect(stations[0].at).toBeGreaterThan(starts[0]);
    expect(stations[2].at).toBeLessThan(starts[2]);
  });

  it('does not count down while the station is named', () => {
    const plan = buildTimerPlan({ ...CIRCUIT, breakSeconds: 5, countdownSeconds: 5 });
    const rest = plan.phases[2];
    const station = plan.cues.find((cue) => cue.kind === 'station' && cue.at > rest.start)!;
    const ticks = times(plan.cues, 'countdown').filter((at) => at >= rest.start && at < rest.end);
    expect(ticks.every((at) => at >= station.at + 3)).toBe(true);
  });

  it('is not announced as rounds', () => {
    const plan = buildTimerPlan({ ...CIRCUIT, announceRounds: true });
    expect(times(plan.cues, 'round-info')).toEqual([]);
  });
});

describe('two partners', () => {
  const PARTNERS: TimerSettings = { ...BASE, calloutsEnabled: false, partnerMode: 'round' };

  it('take turns with every round', () => {
    const plan = buildTimerPlan(PARTNERS);
    expect(plan.turns.map((turn) => turn.side)).toEqual(['a', 'b', 'a']);
    expect(plan.cues.filter((cue) => cue.kind === 'turn').map((cue) => cue.soundId)).toEqual([
      'partner.a-attack',
      'partner.b-attack',
      'partner.a-attack',
    ]);
    expect(turnAt(plan, plan.phases[1].start)?.side).toBe('a');
    expect(turnAt(plan, plan.phases[2].start)).toBeUndefined();
  });

  it('take turns within a round', () => {
    const plan = buildTimerPlan({ ...PARTNERS, partnerMode: 'interval', intervalSeconds: 60 });
    const first = plan.turns.slice(0, 3);
    expect(first.map(({ side, end, start }) => [side, end - start])).toEqual([
      ['a', 60],
      ['b', 60],
      ['a', 60],
    ]);
    // Goes on alternating, so nobody always begins.
    expect(plan.turns[3].side).toBe('b');
  });

  it('can have their own callouts', () => {
    const plan = buildTimerPlan({
      ...BASE,
      partnerMode: 'round',
      soundIds: ['punches.jab', 'punches.cross'],
      partnerSoundIds: ['defense.slip', 'defense.roll'],
    });
    for (const cue of plan.cues.filter((cue) => cue.kind === 'callout')) {
      expect(cue.soundId).toMatch(turnAt(plan, cue.at)?.side === 'b' ? /^defense/ : /^punches/);
    }
  });

  it('are told whose turn it is after the round was announced', () => {
    const plan = buildTimerPlan({ ...PARTNERS, announceRounds: true });
    const [info] = times(plan.cues, 'round-info');
    const [turn] = times(plan.cues, 'turn');
    expect(turn).toBeGreaterThanOrEqual(info + 3);
  });
});
