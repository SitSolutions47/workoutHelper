import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Stepper } from '../../../shared/stepper/stepper';
import { LevelFrame, SENSITIVITY_LIMITS, calibrate, hitThreshold } from '../model/hit-detector';
import { HitListener } from '../services/hit-listener';
import { PunchSettings } from '../services/punch-settings';

/** What the meter shows, in decibels. */
const METER_MIN = -60;
const METER_INTERVAL_MS = 100;
/** How long the two steps of setting it automatically take. */
const SURROUNDINGS_MS = 4000;
const HITS_MS = 7000;

type Calibration = 'quiet' | 'hit' | 'done' | 'failed';

/** Turns the punch counter on, and lets the user try it and adapt it to the place. */
@Component({
  selector: 'app-punches-page',
  imports: [Icon, PageHeader, Stepper],
  templateUrl: './punches-page.html',
  styleUrl: './punches-page.scss',
})
export class PunchesPage {
  protected readonly settings = inject(PunchSettings);
  protected readonly listener = inject(HitListener);
  private readonly player = inject(SoundPlayer);
  protected readonly t = inject(I18n).t;
  protected readonly limits = SENSITIVITY_LIMITS;

  protected readonly count = signal(0);
  protected readonly calibration = signal<Calibration | undefined>(undefined);
  protected readonly isCalibrating = computed(() => {
    const step = this.calibration();
    return step === 'quiet' || step === 'hit';
  });
  protected readonly isListening = computed(() => {
    const status = this.listener.status();
    return status === 'on' || status === 'starting';
  });

  private readonly level = signal(METER_MIN);
  protected readonly levelTransform = computed(() => `scaleX(${position(this.level())})`);
  protected readonly threshold = computed(
    () => position(hitThreshold(this.settings.sensitivity())) * 100,
  );

  private frames: LevelFrame[] = [];
  private loudest = METER_MIN;
  private meterAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected toggle(): void {
    if (this.isListening()) {
      this.stop();
    } else {
      void this.listen();
    }
  }

  protected async calibrate(): Promise<void> {
    await this.listen();
    if (this.listener.status() !== 'on') {
      return;
    }
    this.calibration.set('quiet');
    this.frames = [];
    this.timer = setTimeout(() => {
      const surroundings = this.frames;
      this.frames = [];
      this.calibration.set('hit');
      this.timer = setTimeout(() => this.finish(surroundings), HITS_MS);
    }, SURROUNDINGS_MS);
  }

  private finish(surroundings: readonly LevelFrame[]): void {
    const sensitivity = calibrate(surroundings, this.frames);
    if (sensitivity !== undefined) {
      this.settings.sensitivity.set(sensitivity);
    }
    this.calibration.set(sensitivity === undefined ? 'failed' : 'done');
    this.count.set(0);
  }

  private async listen(): Promise<void> {
    this.stop();
    this.count.set(0);
    this.player.unlock();
    await this.listener.start({
      hit: () => this.count.update((count) => count + 1),
      frames: (frames) => this.measure(frames),
    });
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.calibration.set(undefined);
    this.level.set(METER_MIN);
    this.listener.stop();
  }

  private measure(frames: readonly LevelFrame[]): void {
    if (this.isCalibrating()) {
      this.frames.push(...frames);
    }
    this.loudest = Math.max(this.loudest, ...frames.map((frame) => frame.full));
    const now = performance.now();
    if (now - this.meterAt >= METER_INTERVAL_MS) {
      this.level.set(this.loudest);
      this.loudest = METER_MIN;
      this.meterAt = now;
    }
  }
}

/** From 0 to 1. */
function position(decibels: number): number {
  return Math.min(1, Math.max(0, 1 - decibels / METER_MIN));
}
