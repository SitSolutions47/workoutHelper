import { TestBed } from '@angular/core/testing';
import { Theme } from './theme';

describe('Theme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.insertAdjacentHTML(
      'beforeend',
      '<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="">',
    );
  });

  afterEach(() => {
    document.head.querySelectorAll('link[rel=manifest], meta').forEach((node) => node.remove());
  });

  it('switches the manifest, which colors the Android navigation bar', () => {
    const theme = TestBed.inject(Theme);
    const manifest = () => {
      TestBed.tick();
      return document.querySelector('link[rel=manifest]')?.getAttribute('href');
    };

    expect(manifest()).toBe('manifest.webmanifest');
    theme.setPreference('dark');
    expect(manifest()).toBe('manifest-dark.webmanifest');
    theme.setPreference('light');
    expect(manifest()).toBe('manifest-light.webmanifest');
  });
});
