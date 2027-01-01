import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FieldTree, FormField } from '@angular/forms/signals';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { Stepper } from '../../../shared/stepper/stepper';
import { SPOKEN_COUNTDOWN } from '../sounds/sound-catalog';
import { ROUND_PATTERNS, RoundPattern, isLadder, roundLengths } from '../model/round-layout';
import {
  PARTNER_MODES,
  PARTNER_ROLES,
  PartnerMode,
  PartnerRole,
  TIMER_LIMITS,
  TimerSettings,
  intervalOptions,
  withPattern,
} from '../model/timer-settings';
import { SoundLibrary } from '../services/sound-library';
import { FocusPicker } from '../focus-picker/focus-picker';
import { SoundPicker } from '../sound-picker/sound-picker';
import { SoundSelect } from '../sound-select/sound-select';
import { StationsEditor } from '../stations-editor/stations-editor';

/** Exercises a new circuit starts with. */
const DEFAULT_STATION_COUNT = 6;
/** Turns within a round are this long at first, if that fits. */
const DEFAULT_TURN_SECONDS = 30;

/** Everything that can be set for a timer. Rarely changed settings are collapsed. */
@Component({
  selector: 'app-timer-form',
  imports: [
    FormField,
    NgTemplateOutlet,
    Icon,
    SelectField,
    Stepper,
    FocusPicker,
    SoundPicker,
    SoundSelect,
    StationsEditor,
  ],
  templateUrl: './timer-form.html',
  styleUrl: './timer-form.scss',
})
export class TimerForm {
  /** Must use the `timerSettingsSchema`. */
  readonly settings = input.required<FieldTree<TimerSettings>>();

  private readonly library = inject(SoundLibrary);
  protected readonly t = inject(I18n).t;
  protected readonly limits = TIMER_LIMITS;
  protected readonly formatClock = formatClock;

  protected readonly value = computed(() => this.settings()().value());

  protected readonly patternOptions = computed<SelectOption<RoundPattern>[]>(() =>
    ROUND_PATTERNS.map((value) => ({ value, label: this.t().timer.patterns[value] })),
  );
  protected readonly isLadder = computed(() => isLadder(this.value().pattern));
  protected readonly lengths = computed(() => roundLengths(this.value()));
  /** E.g. "1:00 · 2:00 · 3:00", as rounds of different lengths are hard to imagine. */
  protected readonly ladderText = computed(() => this.lengths().map(formatClock).join(' · '));
  protected readonly tooManyRounds = computed(() => this.settings().stepSeconds().invalid());
  /** What the lengths mean depends on the pattern. */
  protected readonly lengthLabels = computed(() => {
    const t = this.t().timer;
    return this.value().pattern === 'circuit'
      ? { work: t.stationWork, rest: t.stationChange }
      : { work: this.isLadder() ? t.shortestRound : t.work, rest: t.rest };
  });

  protected readonly partnerModes = computed<SelectOption<PartnerMode>[]>(() =>
    PARTNER_MODES.map((value) => ({ value, label: this.t().timer.partnerModes[value] })),
  );
  protected readonly partnerRoles = computed<SelectOption<PartnerRole>[]>(() =>
    PARTNER_ROLES.map((value) => ({ value, label: this.t().timer.partnerRoles[value] })),
  );
  private readonly hasPartnerSounds = computed(() => this.value().partnerSoundIds.length > 0);
  /** Stays on while nothing is picked yet. */
  protected readonly showsPartnerSounds = linkedSignal(() => this.hasPartnerSounds());

  /** Every interval that splits the rounds evenly; an unfitting current value stays visible. */
  protected readonly intervalOptions = computed<SelectOption<number>[]>(() => {
    const t = this.t().timer;
    const { intervalSeconds, partnerMode } = this.value();
    const lengths = this.lengths();
    const areEqual = lengths.every((seconds) => seconds === lengths[0]);
    const options: SelectOption<number>[] = [
      // Partners who switch within a round need an interval.
      ...(partnerMode === 'interval' && intervalSeconds > 0 ? [] : [{ value: 0, label: t.off }]),
      ...intervalOptions(lengths).map((seconds) => ({
        value: seconds,
        label: areEqual
          ? t.intervalOption(formatClock(seconds), lengths[0] / seconds)
          : formatClock(seconds),
      })),
    ];
    if (!options.some((option) => option.value === intervalSeconds)) {
      options.push({
        value: intervalSeconds,
        label: t.intervalUnfit(formatClock(intervalSeconds)),
      });
    }
    return options;
  });
  protected readonly intervalInvalid = computed(() => this.settings().intervalSeconds().invalid());

