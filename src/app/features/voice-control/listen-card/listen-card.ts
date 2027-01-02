import { Component, inject, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n';
import { Icon } from '../../../shared/icon/icon';
import { VoiceControl } from '../services/voice-control';

/** Turns listening on and off, and shows what was heard and understood. */
@Component({
  selector: 'app-listen-card',
  imports: [Icon],
  template: `
    @if (voice.supported) {
      <button
        type="button"
        class="button listen-button"
        [class.button--primary]="!voice.listening()"
        [class.button--secondary]="voice.listening()"
        aria-describedby="listener-language-hint"
        (click)="toggleListening()"
      >
        @if (voice.listening()) {
          <app-icon name="mic-off" />
          {{ t().listener.stop }}
        } @else {
          <app-icon name="mic" />
          {{ t().listener.start }}
        }
      </button>
      @if (voice.listening()) {
        <p class="listening">
          <span class="listening-dot" aria-hidden="true"></span>
          {{ t().listener.listening }}
        </p>
      }
      @if (voice.error(); as error) {
        <p class="error-text" role="alert">{{ t().listener.errors[error] }}</p>
      }
      <p id="listener-language-hint" class="hint">{{ t().listener.languageHint }}</p>
    } @else {
      <p class="error-text">{{ t().listener.unsupported }}</p>
    }
    <div class="feedback" aria-live="polite">
      @if (voice.feedback(); as current) {
        @if (current.heard) {
          <span class="heard">{{ t().listener.heard(current.heard) }}</span>
        }
        <span class="feedback-message" [class.feedback-message--muted]="!current.understood">
          {{ current.message }}
        </span>
      }
    </div>
  `,
  host: { class: 'card' },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .listen-button {
      min-height: 3.5rem;
      font-size: 1.125rem;
    }

    .listening {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-weight: 700;
    }

    .listening-dot {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 50%;
      background: var(--color-accent);
      animation: pulse 1.4s ease-in-out infinite;
    }

    @keyframes pulse {
      50% {
        opacity: 0.3;
        transform: scale(0.7);
      }
    }

    .feedback {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
    }

    .heard {
      color: var(--color-text-muted);
      overflow-wrap: anywhere;
    }

    .feedback-message {
      font-size: 1.125rem;
      font-weight: 700;
    }

    .feedback-message--muted {
      color: var(--color-text-muted);
      font-size: 1rem;
    }
  `,
})
export class ListenCard {
  /** Emits right from the tap that starts listening, when browsers allow sounds. */
  readonly starting = output<void>();

  protected readonly voice = inject(VoiceControl);
  protected readonly t = inject(I18n).t;

  protected toggleListening(): void {
    if (this.voice.listening()) {
      this.voice.stop();
      return;
    }
    this.starting.emit();
    this.voice.start();
  }
}
