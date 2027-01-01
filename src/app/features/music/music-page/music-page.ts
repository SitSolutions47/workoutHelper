import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormField, form, maxLength, validate } from '@angular/forms/signals';
import { OtherAppsAudio } from '../../../core/audio/other-apps-audio';
import { formatClock } from '../../../core/format/format-clock';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';
import { Icon } from '../../../shared/icon/icon';
import { PageHeader } from '../../../shared/page-header/page-header';
import { SelectField } from '../../../shared/select-field/select-field';
import { Stepper } from '../../../shared/stepper/stepper';
import {
  BREAK_MODES,
  MUSIC_LIMITS,
  MusicLibrary,
  Track,
  isMusicLink,
  musicAppName,
} from '../services/music-library';

/** The user's own music, and what works together with other music apps. */
@Component({
  selector: 'app-music-page',
  imports: [ConfirmDialog, FormField, Icon, PageHeader, SelectField, Stepper],
  templateUrl: './music-page.html',
  styleUrl: './music-page.scss',
})
export class MusicPage {
  protected readonly library = inject(MusicLibrary);
  protected readonly otherApps = inject(OtherAppsAudio);
  private readonly toaster = inject(Toaster);
  protected readonly t = inject(I18n).t;
  protected readonly limits = MUSIC_LIMITS;
  protected readonly formatPercent = (percent: number) => `${percent} %`;

  protected readonly isAdding = signal(false);
  /** Why some files weren't added. */
  protected readonly problem = signal('');
  protected readonly tracks = computed(() =>
    this.library
      .tracks()
      .map((track) => ({ track, length: formatClock(Math.round(track.seconds)) })),
  );
  protected readonly total = computed(() => {
    const tracks = this.library.tracks();
    const seconds = tracks.reduce((sum, track) => sum + track.seconds, 0);
    const megabytes = tracks.reduce((sum, track) => sum + track.bytes, 0) / 1_000_000;
    return this.t().music.total(
      tracks.length,
      this.t().units.roughDuration(seconds),
      Math.ceil(megabytes),
    );
  });
  protected readonly breakOptions = computed(() =>
    BREAK_MODES.map((value) => ({ value, label: this.t().music.breakModes[value] })),
  );

  private readonly link = signal({ link: this.library.settings().link });
  protected readonly linkForm = form(this.link, (path) => {
    maxLength(path.link, 500);
    validate(path.link, ({ value }) => {
      const link = value().trim();
      return link === '' || isMusicLink(link) ? undefined : { kind: 'link' };
    });
  });
  protected readonly linkError = computed(
    () => this.linkForm.link().touched() && this.linkForm.link().invalid(),
  );
  protected readonly savedLink = computed(() => {
    const { link } = this.library.settings();
    return link && { link, app: musicAppName(link) };
  });

  private readonly confirmDialog = viewChild.required(ConfirmDialog);

  protected async add(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])];
    // So choosing the same file again is a change, too.
    input.value = '';
    if (files.length === 0 || this.isAdding()) {
      return;
    }
    this.isAdding.set(true);
    this.problem.set('');
    const { added, unplayable, isStorageFull } = await this.library.add(files);
    this.isAdding.set(false);
    const t = this.t().music;
    if (isStorageFull) {
      this.problem.set(t.storageFull);
    } else if (unplayable.length > 0) {
      this.problem.set(t.unplayable(unplayable.join(', ')));
    }
    if (added > 0) {
      this.toaster.show({ message: t.added(added) });
    }
  }

  protected async remove(track: Track): Promise<void> {
    const t = this.t().music;
    const confirmed = await this.confirmDialog().ask({
      title: t.deleteTitle(track.name),
      text: t.deleteText,
      confirmLabel: this.t().common.delete,
    });
    if (confirmed) {
      await this.library.remove(track.id);
    }
  }

  protected saveLink(): void {
    if (this.linkForm().valid()) {
      this.library.change({ link: this.link().link.trim() });
    }
  }
}
