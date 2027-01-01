import { TestBed } from '@angular/core/testing';
import { RemoteControl } from './remote-control';
import { RemoteSettings } from './remote-settings';

describe('RemoteControl', () => {
  let remote: RemoteControl;
  let button: HTMLButtonElement;
  let disconnect: () => void;
  const target = vi.fn((action?: string) => action !== undefined);

  function press(key: string, init: KeyboardEventInit = {}, on: Element = document.body): boolean {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    on.dispatchEvent(event);
    return event.defaultPrevented;
  }

  beforeEach(() => {
    localStorage.clear();
    target.mockClear();
    remote = TestBed.inject(RemoteControl);
    button = document.body.appendChild(document.createElement('button'));
  });

  afterEach(() => {
    disconnect();
    button.remove();
  });

  it('sends keys to the page that connected last', () => {
    disconnect = remote.connect(target);
    expect(press('PageDown')).toBe(true);
    expect(target).toHaveBeenLastCalledWith('skip', 'PageDown');
    disconnect();
    expect(press('PageDown')).toBe(false);
    expect(target).toHaveBeenCalledTimes(1);
  });

  it('acts once while a button is held', () => {
    disconnect = remote.connect(target);
    press('Enter');
    expect(press('Enter', { repeat: true })).toBe(true);
    expect(target).toHaveBeenCalledTimes(1);
  });

  it('leaves fields, shortcuts and buttons reached with the keyboard alone', () => {
    disconnect = remote.connect(target);
    const field = document.body.appendChild(document.createElement('input'));
    expect(press('Enter', {}, field)).toBe(false);
    field.remove();
    expect(press('ArrowLeft', { altKey: true })).toBe(false);

    expect(press(' ', {}, button)).toBe(false);
    expect(press('PageDown', {}, button)).toBe(true);
    // Focused by a tap: the remote has to work all the same.
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(press(' ', {}, button)).toBe(true);
    press('Tab');
    expect(press(' ', {}, button)).toBe(false);
  });

  it('starts a training without taking over scrolling', () => {
    const start = vi.fn();
    disconnect = remote.connectStart(start);
    expect(press(' ')).toBe(false);
    expect(press('PageDown')).toBe(false);
    expect(start).not.toHaveBeenCalled();
    press('Enter');
    TestBed.inject(RemoteSettings).assign(' ', 'toggle');
    press(' ');
    expect(start).toHaveBeenCalledTimes(2);
  });
});
