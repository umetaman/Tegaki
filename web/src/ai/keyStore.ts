import { get, put, remove, STORE_SECRETS } from "../storage/db";
import { AiError } from "./errors";
import { PROVIDERS, type ProviderId } from "./types";

/**
 * API キーの保管庫（すべて端末内。サーバーには送らない）。
 *
 * 保存方法:
 * - device:     この端末に暗号化して保存。暗号鍵は「取り出し不可（non-extractable）」の Web Crypto 鍵として
 *               IndexedDB に置くため、保存領域を覗いてもキーの平文は見えない。
 * - passphrase: パスフレーズから導いた鍵（PBKDF2-SHA256, 60 万回）で暗号化。アプリを開くたびに
 *               パスフレーズで解除するまで使えない（解除後の鍵はメモリ上だけに持つ）。
 * - session:    保存しない。メモリ上だけに持ち、再読み込みやタブを閉じると消える。
 *
 * Web Crypto は安全な接続（HTTPS または localhost）でしか使えないため、
 * それ以外（LAN の http など）では session だけを使える。
 */
export type KeyStorage = "device" | "passphrase" | "session";

export interface KeyInfo {
  storage: KeyStorage;
  /** 末尾 4 文字（どのキーか見分けるため） */
  hint: string;
  /** パスフレーズ未解除で、まだ使えない */
  locked: boolean;
}

interface EncryptedKeyRecord {
  id: string;
  storage: "device" | "passphrase";
  iv: Uint8Array;
  data: ArrayBuffer;
  hint: string;
  savedAt: number;
}

interface DeviceKeyRecord {
  id: typeof DEVICE_KEY_ID;
  key: CryptoKey;
}

interface PassphraseRecord {
  id: typeof PASSPHRASE_ID;
  salt: Uint8Array;
  iterations: number;
  /** パスフレーズが正しいかを確かめるための暗号文 */
  checkIv: Uint8Array;
  check: ArrayBuffer;
}

const DEVICE_KEY_ID = "deviceKey";
const PASSPHRASE_ID = "passphrase";
const PBKDF2_ITERATIONS = 600_000;
/** パスフレーズ確認用の固定文字列（旧アプリ名。変えると保存済みのパスフレーズで解除できなくなるので変えない） */
const CHECK_TEXT = "tegaki-spec";
const recordId = (p: ProviderId) => `apikey:${p}`;

/** 保存しないキーと、解除済みのパスフレーズ鍵（メモリ上だけ） */
const sessionKeys = new Map<ProviderId, string>();
let passphraseKey: CryptoKey | null = null;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function canPersistKeys(): boolean {
  return window.isSecureContext && typeof crypto !== "undefined" && Boolean(crypto.subtle);
}

function hintOf(key: string) {
  return key.slice(-4);
}

async function deviceKey(create: boolean): Promise<CryptoKey | null> {
  const rec = await get<DeviceKeyRecord>(STORE_SECRETS, DEVICE_KEY_ID);
  if (rec) return rec.key;
  if (!create) return null;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await put<DeviceKeyRecord>(STORE_SECRETS, { id: DEVICE_KEY_ID, key });
  return key;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encrypt(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, enc.encode(text));
  return { iv, data };
}

async function decrypt(key: CryptoKey, iv: Uint8Array, data: ArrayBuffer): Promise<string> {
  return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, data));
}

export async function hasPassphrase(): Promise<boolean> {
  if (!canPersistKeys()) return false;
  return Boolean(await get<PassphraseRecord>(STORE_SECRETS, PASSPHRASE_ID));
}

export function isUnlocked(): boolean {
  return passphraseKey !== null;
}

/** パスフレーズで解除する。間違っていれば false */
export async function unlock(passphrase: string): Promise<boolean> {
  const rec = await get<PassphraseRecord>(STORE_SECRETS, PASSPHRASE_ID);
  if (!rec) return false;
  const key = await deriveKey(passphrase, rec.salt, rec.iterations);
  try {
    if ((await decrypt(key, rec.checkIv, rec.check)) !== CHECK_TEXT) return false;
  } catch {
    return false;
  }
  passphraseKey = key;
  return true;
}

