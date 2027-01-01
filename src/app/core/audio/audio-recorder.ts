import { DOCUMENT, Service, inject } from '@angular/core';

/** Why a recording couldn't start. */
export class RecordingError extends Error {
  constructor(readonly reason: 'denied' | 'unsupported') {
    super(`Recording failed: ${reason}`);
  }
}

/** Records short clips from the microphone. The microphone is only on while recording. */
@Service()
export class AudioRecorder {
  private readonly window = inject(DOCUMENT).defaultView;

  private recorder: MediaRecorder | undefined;
  /** Incremented on every start and cancel, so an outdated permission prompt is ignored. */
  private runId = 0;

  /** Rejects with a {@link RecordingError}. Resolves to false when it was canceled meanwhile. */
  async start(): Promise<boolean> {
    this.cancel();
    const runId = this.runId;
    const devices = this.window?.navigator.mediaDevices;
    if (!devices || !('MediaRecorder' in (this.window ?? {}))) {
      throw new RecordingError('unsupported');
    }
    let stream: MediaStream;
    try {
      stream = await devices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      const missing = error instanceof DOMException && error.name === 'NotFoundError';
      throw new RecordingError(missing ? 'unsupported' : 'denied');
    }
    if (runId !== this.runId) {
      stopTracks(stream);
      return false;
    }
    this.recorder = new MediaRecorder(stream);
    this.recorder.start();
    return true;
  }

  /** Ends the recording and returns it, or undefined when nothing was being recorded. */
  stop(): Promise<Blob | undefined> {
    const recorder = this.recorder;
    this.recorder = undefined;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(undefined);
    }
    return new Promise((resolve) => {
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        stopTracks(recorder.stream);
        resolve(new Blob(chunks, { type: recorder.mimeType }));
      };
      recorder.stop();
    });
  }

  cancel(): void {
    this.runId++;
    void this.stop();
  }
}

function stopTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
