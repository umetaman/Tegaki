/**
 * IndexedDB の薄いラッパー（ライブラリは使わない）。
 * Phase 3 でページや変換履歴のストアを足すときは DB_VERSION を上げ、onupgradeneeded に追記する。
 */
const DB_NAME = "tegaki";
const DB_VERSION = 2;

export const STORE_REF_IMAGES = "refImages";
/** 暗号化した API キーと、その暗号鍵（v2 で追加） */
export const STORE_SECRETS = "secrets";

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_REF_IMAGES)) {
        db.createObjectStore(STORE_REF_IMAGES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SECRETS)) {
        db.createObjectStore(STORE_SECRETS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("IndexedDB を開けませんでした"));
    };
  });
  return dbPromise;
}

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll<T>(store: string): Promise<T[]> {
  const db = await openDb();
  return promisify(db.transaction(store, "readonly").objectStore(store).getAll() as IDBRequest<T[]>);
}

export async function get<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return promisify(db.transaction(store, "readonly").objectStore(store).get(key) as IDBRequest<T | undefined>);
}

export async function put<T>(store: string, value: T): Promise<void> {
  const db = await openDb();
  await promisify(db.transaction(store, "readwrite").objectStore(store).put(value));
}

export async function remove(store: string, key: string): Promise<void> {
  const db = await openDb();
  await promisify(db.transaction(store, "readwrite").objectStore(store).delete(key));
}
