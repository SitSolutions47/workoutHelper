import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { InstallPrompt } from './install-prompt';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0.0.0 Mobile Safari/537.36';

function create(
  userAgent: string,
  { maxTouchPoints = 5, standalone = false, displayStandalone = false } = {},
): InstallPrompt {
  TestBed.resetTestingModule();
  const defaultView = {
    navigator: { userAgent, maxTouchPoints, standalone },
    matchMedia: () => ({ matches: displayStandalone }),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: DOCUMENT, useValue: { defaultView, querySelectorAll: () => [] } }],
  });
  return TestBed.inject(InstallPrompt);
}

describe('InstallPrompt', () => {
  beforeEach(() => localStorage.clear());
  // Restores the real document before Angular's own test cleanup runs.
  afterEach(() => TestBed.resetTestingModule());

  it('shows the hint on iPhones and on iPads that identify as a Mac', () => {
    expect(create(IPHONE).showIosHint()).toBe(true);
    expect(create(MAC).showIosHint()).toBe(true);
  });

  it('stays hidden on Android and on real Macs', () => {
    expect(create(ANDROID).showIosHint()).toBe(false);
    expect(create(MAC, { maxTouchPoints: 0 }).showIosHint()).toBe(false);
  });

  it('stays hidden in the installed app', () => {
    expect(create(IPHONE, { standalone: true }).showIosHint()).toBe(false);
    expect(create(IPHONE, { displayStandalone: true }).showIosHint()).toBe(false);
  });

  it('stays hidden after being dismissed', () => {
    const prompt = create(IPHONE);
    prompt.dismiss();

    expect(prompt.showIosHint()).toBe(false);
    expect(create(IPHONE).showIosHint()).toBe(false);
  });
});
