import { Component, computed, inject, input, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n';
import { Toaster } from '../../../core/toast/toaster';
import { NameDialog } from '../../../shared/name-dialog/name-dialog';
import { MenuOption, OptionsMenu } from '../../../shared/options-menu/options-menu';
import { SharedEntry, SharedItem } from '../../share/model/shared-item';
import { ShareDialog } from '../../share/share-dialog/share-dialog';
import { DetailsDialog, ItemDetails } from '../details-dialog/details-dialog';
import { GROUP_NAME_LIMIT, Group } from '../model/group';
import { GroupedList, ListItem } from '../services/grouped-list';

/** Menus and dialogs for everything the user can do with a list's items and groups. */
@Component({
  selector: 'app-list-actions',
  imports: [DetailsDialog, NameDialog, OptionsMenu, ShareDialog],
  template: `
    <app-options-menu />
    <app-details-dialog [list]="list()" />
    <app-name-dialog [maxLength]="groupNameLimit" (saved)="onGroupNamed($event)" />
    <app-share-dialog />
  `,
})
export class ListActions<Item extends ListItem> {
  readonly list = input.required<GroupedList<Item>>();
  /** Address of the page for sorting this list. */
  readonly orderLink = input.required<string>();
  /** What to send when sharing an item; undefined when there's nothing in it yet. */
  readonly toShared = input.required<(item: Item) => SharedEntry | undefined>();

  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly t = inject(I18n).t;
  protected readonly groupNameLimit = GROUP_NAME_LIMIT;

  private readonly menu = viewChild.required(OptionsMenu);
  private readonly detailsDialog = viewChild.required(DetailsDialog);
  private readonly groupDialog = viewChild.required(NameDialog);
  private readonly shareDialog = viewChild.required(ShareDialog);
  protected onGroupNamed: (name: string) => void = () => undefined;

  private readonly canReorder = computed(
    () => this.list().all().length + this.list().groups().length > 1,
  );

  openItemMenu(item: Item): void {
    const t = this.t();
    const shared = this.toShared()(item);
    this.openMenu(item.name, [
      { icon: 'edit', label: t.list.rename, run: () => this.rename(item) },
      { icon: 'folder-open', label: t.list.moveToGroup, run: () => this.chooseGroup(item) },
      ...this.reorderOption(),
      { icon: 'copy', label: t.common.duplicate, run: () => this.duplicate(item) },
      ...(shared ? [this.shareOption(t.common.share, shared)] : []),
      { icon: 'delete', label: t.common.delete, isDanger: true, run: () => this.remove(item) },
    ]);
  }

  openGroupMenu(group: Group): void {
    const t = this.t();
    const entries = this.list()
      .all()
      .filter((item) => item.groupId === group.id)
      .map((item) => this.toShared()(item))
      .filter((entry) => entry !== undefined);
    this.openMenu(group.name, [
      ...(entries.length > 0
        ? [this.shareOption(t.list.shareGroup, { kind: 'group', name: group.name, entries })]
        : []),
      { icon: 'edit', label: t.list.renameGroup, run: () => this.renameGroup(group) },
      ...this.reorderOption(),
      {
        icon: 'delete',
        label: t.list.deleteGroup,
        isDanger: true,
        run: () => this.removeGroup(group),
      },
    ]);
  }

  /** For items that aren't part of the list. */
  openMenu(title: string, options: readonly MenuOption[]): void {
    this.menu().open(title, options);
  }

  share(item: SharedItem): void {
    this.shareDialog().open(item);
  }

  /** Asks for the details of a new item. */
  askDetails(title: string, name: string, save: (details: ItemDetails) => void): void {
    const initial = { name: this.list().freeName(name), description: '' };
    this.detailsDialog().open({ title, initial, save });
  }

  createGroup(): void {
    this.askGroupName(this.t().presets.createGroupTitle, (name) => this.list().addGroup(name));
  }

  private rename(item: Item): void {
    this.detailsDialog().open({
      title: this.t().list.renameTitle,
      id: item.id,
      initial: item,
      save: (details) => this.list().update(item.id, details as Partial<Item>),
    });
  }

  private chooseGroup(item: Item): void {
    const t = this.t();
    const groups = this.list().groups();
    const toNewGroup = () =>
      this.askGroupName(t.presets.createGroupTitle, (name) =>
        this.moveTo(item, this.list().addGroup(name)),
      );
    if (groups.length === 0) {
      toNewGroup();
      return;
    }
    this.openMenu(t.list.moveToGroup, [
      ...groups.map((group): MenuOption => ({
        icon: 'folder-open',
        label: group.name,
        isSelected: group.id === item.groupId,
        run: () => this.moveTo(item, group),
      })),
      {
        icon: 'remove',
        label: t.presets.noGroup,
        isSelected: !groups.some((group) => group.id === item.groupId),
        run: () => this.moveTo(item, undefined),
      },
      { icon: 'create-new-folder', label: t.presets.newGroupOption, run: toNewGroup },
    ]);
  }

  private moveTo(item: Item, group: Group | undefined): void {
    this.list().move(item.id, group?.id);
    const t = this.t().list;
    this.toaster.show({
      message: group ? t.movedToGroup(item.name, group.name) : t.movedOutOfGroup(item.name),
    });
  }

  private duplicate(item: Item): void {
    const copy = this.list().duplicate(item, this.t().workouts.copySuffix);
    this.toaster.show({ message: this.t().workouts.duplicated(copy.name) });
  }

  private remove(item: Item): void {
    const index = this.list().remove(item.id);
    this.offerUndo(this.t().presets.deleted(item.name), () => this.list().add(item, index));
  }

  private renameGroup(group: Group): void {
    this.askGroupName(
      this.t().presets.renameGroupTitle,
      (name) => this.list().renameGroup(group.id, name),
      group.name,
    );
  }

  private removeGroup(group: Group): void {
    const removed = this.list().removeGroup(group.id);
    if (removed) {
      this.offerUndo(this.t().presets.groupDeleted(group.name), () =>
        this.list().restoreGroup(removed),
      );
    }
  }

  private askGroupName(title: string, save: (name: string) => void, name?: string): void {
    const { groupNameLabel, groupNameRequired } = this.t().presets;
    this.onGroupNamed = save;
    this.groupDialog().open({ title, name, label: groupNameLabel, required: groupNameRequired });
  }

  private reorderOption(): MenuOption[] {
    return this.canReorder()
      ? [
          {
            icon: 'reorder',
            label: this.t().list.reorder,
            run: () => void this.router.navigateByUrl(this.orderLink()),
          },
        ]
      : [];
  }

  private shareOption(label: string, item: SharedItem): MenuOption {
    return { icon: 'share', label, run: () => this.share(item) };
  }

  private offerUndo(message: string, undo: () => void): void {
    this.toaster.show({
      message,
      action: { label: this.t().common.undo, run: undo },
      // The control that opened the menu is gone.
      focusAction: true,
    });
  }
}
