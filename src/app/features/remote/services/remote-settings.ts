import { Service, effect, inject, signal } from '@angular/core';
import { LocalStorage } from '../../../core/storage/local-storage';
import { asRecord } from '../../../core/storage/parse';
import { RemoteAction, RemoteKeys, parseRemoteKeys } from '../model/remote-keys';

const REMOTE_KEY = 'remote.v1';

/** How Bluetooth remotes and headsets control the timer. */
@Service()
export class RemoteSettings {
  private readonly storage = inject(LocalStorage);
  private readonly stored = asRecord(this.storage.read(REMOTE_KEY)) ?? {};

  private readonly _keys = signal(parseRemoteKeys(this.stored['keys']));
  /** Keys with an action the user chose. */
  readonly keys = this._keys.asReadonly();
  /** Whether headset buttons work without the app's own music, which stops music of other apps. */
  readonly headset = signal(this.stored['headset'] === true);

  constructor() {
    effect(() => this.storage.write(REMOTE_KEY, { keys: this._keys(), headset: this.headset() }));
  }

  assign(key: string, action: RemoteAction): void {
    this._keys.update((keys): RemoteKeys => ({ ...keys, [key]: action }));
  }

  reset(): void {
    this._keys.set({});
  }
}
