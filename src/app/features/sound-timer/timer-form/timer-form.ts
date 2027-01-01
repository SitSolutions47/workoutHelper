import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { Stepper } from '../../../shared/stepper/stepper';
import { SPOKEN_COUNTDOWN } from '../sounds/sound-catalog';
import { TIMER_LIMITS, TimerSettings, intervalOptions } from '../model/timer-settings';
import { SoundLibrary } from '../services/sound-library';
import { FocusPicker } from '../focus-picker/focus-picker';
import { SoundPicker } from '../sound-picker/sound-picker';
import { SoundSelect } from '../sound-select/sound-select';

/** Everything that can be set for a timer. Rarely changed settings are collapsed. */
@Component({
  selector: 'app-timer-form',
  imports: [FormField, Icon, SelectField, Stepper, FocusPicker, SoundPicker, SoundSelect],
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

  /** Every interval that splits the round evenly; an unfitting current value stays visible. */
  protected readonly intervalOptions = computed<SelectOption<number>[]>(() => {
    const t = this.t().timer;
    const { workSeconds, intervalSeconds } = this.value();
    const options: SelectOption<number>[] = [
      { value: 0, label: t.off },
      ...intervalOptions(workSeconds).map((seconds) => ({
        value: seconds,
        label: t.intervalOption(formatClock(seconds), workSeconds / seconds),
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

  constructor() {
    // A changed round duration can make the chosen interval impossible; that must not stay hidden.
    afterRenderEffect(() => {
      if (this.intervalInvalid()) {
        this.structurePanel().nativeElement.open = true;
      }
    });
  }

  // Shown on the collapsed cards.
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
