import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LongPress } from './long-press';

@Component({
  imports: [LongPress],
  template: `<div (appLongPress)="held()"><button (click)="tapped()">Timer</button></div>`,
})
class Host {
  readonly held = vi.fn();
  readonly tapped = vi.fn();
}

describe('LongPress', () => {
  let host: Host;
  let button: HTMLButtonElement;

  const pointer = (type: string, x = 0, options: PointerEventInit = {}) =>
    button.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        isPrimary: true,
        pointerType: 'touch',
        clientX: x,
        ...options,
      }),
    );

  beforeEach(async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    vi.useFakeTimers();
    host = fixture.componentInstance;
    button = fixture.nativeElement.querySelector('button');
  });

  afterEach(() => vi.useRealTimers());

  it('reports holding once, and then ignores the click of the same press', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(600);
    // Android opens its own menu around the same time.
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    button.dispatchEvent(menu);
    pointer('pointerup');
    button.click();

    expect(host.held).toHaveBeenCalledTimes(1);
    expect(menu.defaultPrevented).toBe(true);
    expect(host.tapped).not.toHaveBeenCalled();

    // The next tap is a new action.
    pointer('pointerdown');
    pointer('pointerup');
    button.click();
    expect(host.tapped).toHaveBeenCalledTimes(1);
  });

  it('ignores the release over something that appeared under the finger', () => {
    const option = document.body.appendChild(document.createElement('button'));
    const chosen = vi.fn();
    option.addEventListener('click', chosen);
    pointer('pointerdown');
    vi.advanceTimersByTime(600);
    option.click();
    expect(chosen).not.toHaveBeenCalled();

    option.click();
    expect(chosen).toHaveBeenCalledTimes(1);
    option.remove();
  });

  it('leaves taps and scrolling alone', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(200);
    pointer('pointerup');
    button.click();
    expect(host.tapped).toHaveBeenCalledTimes(1);

    pointer('pointerdown');
    pointer('pointermove', 30);
    vi.advanceTimersByTime(1000);
    expect(host.held).not.toHaveBeenCalled();
  });

  it('reacts to a right click and the menu key without blocking the next click', () => {
    pointer('pointerdown', 0, { button: 2, pointerType: 'mouse' });
    button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(host.held).toHaveBeenCalledTimes(1);

    button.click();
    expect(host.tapped).toHaveBeenCalledTimes(1);
  });
});
