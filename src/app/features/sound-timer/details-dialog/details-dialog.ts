import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormField, FormRoot, form, maxLength, validate } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { SelectField, SelectOption } from '../../../shared/select-field/select-field';
import { FAVORITE_LIMITS } from '../model/favorite';
import { GROUP_NAME_LIMIT } from '../model/group';
import { GroupedList, ListItem } from '../services/grouped-list';

/** Group select values that aren't group ids. */
const NO_GROUP = '';
const NEW_GROUP = '#new';

export type ItemDetails = Pick<ListItem, 'name' | 'description' | 'groupId'>;

interface DetailsRequest {
  readonly title: string;
  /** The item that is changed, if it isn't a new one. */
  readonly id?: string;
  readonly initial: ItemDetails;
  readonly save: (details: ItemDetails) => void;
}

/** Modal for the name, description and group of a favorite or workout. */
@Component({
  selector: 'app-details-dialog',
  imports: [FormField, FormRoot, SelectField],
  template: `
    <dialog #dialog class="dialog" aria-labelledby="details-dialog-title">
      <form class="dialog-body" [formRoot]="detailsForm">
        <h2 id="details-dialog-title" class="section-heading">
          {{ title() }}
        </h2>

        <label class="field">
          <span>{{ t().presets.nameLabel }}</span>
          <input
            class="text-input"
            type="text"
            autocomplete="off"
            enterkeyhint="next"
            [formField]="detailsForm.name"
            [attr.aria-invalid]="showNameError()"
            [attr.aria-describedby]="
              showNameError() ? 'details-name-error details-name-count' : 'details-name-count'
            "
          />
          <span class="field-meta">
            <span id="details-name-error" class="error-text">
              {{ nameError() }}
            </span>
            <span id="details-name-count">{{ nameCount() }}</span>
          </span>
        </label>

        <label class="field">
          <span>{{ t().presets.descriptionLabel }}</span>
          <textarea
            class="text-input"
            rows="3"
            [formField]="detailsForm.description"
            aria-describedby="details-description-count"
          ></textarea>
          <span class="field-meta">
            <span></span>
            <span id="details-description-count">{{ descriptionCount() }}</span>
          </span>
        </label>

        <app-select-field
          [stacked]="true"
          [label]="t().presets.groupLabel"
          [options]="groupOptions()"
          [formField]="detailsForm.groupId"
        />

        @if (isNewGroup()) {
          <label class="field">
            <span>{{ t().presets.newGroupNameLabel }}</span>
            <input
              class="text-input"
              type="text"
              autocomplete="off"
              enterkeyhint="done"
              [formField]="detailsForm.newGroupName"
              [attr.aria-invalid]="showGroupError()"
              [attr.aria-describedby]="showGroupError() ? 'details-group-error' : null"
            />
            @if (showGroupError()) {
              <span id="details-group-error" class="error-text">
                {{ t().presets.groupNameRequired }}
              </span>
            }
          </label>
        }

        <div class="dialog-actions">
          <button type="button" class="button button--secondary" (click)="close()">
            {{ t().common.cancel }}
          </button>
          <button type="submit" class="button button--primary">{{ t().common.save }}</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .dialog {
      width: min(100% - 2rem, 28rem);
    }
    .field-meta .error-text {
      font-size: 0.875rem;
    }
  `,
})
export class DetailsDialog {
  /** Provides the groups to choose from, and gets the new ones. */
  readonly list = input.required<GroupedList<ListItem>>();

  protected readonly t = inject(I18n).t;
  protected readonly title = signal('');
  private readonly itemId = signal<string | undefined>(undefined);
  private save: DetailsRequest['save'] | undefined;

  private readonly model = signal({
    name: '',
    description: '',
    groupId: NO_GROUP,
    newGroupName: '',
  });
  protected readonly detailsForm = form(
    this.model,
    (path) => {
      maxLength(path.name, FAVORITE_LIMITS.name);
      validate(path.name, ({ value }) =>
        value().trim() === '' ? { kind: 'required' } : undefined,
      );
      validate(path.name, ({ value }) =>
        this.list().isNameTaken(value(), this.itemId()) ? { kind: 'taken' } : undefined,
      );
      maxLength(path.description, FAVORITE_LIMITS.description);
      maxLength(path.newGroupName, GROUP_NAME_LIMIT);
      validate(path.newGroupName, ({ value, valueOf }) =>
        valueOf(path.groupId) === NEW_GROUP && value().trim() === ''
          ? { kind: 'required' }
          : undefined,
      );
    },
    {
      submission: {
        action: async (field) => {
          const { name, description, groupId, newGroupName } = field().value();
          this.save?.({
            name: name.trim(),
            description: description.trim(),
            groupId:
              groupId === NEW_GROUP
                ? this.list().addGroup(newGroupName.trim()).id
                : groupId || undefined,
          });
          this.close();
        },
        // The keyboard may cover the message, so the field it's about gets the focus.
        onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
      },
    },
  );

  protected readonly nameCount = computed(() =>
    this.t().common.characterCount(this.model().name.length, FAVORITE_LIMITS.name),
  );
  protected readonly descriptionCount = computed(() =>
    this.t().common.characterCount(this.model().description.length, FAVORITE_LIMITS.description),
  );
  protected readonly showNameError = computed(
    () => this.detailsForm.name().touched() && this.detailsForm.name().invalid(),
  );
  protected readonly nameError = computed(() => {
    if (!this.showNameError()) {
      return '';
    }
    const isTaken = this.detailsForm
      .name()
      .errors()
      .some(({ kind }) => kind === 'taken');
    return isTaken ? this.t().presets.nameTaken : this.t().presets.nameRequired;
  });
  protected readonly isNewGroup = computed(() => this.model().groupId === NEW_GROUP);
  protected readonly showGroupError = computed(
    () => this.detailsForm.newGroupName().touched() && this.detailsForm.newGroupName().invalid(),
  );
  protected readonly groupOptions = computed<SelectOption<string>[]>(() => [
    { value: NO_GROUP, label: this.t().presets.noGroup },
    ...this.list()
      .groups()
      .map((group) => ({ value: group.id, label: group.name })),
    { value: NEW_GROUP, label: this.t().presets.newGroupOption },
  ]);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open({ title, id, initial, save }: DetailsRequest): void {
    const groupExists = this.list()
      .groups()
      .some((group) => group.id === initial.groupId);
    this.title.set(title);
    this.itemId.set(id);
    this.save = save;
    this.detailsForm().reset({
      name: initial.name.slice(0, FAVORITE_LIMITS.name),
      description: initial.description,
      groupId: groupExists && initial.groupId ? initial.groupId : NO_GROUP,
      newGroupName: '',
    });
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }
}
