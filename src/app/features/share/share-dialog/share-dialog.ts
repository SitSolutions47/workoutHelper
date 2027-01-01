import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { canShareFile, openShareMenu, saveFile } from '../../../core/files/save-file';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { SharedItem, itemName, ownSoundIds } from '../model/shared-item';
import { QrCodeView } from '../qr-code-view/qr-code-view';
import { Sharing } from '../services/sharing';

/** Longer links make codes too fine for a phone camera to read from another screen. */
const MAX_QR_LENGTH = 1400;

/** Offers the ways to get a timer or workout onto another device. */
@Component({
  selector: 'app-share-dialog',
  imports: [Icon, QrCodeView],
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
  protected readonly isTooLarge = computed(() => (this.link()?.length ?? 0) > MAX_QR_LENGTH);
  protected readonly canShareFile = computed(() => {
    const file = this.file();
    return file !== undefined && canShareFile(file);
  });
  protected readonly canShareLink = typeof navigator.share === 'function';
  protected readonly message = signal<'copied' | 'failed' | undefined>(undefined);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(item: SharedItem): void {
    this.item.set(item);
    this.link.set(undefined);
    this.file.set(undefined);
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
      await this.share({ files: [file] });
    }
  }

  protected saveFile(): void {
    const file = this.file();
    if (file) {
      saveFile(file);
    }
  }

  protected async sendLink(): Promise<void> {
    await this.share({ url: this.link() });
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link() ?? '');
      this.message.set('copied');
    } catch {
      this.message.set('failed');
    }
  }

  private async share(data: ShareData): Promise<void> {
    this.message.set(undefined);
    if (!(await openShareMenu(data))) {
      this.message.set('failed');
    }
  }

  private async prepare(item: SharedItem): Promise<void> {
    const isCurrent = () => this.item() === item;
    const link = await this.sharing.createLink(item);
    if (isCurrent()) {
      this.link.set(link);
    }
    const file = await this.sharing.createFile(item);
    if (isCurrent()) {
      this.file.set(file);
    }
  }
}
