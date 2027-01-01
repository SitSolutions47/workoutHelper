import { DOCUMENT, Service, inject } from '@angular/core';

/** Missing in TypeScript's DOM types; only some browsers have it. */
interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<{ readonly rawValue: string }[]>;
}
interface NativeBarcodeDetectorConstructor {
  new (options: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats(): Promise<string[]>;
}

type Decoder = (video: HTMLVideoElement) => Promise<string | undefined>;

/** Pause between two attempts, so decoding doesn't slow down the camera picture. */
const SCAN_INTERVAL_MS = 150;
/** Camera pictures are scaled down to this; larger ones only take longer to decode. */
const MAX_IMAGE_SIZE = 720;

/** Why scanning couldn't start. */
export class CameraError extends Error {
  constructor(readonly reason: 'denied' | 'missing') {
    super(`Camera failed: ${reason}`);
  }
}

/** Reads QR codes with the camera. Everything happens on the device. */
@Service()
export class QrScanner {
  private readonly document = inject(DOCUMENT);

  /**
   * Shows the camera in `video` and resolves with the first QR code's text, or with undefined once
   * `signal` is aborted. Rejects with a {@link CameraError}.
   */
  async scan(video: HTMLVideoElement, signal: AbortSignal): Promise<string | undefined> {
    const stream = await this.openCamera();
    try {
      video.srcObject = stream;
      await video.play();
      const decode = await this.createDecoder();
      while (!signal.aborted) {
        const text = await decode(video).catch(() => undefined);
        if (text && !signal.aborted) {
          return text;
        }
        await new Promise((resolve) => setTimeout(resolve, SCAN_INTERVAL_MS));
      }
      return undefined;
    } catch (error) {
      // Leaving the page interrupts starting the video.
      if (signal.aborted) {
        return undefined;
      }
      throw error;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
  }

  private async openCamera(): Promise<MediaStream> {
    const devices = this.document.defaultView?.navigator.mediaDevices;
    if (!devices) {
      throw new CameraError('missing');
    }
    try {
      return await devices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      throw new CameraError(denied ? 'denied' : 'missing');
    }
  }

  private async createDecoder(): Promise<Decoder> {
    const Detector = (
      this.document.defaultView as
        (Window & { BarcodeDetector?: NativeBarcodeDetectorConstructor }) | null
    )?.BarcodeDetector;
    const formats = await Detector?.getSupportedFormats().catch((): string[] => []);
    if (Detector && formats?.includes('qr_code')) {
      const detector = new Detector({ formats: ['qr_code'] });
      return async (video) => (await detector.detect(video))[0]?.rawValue;
    }
    const { default: decodeQR } = await import('qr/decode.js');
    const canvas = this.document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    return async (video) => {
      const { videoWidth, videoHeight } = video;
      if (!context || videoWidth === 0) {
        return undefined;
      }
      const scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(videoWidth, videoHeight));
      canvas.width = Math.round(videoWidth * scale);
      canvas.height = Math.round(videoHeight * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return decodeQR(context.getImageData(0, 0, canvas.width, canvas.height));
    };
  }
}
