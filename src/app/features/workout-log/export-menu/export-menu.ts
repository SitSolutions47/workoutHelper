import { Component, inject, viewChild } from '@angular/core';
import { canShareFile, openShareMenu, saveFile } from '../../../core/files/save-file';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { MenuOption, OptionsMenu } from '../../../shared/options-menu/options-menu';
import { LogEntry } from '../../training-log/model/log-entry';
import { toCsv, toDate, toText } from '../model/export-workouts';

/** Menu with the ways to take logged workouts out of the app. */
@Component({
  selector: 'app-export-menu',
  imports: [OptionsMenu],
  template: `<app-options-menu />`,
})
export class ExportMenu {
  private readonly i18n = inject(I18n);
  private readonly toaster = inject(Toaster);
  private readonly menu = viewChild.required(OptionsMenu);

  /** With one workout, it can also be sent as text. */
  open(entries: readonly LogEntry[]): void {
    const t = this.i18n.t().workoutLog.export;
    const format = { t: this.i18n.t(), locale: this.i18n.locale() };
    const isSingle = entries.length === 1;
    const name = isSingle
      ? `workout-${toDate(entries[0].startedAt)}`
      : `workouts-${toDate(Date.now())}`;
    const file = new File([toCsv(entries, format)], `${name}.csv`, { type: 'text/csv' });
    this.menu().open(isSingle ? t.action : t.allHeading, [
      { icon: 'download', label: t.saveTable, run: () => saveFile(file) },
      ...(canShareFile(file) ? [this.shareOption('share', t.shareTable, { files: [file] })] : []),
      ...(isSingle ? this.textOptions(toText(entries[0], format)) : []),
    ]);
  }

  private textOptions(text: string): MenuOption[] {
    const t = this.i18n.t().workoutLog.export;
    return [
      ...('share' in navigator ? [this.shareOption('note', t.shareText, { text })] : []),
      { icon: 'copy', label: t.copyText, run: () => void this.copy(text) },
    ];
  }

  private shareOption(icon: MenuOption['icon'], label: string, data: ShareData): MenuOption {
    return {
      icon,
      label,
      run: () =>
        void openShareMenu(data).then((worked) => {
          if (!worked) {
            this.toaster.show({ message: this.i18n.t().workoutLog.export.failed });
          }
        }),
    };
  }

  private async copy(text: string): Promise<void> {
    const t = this.i18n.t().workoutLog.export;
    try {
      await navigator.clipboard.writeText(text);
      this.toaster.show({ message: t.copied });
    } catch {
      this.toaster.show({ message: t.failed });
    }
  }
}