  private readonly structurePanel =
    viewChild.required<ElementRef<HTMLDetailsElement>>('structurePanel');
  private readonly partnerPanel =
    viewChild.required<ElementRef<HTMLDetailsElement>>('partnerPanel');

  /** Settings of the patterns left behind, so looking at another one changes nothing. */
  private readonly left = new Map<RoundPattern, TimerSettings>();

  constructor() {
    // A changed round duration can make the chosen interval impossible; that must not stay hidden.
    afterRenderEffect(() => {
      if (this.intervalInvalid()) {
        const panel =
          this.value().partnerMode === 'interval' ? this.partnerPanel() : this.structurePanel();
        panel.nativeElement.open = true;
      }
    });
  }

  protected changePattern(pattern: RoundPattern): void {
    const settings = this.value();
    const before = this.left.get(pattern);
    this.left.set(settings.pattern, settings);
    const stations = this.library.exerciseNames().slice(0, DEFAULT_STATION_COUNT);
    const next = withPattern(settings, pattern, stations);
    this.settings()().value.set(
      before && !(isLadder(pattern) && isLadder(settings.pattern))
        ? {
            ...next,
            rounds: before.rounds,
            workSeconds: before.workSeconds,
            breakSeconds: before.breakSeconds,
            peakSeconds: before.peakSeconds,
            stepSeconds: before.stepSeconds,
          }
        : next,
    );
  }

  protected changePartnerMode(partnerMode: PartnerMode): void {
    const settings = this.value();
    let { intervalSeconds } = settings;
    if (partnerMode === 'interval' && intervalSeconds === 0) {
      const options = intervalOptions(this.lengths());
      intervalSeconds = Math.max(
        0,
        ...options.filter((seconds) => seconds <= DEFAULT_TURN_SECONDS),
      );
    }
    this.settings()().value.set({ ...settings, partnerMode, intervalSeconds });
  }

  protected togglePartnerSounds(event: Event): void {
    const isOn = (event.target as HTMLInputElement).checked;
    this.showsPartnerSounds.set(isOn);
    if (!isOn) {
      this.settings().partnerSoundIds().value.set([]);
    }
  }

  // Shown on the collapsed cards.
  protected readonly partnerSummary = computed(() => {
    const t = this.t().timer;
    const { partnerMode, partnerRole, intervalSeconds } = this.value();
    if (partnerMode === 'off') {
      return t.off;
    }
    const change =
      partnerMode === 'interval' && intervalSeconds > 0
        ? t.partnerEvery(formatClock(intervalSeconds))
        : t.partnerModes.round;
    return `${t.partnerRoles[partnerRole]} · ${change}`;
  });
  protected readonly structureSummary = computed(() => {
    const t = this.t();
    const { intervalSeconds, countdownSeconds } = this.value();
    const parts = [
      intervalSeconds > 0
        ? `${t.timer.signals.interval} ${t.presets.summary.interval(formatClock(intervalSeconds))}`
        : '',
      countdownSeconds > 0
        ? `${t.timer.countdown} ${t.timer.countdownValue(countdownSeconds)}`
        : '',
    ].filter(Boolean);
    return parts.join(' · ') || t.timer.off;
  });
  protected readonly calloutsSummary = computed(() => {
    const t = this.t();
    const { calloutsEnabled, minGapSeconds, maxGapSeconds, soundIds } = this.value();
    if (!calloutsEnabled) {
      return t.timer.off;
    }
    return soundIds.length === 0
      ? t.timer.calloutsNone
      : t.presets.summary.callouts(minGapSeconds, maxGapSeconds, soundIds.length);
  });
  protected readonly signalsSummary = computed(() => {
    const t = this.t().sounds;
    const { intervalSeconds, countdownSeconds, signals, announceRounds, announceHalfway } =
      this.value();
    const used = [
      signals.roundStart,
      ...(intervalSeconds > 0 ? [signals.interval] : []),
      ...(countdownSeconds > 0 ? [signals.countdown] : []),
      signals.roundEnd,
      signals.finish,
    ];
    const labels = used.flatMap((id) => {
      const sound = this.library.find(id);
      return sound ? this.library.label(sound) : id === SPOKEN_COUNTDOWN ? t.spokenCountdown : [];
    });
    const info = announceRounds || announceHalfway ? [this.t().timer.roundInfo] : [];
    return [...info, ...new Set(labels)].join(', ') || t.none;
  });
}
