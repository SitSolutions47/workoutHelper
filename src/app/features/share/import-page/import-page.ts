import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Translations } from '../../../core/i18n/de';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { summarizeSettings, summarizeWorkout } from '../../sound-timer/model/timer-summary';
import {
  timerSegments,
  workoutSegments,
} from '../../sound-timer/workout-timeline/timeline-segments';
import { WorkoutTimeline } from '../../sound-timer/workout-timeline/workout-timeline';
import { SharedEntry, SharedPackage, UnpackResult, itemName } from '../model/shared-item';
import { CameraError, QrScanner } from '../services/qr-scanner';
import { Sharing } from '../services/sharing';

/** Receives a timer, a workout or a group of them from another device: by QR code, file or link. */
@Component({
  selector: 'app-import-page',
  imports: [Icon, PageHeader, WorkoutTimeline],
  templateUrl: './import-page.html',
  styleUrl: './import-page.scss',
})
export class ImportPage {
  private readonly sharing = inject(Sharing);
  private readonly scanner = inject(QrScanner);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly injector = inject(Injector);
  protected readonly t = inject(I18n).t;

  protected readonly found = signal<SharedPackage | undefined>(undefined);
  protected readonly error = signal<
    'invalid' | 'newer' | 'cameraDenied' | 'cameraMissing' | undefined
  >(undefined);
  protected readonly isScanning = signal(false);
  protected readonly isAdding = signal(false);

  protected readonly preview = computed(() => {
    const found = this.found();
    if (!found) {
      return undefined;
    }
    const { item, sounds } = found;
    const t = this.t();
    const isGroup = item.kind === 'group';
    return {
      kind: isGroup ? t.import.group : item.kind === 'timer' ? t.import.timer : t.import.workout,
      name: itemName(item),
      summary: isGroup ? t.import.groupSummary(item.entries.length) : summarizeEntry(item, t),
      segments: isGroup
        ? []
        : item.kind === 'timer'
          ? timerSegments(item.settings)
          : workoutSegments(item.workout),
      entries: isGroup
        ? item.entries.map((entry) => ({
            name: itemName(entry),
            summary: summarizeEntry(entry, t),
          }))
        : [],
      sounds: sounds.length > 0 ? t.import.withSounds(sounds.length) : '',
    };
  });

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly result = viewChild<ElementRef<HTMLElement>>('result');
  private scanning: AbortController | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopScan());
    // Opened through a shared link, see the redirect in the app's routes.
    const fragment = inject(ActivatedRoute).snapshot.fragment;
    if (fragment) {
      void this.openLink(`#${fragment}`);
    }
  }

  protected startScan(): void {
    this.error.set(undefined);
    this.isScanning.set(true);
    afterNextRender(() => void this.scan(), { injector: this.injector });
  }

  protected stopScan(): void {
    this.scanning?.abort();
    this.isScanning.set(false);
  }

  protected async openFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared, so picking the same file again still counts as a change.
    input.value = '';
    if (file) {
      this.show(await this.sharing.readFile(file));
    }
  }

  protected async openLink(link: string): Promise<void> {
    this.show(await this.sharing.readLink(link));
  }

  protected async add(): Promise<void> {
    const found = this.found();
    if (!found || this.isAdding()) {
      return;
    }
    this.isAdding.set(true);
    const { path, soundsSaved } = await this.sharing.add(found);
    await this.router.navigate([...path], { replaceUrl: true });
    const t = this.t().import;
    this.toaster.show({
      message: soundsSaved ? t.added(itemName(found.item)) : t.soundsFailed,
    });
  }

  protected reset(): void {
    this.found.set(undefined);
    this.error.set(undefined);
  }

  private async scan(): Promise<void> {
    const video = this.video()?.nativeElement;
    if (!video) {
      return;
    }
    const controller = new AbortController();
    this.scanning = controller;
    try {
      const text = await this.scanner.scan(video, controller.signal);
      if (text) {
        this.stopScan();
        await this.openLink(text);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.stopScan();
        const denied = error instanceof CameraError && error.reason === 'denied';
        this.error.set(denied ? 'cameraDenied' : 'cameraMissing');
      }
    }
  }

  private show(result: UnpackResult): void {
    if (typeof result === 'string') {
      this.found.set(undefined);
      this.error.set(result);
      return;
    }
    this.error.set(undefined);
    this.found.set(result);
    // The controls used to open it are gone.
    afterNextRender(() => this.result()?.nativeElement.focus(), { injector: this.injector });
  }
}

function summarizeEntry(entry: SharedEntry, t: Translations): string {
  return entry.kind === 'timer'
    ? summarizeSettings(entry.settings, t)
    : summarizeWorkout(entry.workout, t);
}
