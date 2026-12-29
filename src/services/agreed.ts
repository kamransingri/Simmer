/**
 * What this device and the account last agreed on, kept in the browser's IndexedDB. Comparing with it is how a sync
 * can tell something deleted here from something added on another device.
 */
import type { AppData } from "../domain/types";

export interface Agreed {
  userId: string;
  revision: number;
  data: AppData;
  photos: Record<string, string>;
}

const DB_NAME = "mise-account";
const STORE = "agreed";
const KEY = "latest";

async function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = use(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Null when nothing is kept, or the browser will not say. The next sync then joins both sides without deleting. */
export async function loadAgreed(): Promise<Agreed | null> {
  try {
    return ((await withStore("readonly", (store) => store.get(KEY))) as Agreed | undefined) ?? null;
  } catch {
    return null;
  }
}

/** False when the browser would not keep it. */
export async function keepAgreed(agreed: Agreed): Promise<boolean> {
  try {
    await withStore("readwrite", (store) => store.put(agreed, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function forgetAgreed(): Promise<void> {
  try {
    await withStore("readwrite", (store) => store.delete(KEY));
  } catch {
    // Nothing to forget if the browser keeps nothing.
  }
}
