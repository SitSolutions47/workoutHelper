import { Component, computed, inject } from '@angular/core';
import { SoundPlayer } from '../../core/audio/sound-player';
import { SOUND_CHANNELS, VOLUME_LIMITS, Volume } from '../../core/audio/volume';
import { I18n } from '../../core/i18n/i18n';
import { LANGUAGES, LANGUAGE_NAMES } from '../../core/i18n/language';
import { THEME_ACCENTS, THEME_PREFERENCES, Theme } from '../../core/theme/theme';
import { AppUpdate } from '../../core/update/app-update';
import { PageHeader } from '../../shared/page-header/page-header';
import { Stepper } from '../../shared/stepper/stepper';
import { Icon } from '../../shared/icon/icon';
import { RouterLink } from '@angular/router';
import {
  ROUND_START_SOUND,
  SOUNDS_BY_ID,
  toPlayableSound,
} from '../sound-timer/sounds/sound-catalog';

@Component({
  selector: 'app-settings',
  imports: [Icon, PageHeader, RouterLink, Stepper],
  template: `
    <app-page-header [heading]="t().settings.heading" />

    <main class="page">
      <fieldset class="card options">
        <legend class="section-heading">{{ t().settings.language }}</legend>
        @for (language of languages; track language) {
          <label class="option">
            <input
              type="radio"
              name="language"
              [value]="language"
              [checked]="i18n.language() === language"
              (change)="i18n.setLanguage(language)"
            />
            <span [lang]="language">{{ languageNames[language] }}</span>
          </label>
        }
        <p class="hint">{{ t().settings.languageHint }}</p>
      </fieldset>

      <section class="card stack" aria-labelledby="volume-heading">
        <h2 id="volume-heading" class="section-heading">{{ t().settings.volume }}</h2>
        @for (channel of soundChannels; track channel) {
          <app-stepper
            [label]="t().settings.volumeLabels[channel]"
            [value]="volume.percent(channel)"
            (valueChange)="volume.setPercent(channel, $event)"
            [min]="volumeLimits.min"
            [max]="volumeLimits.max"
            [step]="volumeLimits.step"
            [format]="formatPercent"
            [valueText]="t().settings.volumeText"
          />
        }
        <p class="hint">{{ t().settings.volumeHint }}</p>
        <button type="button" class="button button--secondary" (click)="testVolume()">
          <app-icon name="volume-up" />
          {{ t().settings.volumeTest }}
        </button>
      </section>

      @for (page of audioPages(); track page.link) {
        <a class="card link" [routerLink]="page.link">
          <app-icon [name]="page.icon" />
          <span class="link-text">
            <span class="section-heading">{{ page.heading }}</span>
            <span class="hint">{{ page.summary }}</span>
          </span>
          <app-icon name="chevron-right" />
        </a>
      }

      <fieldset class="card options">
        <legend class="section-heading">{{ t().settings.theme }}</legend>
        @for (preference of themePreferences; track preference) {
          <label class="option">
            <input
              type="radio"
              name="theme"
              [value]="preference"
              [checked]="theme.preference() === preference"
              (change)="theme.setPreference(preference)"
            />
            <span>{{ t().settings.themeOptions[preference] }}</span>
          </label>
        }
      </fieldset>

      <fieldset class="card options">
        <legend class="section-heading">{{ t().settings.accent }}</legend>
        <div class="accents">
          @for (accent of themeAccents; track accent) {
            <!-- data-accent scopes that scheme's colors to the option, as a preview. -->
            <label class="accent" [attr.data-accent]="accent">
              <input
                type="radio"
                name="accent"
                class="visually-hidden"
                [value]="accent"
                [checked]="theme.accent() === accent"
                (change)="theme.setAccent(accent)"
              />
              <span class="swatches" aria-hidden="true">
                <span class="swatch swatch--work"></span>
                <span class="swatch swatch--rest"></span>
                <span class="swatch swatch--prep"></span>
              </span>
              <span class="accent-name">{{ t().settings.accentOptions[accent] }}</span>
            </label>
          }
        </div>
      </fieldset>

      <a class="card link" routerLink="/backup">
        <app-icon name="save" />
        <span class="link-text">
          <span class="section-heading">{{ t().backup.heading }}</span>
          <span class="hint">{{ t().backup.summary }}</span>
        </span>
        <app-icon name="chevron-right" />
      </a>

      <section class="card stack" aria-labelledby="update-heading">
        <h2 id="update-heading" class="section-heading">{{ t().settings.update }}</h2>
        <button type="button" class="button button--secondary" (click)="appUpdate.update()">
          <app-icon name="replay" />
          {{ appUpdate.isReady() ? t().settings.updateNow : t().settings.updateButton }}
        </button>
        <p class="hint" role="status">{{ updateText() }}</p>
      </section>
    </main>
  `,
  styles: `
    .options {
      margin: 0;
      border: 0;
      min-width: 0;
    }
    .options legend {
      float: left;
      width: 100%;
      margin-bottom: 0.5rem;
      padding: 0;

      & + * {
        clear: both;
      }
    }
    .option {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3rem;
      cursor: pointer;
    }
    .option input {
      width: 1.375rem;
      height: 1.375rem;
      margin: 0;
      accent-color: var(--color-accent);
    }
    .hint {
      margin-top: 0.5rem;
    }
    .link {
      display: flex;
      align-items: center;
      gap: 1rem;
      color: inherit;
      text-decoration: none;

      .hint {
        margin-top: 0;
      }
    }
    .link-text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .stack .hint {
      margin-top: 0;

      &:empty {
        // Kept in the accessibility tree, so the first status is announced.
        margin-top: -0.75rem;
      }
    }
    .accents {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
      gap: 0.5rem;
    }
    .accent {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.75rem;
      border: 2px solid var(--color-control-border);
      border-radius: var(--radius-small);
      cursor: pointer;

      &:has(input:checked) {
        border-color: var(--color-accent);
        background: var(--color-accent-soft);
        font-weight: 700;
      }
      &:has(input:focus-visible) {
        outline: 3px solid var(--color-focus);
        outline-offset: 2px;
      }
    }
    .swatches {
      display: flex;
      height: 1.5rem;
      overflow: hidden;
      border-radius: 999px;
    }
    .swatch {
      flex: 1;
    }
    .swatch--work {
      flex: 2;
      background: var(--phase-work-bg);
    }
    .swatch--rest {
      background: var(--phase-rest-bg);
    }
    .swatch--prep {
      background: var(--phase-prep-bg);
    }
  `,
})
export class Settings {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly volume = inject(Volume);
  protected readonly appUpdate = inject(AppUpdate);
  private readonly player = inject(SoundPlayer);
  protected readonly t = this.i18n.t;
  protected readonly volumeLimits = VOLUME_LIMITS;
  protected readonly soundChannels = SOUND_CHANNELS;
  protected readonly formatPercent = (percent: number) => `${percent} %`;
  protected readonly languages = LANGUAGES;
  protected readonly languageNames = LANGUAGE_NAMES;
  protected readonly themePreferences = THEME_PREFERENCES;
  protected readonly themeAccents = THEME_ACCENTS;

  protected readonly audioPages = computed(() => {
    const t = this.t();
    return [
      { link: '/sounds', icon: 'sound-wave', ...t.ownSounds },
      { link: '/music', icon: 'music', ...t.music },
      { link: '/punches', icon: 'boxing-glove', ...t.punches },
      { link: '/remote', icon: 'remote', ...t.remote },
    ] as const;
  });

  protected readonly updateText = computed(() => {
    const t = this.t().settings;
    const status = this.appUpdate.status();
    return status === 'idle' && this.appUpdate.isReady() ? t.updateReady : t.updateStatus[status];
  });

  /** Plays a spoken callout, then a bell: the two kinds of sounds a workout uses. */
  protected testVolume(): void {
    // Unlocking must happen inside the tap handler, before anything async.
    this.player.unlock();
    const language = this.i18n.language();
    const callout = SOUNDS_BY_ID.get('numbers.1') ?? ROUND_START_SOUND;
    const sounds = [callout, ROUND_START_SOUND].map((sound) => toPlayableSound(sound, language));
    void this.player.preload(sounds).then(() => {
      this.player.play(sounds[0], 'callouts');
      setTimeout(() => this.player.play(sounds[1], 'signals'), 700);
    });
  }
}
