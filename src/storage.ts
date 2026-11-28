import type { Snapshot } from './sim/game';

const DB = 'go-colony';
const STORE = 'saves';
const KEY = 'main';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSave(): Promise<Snapshot | null> {
  try {
    const s = await tx<Snapshot | undefined>('readonly', (st) => st.get(KEY));
    return s && s.v === 3 ? s : null;
  } catch {
    return null;
  }
}

export async function writeSave(s: Snapshot): Promise<boolean> {
  try {
    await tx('readwrite', (st) => st.put(s, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function clearSave(): Promise<void> {
  try {
    await tx('readwrite', (st) => st.delete(KEY));
  } catch {
    /* sem armazenamento disponível */
  }
}
