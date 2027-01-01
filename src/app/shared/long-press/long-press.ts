import { DOCUMENT, DestroyRef, Directive, inject, output } from '@angular/core';

const HOLD_MS = 500;
/** Further than this, the finger is scrolling. */
const MOVE_TOLERANCE_PX = 10;
/** The click of a press follows its release within this time. */
const CLICK_DELAY_MS = 300;

/**
 * Emits when the element is held down, right-clicked, or the keyboard's menu key is pressed on it.
 * Nothing on screen gives this away, so there must also be a visible control for the same action.
 */
@Directive({
  selector: '[appLongPress]',
  host: {
    class: 'long-press',
    '(pointerdown)': 'press($event)',
    '(pointermove)': 'moved($event)',
    '(pointerup)': 'cancel()',
    '(pointercancel)': 'cancel()',
    '(pointerleave)': 'cancel()',
    '(contextmenu)': 'contextMenu($event)',
  },
})
export class LongPress {
  readonly appLongPress = output<void>();

  private readonly document = inject(DOCUMENT);
  private timeout: ReturnType<typeof setTimeout> | undefined;
  private start = { x: 0, y: 0 };
  /** The current press was already reported. */
  private reported = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  protected press(event: PointerEvent): void {
    this.cancel();
    this.reported = false;
    if (event.isPrimary && event.button === 0) {
      this.start = { x: event.clientX, y: event.clientY };
      this.timeout = setTimeout(() => this.report(event.pointerType), HOLD_MS);
    }
  }

  protected moved(event: PointerEvent): void {
    const distance = Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y);
    if (distance > MOVE_TOLERANCE_PX) {
      this.cancel();
    }
  }

  protected cancel(): void {
    clearTimeout(this.timeout);
    this.timeout = undefined;
  }

  /** Replaces the browser's own menu, which Android also opens after holding. */
  protected contextMenu(event: Event): void {
    event.preventDefault();
    if (this.timeout !== undefined) {
      this.cancel();
      this.report('touch');
    } else if (!this.reported) {
      this.appLongPress.emit();
    }
  }

  private report(pointerType: string): void {
    this.timeout = undefined;
    this.reported = true;
    this.ignoreClickOfThisPress();
    if (pointerType === 'touch') {
      navigator.vibrate?.(15);
    }
    this.appLongPress.emit();
  }

  /**
   * Releasing the finger still counts as a tap, on whatever is under it by then: this element, or
   * an option of the menu that just opened.
   */
  private ignoreClickOfThisPress(): void {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const stop = () => controller.abort();
    this.document.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        stop();
      },
      options,
    );
    for (const type of ['pointerup', 'pointercancel']) {
      this.document.addEventListener(type, () => setTimeout(stop, CLICK_DELAY_MS), options);
    }
    // A new press or key is a new action.
    this.document.addEventListener('pointerdown', stop, options);
    this.document.addEventListener('keydown', stop, options);
  }
}
