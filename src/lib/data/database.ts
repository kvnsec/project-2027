/**
 * Shared IndexedDB connection management for PROJECT 2027.
 *
 * Every database the app opens goes through `openIndexedDatabase`, so a single
 * module owns connection caching, versionchange handling and the small
 * transaction helpers the repositories and the import flow build on.
 *
 * The core database stays at version 1 with its original stores: this file
 * never bumps it and never recreates it. The modules and recovery databases are
 * separate databases precisely so the core schema does not have to change.
 */

export const CORE_DB_NAME = "project-2027";
export const CORE_DB_VERSION = 1;
export const MODULES_DB_NAME = "project-2027-modules";
export const MODULES_DB_VERSION = 1;
export const RECOVERY_DB_NAME = "project-2027-recovery";
export const RECOVERY_DB_VERSION = 1;

export type UpgradeHandler = (db: IDBDatabase) => void;

const openCache = new Map<string, Promise<IDBDatabase>>();

function forget(name: string, promise: Promise<IDBDatabase>) {
  if (openCache.get(name) === promise) openCache.delete(name);
}

/**
 * Open (or reuse) one connection per database name. A `versionchange` from
 * another tab closes this connection and clears the cache so the next call
 * reopens at the new version instead of holding a stale handle.
 */
export function openIndexedDatabase(name: string, version: number, upgrade: UpgradeHandler): Promise<IDBDatabase> {
  const cached = openCache.get(name);
  if (cached) return cached;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Local storage is not available in this browser."));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(name, version);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("Could not open local storage."));
      return;
    }
    request.onupgradeneeded = () => {
      upgrade(request.result);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        forget(name, promise);
      };
      resolve(db);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Could not open local storage."));
    };
  });
  openCache.set(name, promise);
  promise.catch(() => forget(name, promise));
  return promise;
}

/** Close the cached connection for a database (mostly useful in tests). */
export async function closeIndexedDatabase(name: string): Promise<void> {
  const cached = openCache.get(name);
  openCache.delete(name);
  if (!cached) return;
  try {
    (await cached).close();
  } catch {
    /* never opened */
  }
}

/** Create the core schema exactly as version 1 has always had it. */
export function upgradeCoreDatabase(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains("tasks")) {
    const store = db.createObjectStore("tasks", { keyPath: "id" });
    store.createIndex("by-domain", "domain");
    store.createIndex("by-status", "status");
  }
  if (!db.objectStoreNames.contains("events")) {
    const store = db.createObjectStore("events", { keyPath: "id" });
    store.createIndex("by-date", "date");
    store.createIndex("by-domain", "domain");
  }
  if (!db.objectStoreNames.contains("meta")) {
    db.createObjectStore("meta", { keyPath: "key" });
  }
}

export const MODULES_STORES = ["records", "links", "meta"] as const;
export type ModulesStoreName = (typeof MODULES_STORES)[number];

/** Create the shared modules schema: records, links and module metadata. */
export function upgradeModulesDatabase(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains("records")) {
    const store = db.createObjectStore("records", { keyPath: "id" });
    store.createIndex("by-module", "module");
    store.createIndex("by-kind", "kind");
    store.createIndex("by-module-kind", ["module", "kind"]);
    store.createIndex("by-deletedAt", "deletedAt");
    store.createIndex("by-archivedAt", "archivedAt");
  }
  if (!db.objectStoreNames.contains("links")) {
    const store = db.createObjectStore("links", { keyPath: "id" });
    store.createIndex("by-from", "fromId");
    store.createIndex("by-to", "toId");
    store.createIndex("by-relation", "relation");
    store.createIndex("by-from-endpoint", ["fromDatabase", "fromStore", "fromId"]);
    store.createIndex("by-to-endpoint", ["toDatabase", "toStore", "toId"]);
  }
  if (!db.objectStoreNames.contains("meta")) {
    db.createObjectStore("meta", { keyPath: "key" });
  }
}

export function openCoreDatabase(): Promise<IDBDatabase> {
  return openIndexedDatabase(CORE_DB_NAME, CORE_DB_VERSION, upgradeCoreDatabase);
}

export function openModulesDatabase(): Promise<IDBDatabase> {
  return openIndexedDatabase(MODULES_DB_NAME, MODULES_DB_VERSION, upgradeModulesDatabase);
}

/** Resolve an IndexedDB request; rejects with the request's own error. */
export function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("The database request failed."));
  });
}

/** Resolve when a transaction commits; rejects when it errors or aborts. */
export function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save the workspace."));
    tx.onabort = () => reject(tx.error ?? new Error("Save was aborted."));
  });
}

/**
 * Run `fn` inside one transaction. A throw inside `fn` aborts the transaction
 * so a half-applied write never commits; the original error is re-thrown.
 */
export async function runTransaction<T>(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const tx = db.transaction(stores, mode);
  const finished = transactionDone(tx);
  let result: T;
  try {
    result = await fn(tx);
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* already finished */
    }
    await finished.catch(() => undefined);
    throw error;
  }
  await finished;
  return result;
}

export type RawEntry = { key: IDBValidKey; value: unknown };

/** All (key, value) pairs of a store, in key order. */
export async function readAllEntries(db: IDBDatabase, storeName: string): Promise<RawEntry[]> {
  const tx = db.transaction(storeName, "readonly");
  const store = tx.objectStore(storeName);
  const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
  return keys.map((key, i) => ({ key, value: values[i] as unknown }));
}
