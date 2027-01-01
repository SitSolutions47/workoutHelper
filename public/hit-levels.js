/**
 * Runs on the audio thread: measures how loud the microphone is, often enough to tell hits that
 * follow each other quickly apart. The first input is the whole sound, the second only its bass.
 */
const FRAME_SAMPLES = 256;
const FRAMES_PER_MESSAGE = 4;

class HitLevels extends AudioWorkletProcessor {
  samples = 0;
  sums = [0, 0];
  frames = [];

  process(inputs) {
    const length = inputs[0][0]?.length ?? 0;
    inputs.forEach(([channel], i) => {
      for (const sample of channel ?? []) {
        this.sums[i] += sample * sample;
      }
    });
    this.samples += length;
    if (this.samples >= FRAME_SAMPLES) {
      const [full, bass] = this.sums.map((sum) => toDecibels(sum / this.samples));
      this.frames.push({ at: currentTime + length / sampleRate, full, bass });
      this.samples = 0;
      this.sums = [0, 0];
    }
    if (this.frames.length >= FRAMES_PER_MESSAGE) {
      this.port.postMessage(this.frames);
      this.frames = [];
    }
    return true;
  }
}

function toDecibels(power) {
  return 10 * Math.log10(power + 1e-10);
}

registerProcessor('hit-levels', HitLevels);
