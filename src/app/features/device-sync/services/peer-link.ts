import { Service, signal } from '@angular/core';
import {
  ConnectionCode,
  ConnectionRole,
  readDescription,
  toDescription,
} from '../model/connection-code';

/** `interrupted` may still recover, e.g. after a moment without network. */
export type LinkStatus = 'connecting' | 'connected' | 'interrupted' | 'closed';

/** Long enough to find all addresses of the device; without a router it never ends by itself. */
const GATHERING_LIMIT_MS = 2500;
/** Every browser can send messages of this length, in characters. */
const CHUNK_LENGTH = 15_000;
const MAX_MESSAGE_LENGTH = 4_000_000;
/** First character of a chunk. */
const MORE = '+';
const LAST = '.';

/**
 * A direct connection to another device in the same network. There's no server in between: the
 * devices exchange their {@link ConnectionCode}s as QR codes.
 */
export class PeerLink {
  private readonly _status = signal<LinkStatus>('connecting');
  readonly status = this._status.asReadonly();

  /** Gets what the other device sends. */
  onMessage: (message: unknown) => void = () => undefined;
  /** Called once, when both sides can send. */
  onConnected: () => void = () => undefined;
  /** Called once, unless this side closes the connection. */
  onLost: () => void = () => undefined;

  private readonly connection = new RTCPeerConnection();
  private readonly channel = this.connection.createDataChannel('timer', {
    negotiated: true,
    id: 0,
  });
  private received = '';

  constructor() {
    this.channel.onopen = () => {
      this._status.set('connected');
      this.onConnected();
    };
    this.channel.onclose = () => this.lose();
    this.channel.onmessage = ({ data }) => this.receive(data);
    this.connection.onconnectionstatechange = () => this.followConnection();
  }

  /** Makes the code that the other device has to scan. */
  async invite(): Promise<ConnectionCode | undefined> {
    await this.connection.setLocalDescription(await this.connection.createOffer());
    return this.ownCode('offer');
  }

  /** Takes the code of the device that invites, and makes the one it has to scan. */
  async join(offer: ConnectionCode): Promise<ConnectionCode | undefined> {
    await this.connection.setRemoteDescription(toDescription(offer));
    await this.connection.setLocalDescription(await this.connection.createAnswer());
    return this.ownCode('answer');
  }

  /** Takes the code of the device that was invited. */
  async complete(answer: ConnectionCode): Promise<void> {
    await this.connection.setRemoteDescription(toDescription(answer));
  }

  send(message: unknown): void {
    if (this.channel.readyState !== 'open') {
      return;
    }
    const text = JSON.stringify(message);
    for (let start = 0; start < text.length; start += CHUNK_LENGTH) {
      const end = start + CHUNK_LENGTH;
      this.channel.send((end < text.length ? MORE : LAST) + text.slice(start, end));
    }
  }

  close(): void {
    this._status.set('closed');
    this.connection.close();
  }

  private lose(): void {
    if (this._status() !== 'closed') {
      this.close();
      this.onLost();
    }
  }

  private followConnection(): void {
    switch (this.connection.connectionState) {
      case 'connected':
        if (this._status() === 'interrupted') {
          this._status.set('connected');
        }
        break;
      case 'disconnected':
        if (this._status() === 'connected') {
          this._status.set('interrupted');
        }
        break;
      case 'failed':
      case 'closed':
        this.lose();
        break;
    }
  }

  private async ownCode(role: ConnectionRole): Promise<ConnectionCode | undefined> {
    const { connection } = this;
    await new Promise<void>((resolve) => {
      if (connection.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      connection.onicegatheringstatechange = () =>
        connection.iceGatheringState === 'complete' && resolve();
      setTimeout(resolve, GATHERING_LIMIT_MS);
    });
    return readDescription(connection.localDescription?.sdp ?? '', role);
  }

  private receive(data: unknown): void {
    if (typeof data !== 'string' || this.received.length + data.length > MAX_MESSAGE_LENGTH) {
      this.received = '';
      return;
    }
    this.received += data.slice(1);
    if (data[0] !== LAST) {
      return;
    }
    const text = this.received;
    this.received = '';
    try {
      this.onMessage(JSON.parse(text));
    } catch {
      // Not from this app.
    }
  }
}

@Service()
export class PeerLinks {
  readonly isSupported = 'RTCPeerConnection' in globalThis;

  create(): PeerLink {
    return new PeerLink();
  }
}
