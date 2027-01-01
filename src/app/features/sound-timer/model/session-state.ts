export const SESSION_STATUSES = ['idle', 'loading', 'running', 'paused', 'finished'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** What buttons can do to a training, also the ones on another device. */
export const SESSION_CONTROLS = [
  'pause',
  'resume',
  'skip-phase',
  'skip-part',
  'back',
  'restart',
] as const;
export type SessionControl = (typeof SESSION_CONTROLS)[number];

/** A break that the user made longer while the training ran. */
export interface Lengthening {
  readonly partIndex: number;
  readonly phaseIndex: number;
  readonly seconds: number;
}

/** Where a training is at some moment. */
export interface SessionState {
  readonly status: SessionStatus;
  readonly partIndex: number;
  /** Seconds since the current part began. */
  readonly elapsed: number;
  /** In the order in which it happened. */
  readonly lengthened: readonly Lengthening[];
}

/** The device that runs a training which is only shown here. */
export interface SessionLeader {
  readonly control: (action: SessionControl) => void;
  /** Two devices that say the same are hard to understand, so usually only one does. */
  readonly isSilent: () => boolean;
}
