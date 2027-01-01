import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  model,
  output,
  viewChildren,
} from '@angular/core';
import { FormValueControl } from '@angular/forms/signals';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { moveElement } from '../model/group';
import { STATION_LIMITS } from '../model/timer-settings';
import { SoundLibrary } from '../services/sound-library';

/** The stations of a circuit: their names and order. */
@Component({
  selector: 'app-stations-editor',
  imports: [Icon],
  template: `
    <h3 class="heading" id="stations-heading">{{ t().timer.stations }}</h3>
    <ol class="stations" role="list" aria-labelledby="stations-heading">
      @for (name of value(); track $index) {
        <li class="station">
          <span class="number" aria-hidden="true">{{ $index + 1 }}</span>
          <input
            #nameInput
            class="text-input name"
            type="text"
            autocomplete="off"
            enterkeyhint="next"
            list="station-suggestions"
            [attr.aria-label]="t().timer.stationName($index + 1)"
            [attr.maxlength]="limits.name"
            [placeholder]="t().run.station($index + 1)"
            [value]="name"
            (input)="rename($index, $event)"
            (keydown.enter)="focusNext($index, $event)"
            (blur)="touch.emit()"
          />
          <button
            type="button"
            class="icon-button"
            [disabled]="$first"
            [attr.aria-label]="t().timer.stationUp(label($index))"
            (click)="moveUp($index)"
          >
            <app-icon name="arrow-up" />
          </button>
          <button
            type="button"
            class="icon-button"
            [disabled]="value().length <= limits.min"
            [attr.aria-label]="t().timer.stationRemove(label($index))"
            (click)="remove($index)"
          >
            <app-icon name="close" />
          </button>
        </li>
      }
    </ol>
    <datalist id="station-suggestions">
      @for (suggestion of suggestions(); track suggestion) {
        <option [value]="suggestion"></option>
      }
    </datalist>
    @if (value().length < limits.max) {
      <button type="button" class="text-button" (click)="add()">
        <app-icon name="add" />
        {{ t().timer.stationAdd }}
      </button>
    }
    <p class="hint">{{ t().timer.stationsHint }}</p>
  `,
  styles: `
    :host {
      display: block;
      margin: 0.5rem 0;
    }
    .heading {
      margin: 0 0 0.5rem;
      font-size: inherit;
      font-weight: 600;
    }
    .stations {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .station {
      display: flex;
      align-items: center;
    }
    .number {
      flex-shrink: 0;
      min-width: 1.625rem;
      color: var(--color-text-muted);
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
    .name {
      flex: 1;
      min-width: 0;
    }
  `,
})
export class StationsEditor implements FormValueControl<string[]> {
  readonly value = model<string[]>([]);
  readonly touch = output<void>();

  private readonly library = inject(SoundLibrary);
  private readonly injector = inject(Injector);
  protected readonly t = inject(I18n).t;
  protected readonly limits = STATION_LIMITS;
  /** Exercises that are announced with a recording. Anything else is read by the device's voice. */
  protected readonly suggestions = computed(() => this.library.exerciseNames());

  private readonly inputs = viewChildren<ElementRef<HTMLInputElement>>('nameInput');

  protected label(index: number): string {
    return this.value()[index].trim() || this.t().run.station(index + 1);
  }

  protected rename(index: number, event: Event): void {
    const name = (event.target as HTMLInputElement).value.slice(0, STATION_LIMITS.name);
    this.value.update((names) => names.map((other, i) => (i === index ? name : other)));
  }

  protected add(): void {
    this.value.update((names) => [...names, '']);
    this.focusName(this.value().length - 1);
  }

  protected remove(index: number): void {
    this.value.update((names) => names.filter((_, i) => i !== index));
    this.focusName(Math.min(index, this.value().length - 1));
  }

  protected moveUp(index: number): void {
    this.value.update((names) => [...moveElement(names, index, index - 1)]);
  }

  /** Enter goes through the list, and adds a station at its end. */
  protected focusNext(index: number, event: Event): void {
    event.preventDefault();
    if (index < this.value().length - 1) {
      this.focusName(index + 1);
    } else if (this.value().length < STATION_LIMITS.max) {
      this.add();
    }
  }

  private focusName(index: number): void {
    afterNextRender(() => this.inputs()[index]?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
