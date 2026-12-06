/**
 * IndexedDB の薄いラッパー（ライブラリは使わない）。
 * ストアを足すときは DB_VERSION を上げ、onupgradeneeded に追記する。
 */
const DB_NAME = "tegaki";
const DB_VERSION = 5;

export const STORE_REF_IMAGES = "refImages";
/** 暗号化した API キーと、その暗号鍵（v2 で追加） */
export const STORE_SECRETS = "secrets";
/** ストックした手書きメモ（v3 で追加） */
export const STORE_SNIPPETS = "snippets";
/** プロジェクト（名前とキャンバスのストローク。v4 で追加） */
export const STORE_PROJECTS = "projects";
/** 変換の履歴（v5 で追加） */
export const STORE_HISTORY = "history";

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
      if (!db.objectStoreNames.contains(STORE_SNIPPETS)) {
        db.createObjectStore(STORE_SNIPPETS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: "id" });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別のタブが DB を削除・更新しようとしたら、この接続を閉じて邪魔しない（次の操作で開き直す）
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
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

export async function clearStore(store: string): Promise<void> {
  const db = await openDb();
  await promisify(db.transaction(store, "readwrite").objectStore(store).clear());
}

/** データベースごと削除する（「すべてのデータを消去」用）。開いている接続は先に閉じる */
export async function deleteDatabase(): Promise<void> {
  if (dbPromise) {
    try {
      (await dbPromise).close();
    } catch {
      // 開けていなかった場合は何もしない
    }
    dbPromise = null;
  }
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("データベースを削除できませんでした"));
    // 別のタブで開いているときは、閉じられるまで待たずに進める（次に開いたときに消える）
    req.onblocked = () => resolve();
  });
}

export async function remove(store: string, key: string): Promise<void> {
  const db = await openDb();
  await promisify(db.transaction(store, "readwrite").objectStore(store).delete(key));
}
