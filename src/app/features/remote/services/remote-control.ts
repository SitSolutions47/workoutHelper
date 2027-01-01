import { DOCUMENT, Service, inject } from '@angular/core';
import { RemoteAction, actionOf, keyName } from '../model/remote-keys';
import { RemoteSettings } from './remote-settings';

/** What a page does with a button of a remote. Returns whether it did something. */
export type RemoteTarget = (action: RemoteAction | undefined, key: string) => boolean;

/** Radio buttons and check boxes only need keys when they are used with a keyboard. */
const CHOICE = 'input:is([type=radio], [type=checkbox])';
/** Fields and dialogs need the keys themselves. */
const EDITABLE = `input:not(${CHOICE}), textarea, select, dialog, [contenteditable], [role=spinbutton]`;
const CONTROL = `button, a, summary, ${CHOICE}`;
/** These press the focused button. */
const PRESS_KEYS: readonly string[] = ['Enter', ' '];

/**
 * Bluetooth remotes: phones treat them like a keyboard, so each button is a key. The page that
 * connected last gets them.
 */
@Service()
export class RemoteControl {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(RemoteSettings);
  private target: RemoteTarget | undefined;
  /**
   * A button keeps the focus after a tap; the remote shouldn't press it again. One that got the
   * focus otherwise is meant to be pressed with a key.
   */
  private tapped: Element | undefined;
  private isSpaceHandled = false;

  constructor() {
    this.document.addEventListener('pointerdown', ({ target }) => (this.tapped = control(target)), {
      capture: true,
    });
    this.document.addEventListener('keydown', (event) => this.handle(event));
    this.document.addEventListener('keyup', (event) => {
      // Some browsers press the focused button only once the space bar is released.
      if (event.key === ' ' && this.isSpaceHandled) {
        event.preventDefault();
      }
    });
  }

  /** Returns what to do when the page closes. */
  connect(target: RemoteTarget): () => void {
    this.target = target;
    return () => {
      if (this.target === target) {
        this.target = undefined;
      }
    };
  }

  /** For pages from which a training starts. */
  connectStart(start: () => void): () => void {
    return this.connect((action, key) => {
      // The space bar scrolls there, unless the user chose it.
      if (action !== 'toggle' || (key === ' ' && !Object.hasOwn(this.settings.keys(), key))) {
        return false;
      }
      start();
      return true;
    });
  }

  private handle(event: KeyboardEvent): void {
    this.isSpaceHandled = false;
    if (event.key === 'Tab') {
      this.tapped = undefined;
    }
    const key = keyName(event);
    const element = event.target instanceof Element ? event.target : undefined;
    const focused = control(element);
    const isForControl = focused?.matches(CHOICE) || PRESS_KEYS.includes(key ?? '');
    if (
      !this.target ||
      !key ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      element?.closest(EDITABLE) ||
      (focused && focused !== this.tapped && isForControl)
    ) {
      return;
    }
    const action = actionOf(key, this.settings.keys());
    // Holding a button sends its key again and again.
    if (event.repeat ? action : this.target(action, key)) {
      event.preventDefault();
      this.isSpaceHandled = key === ' ';
    }
  }
}

/** What is operated by tapping the target. */
function control(target: EventTarget | null | undefined): Element | undefined {
  const element = target instanceof Element ? target : undefined;
  return element?.closest('label')?.querySelector(CHOICE) ?? element?.closest(CONTROL) ?? undefined;
}
