import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { canShareFile, openShareMenu, saveFile } from '../../../core/files/save-file';
import { I18n } from '../../../core/i18n/i18n';
import { StorageProtection } from '../../../core/storage/storage-protection';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { Backup, BackupContents, contentsOf } from '../model/backup';
import { Backups } from '../services/backups';

/** Saves everything in the app into a file, or restores it from one. */
@Component({
  selector: 'app-backup-page',
  imports: [Icon, PageHeader],
  template: `
    <app-page-header [heading]="t().backup.heading" backLink="/settings" />

    <main class="page">
      @if (found(); as backup) {
        <section class="card stack" aria-labelledby="found-heading">
          <h2 #foundHeading id="found-heading" class="section-heading" tabindex="-1">
            {{ t().backup.found(formatDate(backup.createdAt)) }}
          </h2>
          <p>{{ describe(foundContents()) }}</p>
          @if (replaced(); as contents) {
            <p class="warning">{{ t().backup.replaces(contents) }}</p>
          }
          @if (failed()) {
            <p class="error-text" role="alert">{{ t().backup.restoreFailed }}</p>
          }
          <div class="button-row">
            <button
              type="button"
              class="button button--secondary"
              [disabled]="isRestoring()"
              (click)="cancel()"
            >
              {{ t().common.cancel }}
            </button>
            <button
              type="button"
              class="button button--primary"
              [disabled]="isRestoring()"
              (click)="restore(backup)"
            >
              {{ t().backup.restore }}
            </button>
          </div>
        </section>
      } @else {
        <section class="card stack" aria-labelledby="save-heading">
          <h2 id="save-heading" class="section-heading">{{ t().backup.saveHeading }}</h2>
          <p>{{ t().backup.saveIntro }}</p>
          <p class="contents">{{ describe(contents) }}</p>
          <button
            type="button"
            class="button button--primary"
            [disabled]="!file.hasValue()"
            (click)="save()"
          >
            <app-icon name="download" />
            {{ t().backup.save }}
          </button>
          @if (canShare()) {
            <button type="button" class="button button--secondary" (click)="share()">
              <app-icon name="share" />
              {{ t().backup.share }}
            </button>
          }
          <p class="hint">{{ t().backup.saveHint }}</p>
          @if (isUnprotected()) {
            <p class="hint">{{ t().backup.unprotected }}</p>
          }
          @if (shareFailed()) {
            <p class="error-text" role="alert">{{ t().backup.shareFailed }}</p>
          }
        </section>

        <section class="card stack" aria-labelledby="restore-heading">
          <h2 id="restore-heading" class="section-heading">{{ t().backup.restoreHeading }}</h2>
          <p>{{ t().backup.restoreIntro }}</p>
          <button
            #chooseButton
            type="button"
            class="button button--secondary"
            (click)="fileInput.click()"
          >
            <app-icon name="folder-open" />
            {{ t().backup.choose }}
          </button>
          <!-- Opened by the button above; hidden controls can't be reached themselves. -->
          <input
            #fileInput
            type="file"
            accept=".txt,.json,text/plain,application/json"
            hidden
            (change)="open($event)"
          />
          @if (error(); as key) {
            <p class="error-text" role="alert">{{ t().backup[key] }}</p>
          }
        </section>
      }
    </main>
  `,
  styles: `
    .stack {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .contents,
    .warning {
      font-weight: 600;
    }
  `,
})
export class BackupPage {
  private readonly backups = inject(Backups);
  private readonly injector = inject(Injector);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly contents = this.backups.contents();
  /** Created upfront: the share menu only opens directly after a tap, not after waiting. */
  protected readonly file = resource({ loader: () => this.backups.create() });
  protected readonly canShare = computed(
    () => this.file.hasValue() && canShareFile(this.file.value()),
  );
  protected readonly shareFailed = signal(false);
  private readonly protection = inject(StorageProtection);
  private readonly isProtected = resource({ loader: () => this.protection.isProtected() });
  protected readonly isUnprotected = computed(
    () => this.isProtected.hasValue() && this.isProtected.value() === false,
  );

  protected readonly found = signal<Backup | undefined>(undefined);
  protected readonly foundContents = computed(() => contentsOf(this.found()?.values ?? {}));
  /** What would be lost; undefined when there is nothing on this device yet. */
  protected readonly replaced = computed(() =>
    isEmpty(this.contents) ? undefined : this.describe(this.contents),
  );
  protected readonly error = signal<'invalid' | 'newer' | undefined>(undefined);
  protected readonly isRestoring = signal(false);
  protected readonly failed = signal(false);

  private readonly foundHeading = viewChild<ElementRef<HTMLElement>>('foundHeading');
  private readonly chooseButton = viewChild<ElementRef<HTMLElement>>('chooseButton');

  protected save(): void {
    if (this.file.hasValue()) {
      saveFile(this.file.value());
    }
  }

  protected async share(): Promise<void> {
    if (this.file.hasValue()) {
      this.shareFailed.set(!(await openShareMenu({ files: [this.file.value()] })));
    }
  }

  protected async open(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const result = await this.backups.read(file);
    // Cleared, so picking the same file again still counts as a change.
    input.value = '';
    const isBackup = typeof result === 'object';
    this.error.set(isBackup ? undefined : result);
    if (isBackup) {
      this.failed.set(false);
      this.found.set(result);
      // The controls used to open it are gone.
      this.focusAfterRender(() => this.foundHeading());
    }
  }

  protected cancel(): void {
    this.found.set(undefined);
    this.focusAfterRender(() => this.chooseButton());
  }

  protected async restore(backup: Backup): Promise<void> {
    this.isRestoring.set(true);
    this.failed.set(false);
    try {
      await this.backups.restore(backup);
    } catch {
      this.failed.set(true);
      this.isRestoring.set(false);
    }
  }

  protected describe(contents: BackupContents): string {
    const t = this.t().backup;
    return isEmpty(contents) ? t.onlySettings : t.contents(contents);
  }

  protected formatDate(date: Date): string {
    return date.toLocaleString(this.i18n.locale(), { dateStyle: 'long', timeStyle: 'short' });
  }

  private focusAfterRender(element: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => element()?.nativeElement.focus(), { injector: this.injector });
  }
}

function isEmpty(contents: BackupContents): boolean {
  return Object.values(contents).every((count) => count === 0);
}
