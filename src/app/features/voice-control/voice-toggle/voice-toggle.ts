import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { VoiceControl } from '../services/voice-control';

/** Short, since the bubble covers a part of the screen. */
const FEEDBACK_MS = 5000;

/** Switches voice control on during a training, and shows for a moment what was understood. */
@Component({
  selector: 'app-voice-toggle',
  imports: [Icon],
  template: `
    <button
      type="button"
      class="toggle"
      [class.toggle--on]="voice.listening()"
      [attr.aria-label]="t().voice.toggle"
      [attr.aria-pressed]="voice.listening()"
      (click)="toggle()"
    >
      <app-icon [name]="voice.listening() ? 'mic' : 'mic-off'" />
    </button>
    <!-- Always present, so screen readers announce messages that appear inside it. -->
    <div class="region" role="status">
      @if (isShown()) {
        @if (voice.error(); as error) {
          <p class="bubble">{{ t().listener.errors[error] }}</p>
        } @else if (voice.feedback(); as feedback) {
          <p class="bubble">
            @if (feedback.heard) {
              <span class="heard">{{ t().listener.heard(feedback.heard) }}</span>
            }
            {{ feedback.message }}
          </p>
        }
      }
    </div>
  `,
  styleUrl: './voice-toggle.scss',
})
export class VoiceToggle {
  protected readonly voice = inject(VoiceControl);
  protected readonly t = inject(I18n).t;
  protected readonly isShown = signal(false);

  private timeout: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const isNews = !!this.voice.error() || this.voice.feedback()?.understood === true;
      clearTimeout(this.timeout);
      this.isShown.set(isNews);
      this.timeout = setTimeout(() => this.isShown.set(false), FEEDBACK_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timeout));
  }

  protected toggle(): void {
    if (this.voice.listening()) {
      this.voice.stop();
    } else {
      this.voice.start();
      this.voice.show(this.t().voice.trainingHint);
    }
  }
}
