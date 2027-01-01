import { DOCUMENT, Service, inject, signal } from '@angular/core';
import { SoundPlayer } from '../../../core/audio/sound-player';
import { HitDetector, LevelFrame } from '../model/hit-detector';
import { PunchSettings } from './punch-settings';

export type HitListenerStatus = 'off' | 'starting' | 'on' | 'denied' | 'unsupported';

export interface HitTarget {
  /** `at` is when it was heard, as for `performance.now()`. */
  readonly hit?: (at: number) => void;
  /** Gets everything that is measured. */
  readonly frames?: (frames: readonly LevelFrame[]) => void;
}

const LEVELS_FILE = 'hit-levels.js';
/** Below it is only rumble that the phone picks up from the floor. */
const RUMBLE_HZ = 50;
/** What a bag has and the speaker of a phone hasn't. */
const BASS_HZ = 160;
/** How long the app's own sounds can still be heard after they ended, with echo and all delays. */
const OWN_ECHO_MS = 300;

/** Listens for hits on a bag or on pads with the microphone. Nothing is recorded or sent. */
@Service()
export class HitListener {
  private readonly document = inject(DOCUMENT);
  private readonly player = inject(SoundPlayer);
  private readonly settings = inject(PunchSettings);

  private readonly _status = signal<HitListenerStatus>('off');
  readonly status = this._status.asReadonly();

  private context: AudioContext | undefined;
  private stream: MediaStream | undefined;
  private soundingUntil = 0;
  /** Incremented on every start and stop, so an outdated permission prompt is ignored. */
  private runId = 0;

  async start(target: HitTarget): Promise<void> {
    this.stop();
    const runId = this.runId;
    const window = this.document.defaultView;
    const devices = window?.navigator.mediaDevices;
    if (!devices || !('AudioWorkletNode' in window)) {
      this._status.set('unsupported');
      return;
    }
    this._status.set('starting');
    try {
      // All of these are made for speech and would swallow hits.
      const stream = await devices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (runId !== this.runId) {
        stopTracks(stream);
        return;
      }
      this.stream = stream;
      const context = new AudioContext({ latencyHint: 'interactive' });
      this.context = context;
      await context.audioWorklet.addModule(new URL(LEVELS_FILE, this.document.baseURI).href);
      if (runId !== this.runId) {
        return;
      }
      this.connect(context, stream, target);
      void context.resume();
      this._status.set('on');
    } catch (error) {
      if (runId === this.runId) {
        this.stop();
        const isDenied = error instanceof DOMException && error.name === 'NotAllowedError';
        this._status.set(isDenied ? 'denied' : 'unsupported');
      }
    }
  }

  stop(): void {
    this.runId++;
    if (this.stream) {
      stopTracks(this.stream);
    }
    void this.context?.close().catch(() => undefined);
    this.stream = undefined;
    this.context = undefined;
    this._status.set('off');
  }

  private connect(context: AudioContext, stream: MediaStream, target: HitTarget): void {
    const microphone = context.createMediaStreamSource(stream);
    const whole = new BiquadFilterNode(context, { type: 'highpass', frequency: RUMBLE_HZ });
    const bass = new BiquadFilterNode(context, { type: 'lowpass', frequency: BASS_HZ });
    const deeper = new BiquadFilterNode(context, { type: 'lowpass', frequency: BASS_HZ });
    const levels = new AudioWorkletNode(context, 'hit-levels', {
      numberOfInputs: 2,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    microphone.connect(whole).connect(levels, 0, 0);
    microphone.connect(bass).connect(deeper).connect(levels, 0, 1);
    // Its output is silent, but only connected nodes are processed everywhere.
    levels.connect(context.destination);

    // Chrome tells how long the microphone takes, which the type doesn't know yet.
    const track: MediaTrackSettings & { readonly latency?: number } =
      stream.getAudioTracks()[0]?.getSettings() ?? {};
    const latency = track.latency ?? 0;
    const detector = new HitDetector();
    levels.port.onmessage = ({ data }: MessageEvent<LevelFrame[]>) => {
      const now = performance.now();
      if (this.player.isSounding()) {
        this.soundingUntil = now + OWN_ECHO_MS;
      }
      const isMasked = now < this.soundingUntil;
      const sensitivity = this.settings.sensitivity();
      for (const frame of data) {
        if (detector.process(frame, sensitivity, isMasked)) {
          target.hit?.(now - (context.currentTime - frame.at + latency) * 1000);
        }
      }
      target.frames?.(data);
    };
  }
}

function stopTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