export function lock() {
  passphraseKey = null;
}

/** パスフレーズを新しく設定する（既に設定済みなら、正しいパスフレーズでの解除が必要） */
async function ensurePassphraseKey(passphrase: string): Promise<CryptoKey> {
  const existing = await get<PassphraseRecord>(STORE_SECRETS, PASSPHRASE_ID);
  if (existing) {
    if (!(await unlock(passphrase))) throw new AiError("locked", "パスフレーズが違います。");
    return passphraseKey!;
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const { iv, data } = await encrypt(key, CHECK_TEXT);
  await put<PassphraseRecord>(STORE_SECRETS, {
    id: PASSPHRASE_ID,
    salt,
    iterations: PBKDF2_ITERATIONS,
    checkIv: iv,
    check: data,
  });
  passphraseKey = key;
  return key;
}

export async function saveKey(provider: ProviderId, apiKey: string, storage: KeyStorage, passphrase = "") {
  const value = apiKey.trim();
  if (!value) throw new AiError("no_key", "API キーを入力してください。");
  await deleteKey(provider);
  if (storage === "session" || !canPersistKeys()) {
    sessionKeys.set(provider, value);
    return;
  }
  const key = storage === "device" ? await deviceKey(true) : await ensurePassphraseKey(passphrase);
  const { iv, data } = await encrypt(key!, value);
  await put<EncryptedKeyRecord>(STORE_SECRETS, {
    id: recordId(provider),
    storage,
    iv,
    data,
    hint: hintOf(value),
    savedAt: Date.now(),
  });
}

export async function keyInfo(provider: ProviderId): Promise<KeyInfo | null> {
  const s = sessionKeys.get(provider);
  if (s) return { storage: "session", hint: hintOf(s), locked: false };
  if (!canPersistKeys()) return null;
  const rec = await get<EncryptedKeyRecord>(STORE_SECRETS, recordId(provider));
  if (!rec) return null;
  return { storage: rec.storage, hint: rec.hint, locked: rec.storage === "passphrase" && !passphraseKey };
}

/** 変換に使うキーを取り出す（メモリ上で復号するだけで、平文はどこにも保存しない） */
export async function getKey(provider: ProviderId): Promise<string | null> {
  const s = sessionKeys.get(provider);
  if (s) return s;
  if (!canPersistKeys()) return null;
  const rec = await get<EncryptedKeyRecord>(STORE_SECRETS, recordId(provider));
  if (!rec) return null;
  const key = rec.storage === "device" ? await deviceKey(false) : passphraseKey;
  if (!key) {
    if (rec.storage === "passphrase") throw new AiError("locked", "API キーがロックされています。パスフレーズで解除してください。");
    return null;
  }
  try {
    return await decrypt(key, rec.iv, rec.data);
  } catch {
    throw new AiError("auth", "保存した API キーを読み出せませんでした。もう一度入力してください。");
  }
}

export async function deleteKey(provider: ProviderId) {
  sessionKeys.delete(provider);
  if (!canPersistKeys()) return;
  await remove(STORE_SECRETS, recordId(provider));
  // パスフレーズで守るキーが1つも残らなければ、パスフレーズの設定も消す（忘れたときのやり直し用）
  const rest = await Promise.all(PROVIDERS.map((p) => get<EncryptedKeyRecord>(STORE_SECRETS, recordId(p))));
  if (!rest.some((r) => r?.storage === "passphrase")) {
    await remove(STORE_SECRETS, PASSPHRASE_ID);
    passphraseKey = null;
  }
}

/** すべての API キー・暗号鍵・パスフレーズの設定を消す */
export async function deleteAllKeys() {
  sessionKeys.clear();
  passphraseKey = null;
  if (!canPersistKeys()) return;
  for (const p of PROVIDERS) await remove(STORE_SECRETS, recordId(p));
  await remove(STORE_SECRETS, DEVICE_KEY_ID);
  await remove(STORE_SECRETS, PASSPHRASE_ID);
}
