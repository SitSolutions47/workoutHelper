import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { SYNC_PARAMETER, dataFromLink } from '../../share/model/share-link';
import { QrCodeView } from '../../share/qr-code-view/qr-code-view';
import { CameraError, QrScanner } from '../../share/services/qr-scanner';
import { TimerSync } from '../services/timer-sync';

/**
 * Connecting takes two scans: first the device that shows the training scans the `invite`, then
 * the device that leads scans the `answer`.
 */
type Step = 'start' | 'invite' | 'scan-answer' | 'connecting' | 'scan-invite' | 'answer';

/** Connects devices, so that they run the same training. */
@Component({
  selector: 'app-sync-page',
  imports: [Icon, PageHeader, QrCodeView],
  templateUrl: './sync-page.html',
  styleUrl: './sync-page.scss',
})
export class SyncPage {
  private readonly scanner = inject(QrScanner);
  private readonly player = inject(SoundPlayer);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly sync = inject(TimerSync);
  protected readonly t = inject(I18n).t;

  protected readonly step = signal<Step>('start');
  protected readonly code = signal<string | undefined>(undefined);
  protected readonly error = signal<
    'invalid' | 'network' | 'failed' | 'cameraDenied' | 'cameraMissing' | undefined
  >(undefined);
  protected readonly isScanning = computed(
    () => this.step() === 'scan-answer' || this.step() === 'scan-invite',
  );
  protected readonly texts = computed(() => {
    const t = this.t().sync;
    switch (this.step()) {
      case 'invite':
        return { heading: t.inviteHeading, hint: t.inviteHint, label: t.inviteLabel };
      case 'scan-answer':
        return { heading: t.answerScanHeading, hint: t.answerScanHint, label: '' };
      case 'scan-invite':
        return { heading: t.followScanHeading, hint: t.followScanHint, label: '' };
      case 'answer':
        return { heading: t.answerHeading, hint: t.answerHint, label: t.answerLabel };
      default:
        return { heading: t.connecting, hint: '', label: '' };
    }
  });

  protected readonly followerStatus = computed(() => {
    const t = this.t().sync;
    if (this.sync.isInterrupted()) {
      return t.interrupted;
    }
    return this.sync.canShow() ? t.running : t.waiting;
  });

  private readonly connected = computed(
    () => this.sync.deviceCount() + (this.sync.isFollowing() ? 1 : 0),
  );
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private scanning: AbortController | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.scanning?.abort();
      this.sync.cancel();
    });
    // Back to the overview once another device is connected, or couldn't be.
    let connected = this.connected();
    effect(() => {
      const before = connected;
      connected = this.connected();
      if (connected > before) {
        untracked(() => this.goTo('start'));
      }
    });
    effect(() => {
      if (this.sync.hasFailed()) {
        untracked(() => this.stopWith('failed'));
      }
    });
    // Scanned with the camera app, see the redirect in the app's routes.
    const route = inject(ActivatedRoute);
    const { fragment } = route.snapshot;
    if (fragment) {
      // An invitation works only once, so going back or reloading must not use it again.
      void inject(Router).navigate([], { relativeTo: route, replaceUrl: true });
      void this.join(`#${fragment}`);
    }
  }

  protected async lead(): Promise<void> {
    this.player.unlock();
    this.goTo('invite');
    const code = await this.sync.invite();
    if (this.step() !== 'invite') {
      return;
    }
    if (code) {
      this.code.set(`${this.document.baseURI.split('#')[0]}#${SYNC_PARAMETER}${code}`);
    } else {
      this.stopWith('network');
    }
  }

  protected async scanAnswer(): Promise<void> {
    const text = await this.scan('scan-answer');
    if (text === undefined) {
      return;
    }
    this.goTo('connecting');
    if (!(await this.sync.complete(text))) {
      // The invitation is still good.
      this.error.set('invalid');
      void this.scanAnswer();
    }
  }

  protected async follow(): Promise<void> {
    // So that it can play sounds later, which starts without a tap on this device.
    this.player.unlock();
    const text = await this.scan('scan-invite');
    if (text !== undefined) {
      await this.join(text);
    }
  }

  protected cancel(): void {
    this.sync.cancel();
    this.goTo('start');
  }

  private async join(link: string): Promise<void> {
    this.goTo('connecting');
    const result = await this.sync.join(dataFromLink(link, SYNC_PARAMETER) ?? '');
    if (this.step() !== 'connecting') {
      return;
    }
    if (typeof result === 'string') {
      this.stopWith(result);
    } else {
      this.goTo('answer');
      this.code.set(result.code);
    }
  }

  private stopWith(error: 'invalid' | 'network' | 'failed' | 'cameraDenied' | 'cameraMissing') {
    this.goTo('start');
    this.error.set(error);
  }

  private goTo(step: Step): void {
    this.scanning?.abort();
    this.code.set(undefined);
    if (step !== 'connecting') {
      this.error.set(undefined);
    }
    this.step.set(step);
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  /** The text of a code, or undefined if the user did something else instead. */
  private async scan(step: 'scan-answer' | 'scan-invite'): Promise<string | undefined> {
    const error = this.error();
    this.goTo(step);
    this.error.set(error);
    const controller = new AbortController();
    this.scanning = controller;
    await new Promise<void>((resolve) =>
      afterNextRender(() => resolve(), { injector: this.injector }),
    );
    const video = this.video()?.nativeElement;
    if (!video) {
      return undefined;
    }
    try {
      return await this.scanner.scan(video, controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) {
        const isDenied = reason instanceof CameraError && reason.reason === 'denied';
        this.sync.cancel();
        this.stopWith(isDenied ? 'cameraDenied' : 'cameraMissing');
      }
      return undefined;
    }
  }
}
