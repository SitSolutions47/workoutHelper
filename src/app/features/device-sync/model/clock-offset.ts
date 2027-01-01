interface Sample {
  readonly delay: number;
  readonly offset: number;
}

const KEPT_SAMPLES = 10;

/**
 * Finds out how far the clock of another device is ahead, from questions for its time. The answer
 * is from some moment in between, so the quickest one tells the most. All times in milliseconds.
 */
export class ClockOffset {
  private samples: readonly Sample[] = [];

  /** Undefined before the first answer. */
  get value(): number | undefined {
    return this.best()?.offset;
  }

  add(askedAt: number, theirTime: number, answeredAt: number): void {
    const sample: Sample = {
      delay: answeredAt - askedAt,
      offset: theirTime - (askedAt + answeredAt) / 2,
    };
    const best = this.best();
    // More than the delays can explain: a clock stood still while its device was asleep.
    const hasJumped =
      best && Math.abs(best.offset - sample.offset) > (best.delay + sample.delay) / 2 + 1;
    this.samples = [...(hasJumped ? [] : this.samples), sample].slice(-KEPT_SAMPLES);
  }

  private best(): Sample | undefined {
    return this.samples.reduce<Sample | undefined>(
      (best, sample) => (best && best.delay <= sample.delay ? best : sample),
      undefined,
    );
  }
}
