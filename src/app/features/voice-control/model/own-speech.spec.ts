import { LANGUAGES } from '../../../core/i18n/language';
import { SOUNDS_BY_ID } from '../../sound-timer/sounds/sound-catalog';
import { withoutOwnSpeech } from './own-speech';

describe('withoutOwnSpeech', () => {
  it('leaves what somebody else said', () => {
    expect(withoutOwnSpeech('Jab Stopp', ['Jab', 'Cross'])).toBe('stopp');
    expect(withoutOwnSpeech('Runde drei von sechs Stopp', ['Runde 3', 'von 6'])).toBe('stopp');
    expect(withoutOwnSpeech('Stopp', ['Jab'])).toBe('Stopp');
  });

  it('only takes out a word as often as it was said', () => {
    expect(withoutOwnSpeech('Pause', ['3 Minuten Pause'])).toBe('');
    expect(withoutOwnSpeech('3 Minuten Pause Pause', ['3 Minuten Pause'])).toBe('pause');
  });

  it('recognizes words that sound alike', () => {
    expect(withoutOwnSpeech('Halt Zeit.', ['Halbzeit!'])).toBe('');
    expect(withoutOwnSpeech('Stop.', ['Stopp!'])).toBe('');
    expect(withoutOwnSpeech('Jab Halt Zeit weiter', ['Jab', 'Halbzeit!'])).toBe('weiter');
    expect(withoutOwnSpeech('Nächste Runde', ['Letzte Runde'])).not.toBe('');
  });

  it('recognizes a spoken time however it is written', () => {
    expect(withoutOwnSpeech('1:30', ['1 Minute 30 Sekunden'])).toBe('');
    expect(withoutOwnSpeech('90 Sekunden', ['1 Minute 30 Sekunden'])).toBe('');
    expect(withoutOwnSpeech('Timer 1 Minute', ['1 Minute'])).toBe('Timer 1 Minute');
  });

  it('covers everything the app can say', () => {
    for (const sound of SOUNDS_BY_ID.values()) {
      for (const language of sound.kind === 'spoken' ? LANGUAGES : []) {
        const label = sound.label[language];
        expect(withoutOwnSpeech(label, [label]), label).toBe('');
      }
    }
  });
});
