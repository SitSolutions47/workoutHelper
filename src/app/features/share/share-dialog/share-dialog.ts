import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SharedItem, itemName, ownSoundIds } from '../model/shared-item';
import { Sharing } from '../services/sharing';

/** Longer links make codes too fine for a phone camera to read from another screen. */
const MAX_QR_LENGTH = 1400;

/** A QR code as an SVG path, one unit per module. */
interface QrCode {
  readonly size: number;
  readonly path: string;
}

/** Offers the ways to get a timer or workout onto another device. */
@Component({
  selector: 'app-share-dialog',
  imports: [Icon],
  templateUrl: './share-dialog.html',
  styleUrl: './share-dialog.scss',
})
export class ShareDialog {
  private readonly sharing = inject(Sharing);
  protected readonly t = inject(I18n).t;

  private readonly item = signal<SharedItem | undefined>(undefined);
  protected readonly title = computed(() => {
    const item = this.item();
    return item ? this.t().share.title(itemName(item)) : '';
  });
  protected readonly hasOwnSounds = computed(() => {
    const item = this.item();
    return item !== undefined && ownSoundIds(item).length > 0;
  });
  protected readonly link = signal<string | undefined>(undefined);
  /** Created upfront: the share menu only opens directly after a tap, not after waiting. */
  protected readonly file = signal<File | undefined>(undefined);
  protected readonly qrCode = signal<QrCode | 'too-large' | undefined>(undefined);
  protected readonly canShareFile = computed(() => {
    const file = this.file();
    return file !== undefined && navigator.canShare?.({ files: [file] }) === true;
  });
  protected readonly canShareLink = typeof navigator.share === 'function';
  protected readonly message = signal<'copied' | 'failed' | undefined>(undefined);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(item: SharedItem): void {
    this.item.set(item);
    this.link.set(undefined);
    this.file.set(undefined);
    this.qrCode.set(undefined);
    this.message.set(undefined);
    this.dialog().nativeElement.showModal();
    this.prepare(item).catch(() => this.message.set('failed'));
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected async sendFile(): Promise<void> {
    const file = this.file();
    if (file) {
      await this.openShareMenu({ files: [file] });
    }
  }

  protected saveFile(): void {
    const file = this.file();
    if (file) {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      // The download has to start before the address is taken away.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  }

  protected async sendLink(): Promise<void> {
    await this.openShareMenu({ url: this.link() });
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link() ?? '');
      this.message.set('copied');
    } catch {
      this.message.set('failed');
    }
  }

  private async openShareMenu(data: ShareData): Promise<void> {
    this.message.set(undefined);
    try {
      await navigator.share(data);
    } catch (error) {
      // Closing the share menu without choosing anything isn't a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.message.set('failed');
      }
    }
  }

  private async prepare(item: SharedItem): Promise<void> {
    const isCurrent = () => this.item() === item;
    const link = await this.sharing.createLink(item);
    if (isCurrent()) {
      this.link.set(link);
      const code = link.length > MAX_QR_LENGTH ? 'too-large' : await createQrCode(link);
      this.qrCode.set(code);
    }
    const file = await this.sharing.createFile(item);
    if (isCurrent()) {
      this.file.set(file);
    }
  }
}

async function createQrCode(text: string): Promise<QrCode> {
  const { default: encodeQR } = await import('qr');
  // Shown on a screen, so nothing is dirty or torn: low correction keeps the modules large.
  const modules = encodeQR(text, 'raw', { ecc: 'low', border: 4 });
  const path = modules
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return { size: modules.length, path };
}
