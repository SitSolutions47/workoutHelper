import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Toaster } from './toaster';

describe('Toaster', () => {
  let toaster: Toaster;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'other', children: [] }])],
    });
    toaster = TestBed.inject(Toaster);
  });

  afterEach(() => vi.useRealTimers());

  it('removes plain messages after a while but keeps ones with an action', () => {
    toaster.show({ message: 'Saved' });
    vi.advanceTimersByTime(10_000);
    expect(toaster.toast()).toBeUndefined();

    toaster.show({ message: 'Deleted', action: { label: 'Undo', run: () => undefined } });
    vi.advanceTimersByTime(60_000);
    expect(toaster.toast()?.message).toBe('Deleted');
  });

  it('closes the message when the page changes', async () => {
    toaster.show({ message: 'Deleted', action: { label: 'Undo', run: () => undefined } });
    await TestBed.inject(Router).navigateByUrl('/other');

    expect(toaster.toast()).toBeUndefined();
  });
});
