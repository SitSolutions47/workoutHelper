import { Service } from '@angular/core';

const DATABASE = 'workout-helper';
const STORE = 'audio';

/** Keeps audio files on the device. Unlike `localStorage`, IndexedDB has room for them. */
@Service()
export class AudioStore {
  private database: Promise<IDBDatabase> | undefined;

  /** Undefined when nothing is stored under this key. */
  async read(key: string): Promise<ArrayBuffer | undefined> {
    const value: unknown = await this.request('readonly', (store) => store.get(key));
    return value instanceof ArrayBuffer ? value : undefined;
  }

  async keys(): Promise<string[]> {
    const keys = await this.request('readonly', (store) => store.getAllKeys());
    return keys.filter((key) => typeof key === 'string');
  }

  /** Rejects when there is no space or storage is turned off, so the user can be told. */
  async write(key: string, data: ArrayBuffer): Promise<void> {
    await this.request('readwrite', (store) => store.put(data, key));
  }

  async delete(key: string): Promise<void> {
    await this.request('readwrite', (store) => store.delete(key));
  }

  private async request<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      // Only a completed transaction is really saved.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // Browsers may close the connection, e.g. to free memory; the next access reopens it.
        request.result.onclose = () => (this.database = undefined);
        resolve(request.result);
      };
    }).catch((error: unknown) => {
      this.database = undefined;
      throw error;
    });
    return this.database;
  }
}
