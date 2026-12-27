/**
 * Reusable repositories over a single IndexedDB store.
 *
 * Every read and write runs its validation and its compare-and-set check
 * inside the SAME IndexedDB transaction that performs the write. That is what
 * makes same-record conflict detection work across tabs: by the time the
 * transaction starts, another tab's committed edit is already visible, so a
 * stale caller's expected revision no longer matches and the write is refused
 * instead of silently overwriting the newer record.
 *
 * Records that fail validation are never overwritten: reading or updating one
 * throws `UnreadableRecordError` and leaves the stored bytes untouched.
 */
import type { z } from "zod";
import { done, runTransaction, type RawEntry } from "@/lib/data/database";
import {
  ConflictError,
  DataError,
  NotFoundError,
  StorageError,
  UnreadableRecordError,
  ValidationError,
  errorMessage,
} from "@/lib/data/errors";

export type WithId = { id: string };

export type RepositoryConfig<T extends WithId> = {
  getDb: () => Promise<IDBDatabase>;
  store: string;
  schema: z.ZodType<T>;
  /** What a caller must have last read: a record (or its revision string). */
  revision?: (record: T) => string;
  now?: () => string;
};

export type ListOptions = {
  includeArchived?: boolean;
  includeDeleted?: boolean;
};

export type Expected<T> = string | T | null | undefined;

export type Repository<T extends WithId> = {
  list(options?: ListOptions): Promise<T[]>;
  listWithInvalid(options?: ListOptions): Promise<{ records: T[]; invalid: RawEntry[] }>;
  get(id: string): Promise<T | undefined>;
  getOrThrow(id: string): Promise<T>;
  insert(record: T): Promise<T>;
  update(id: string, patch: Partial<T>, options?: { expected?: Expected<T> }): Promise<T>;
  archive(id: string, options?: { expected?: Expected<T> }): Promise<T>;
  restore(id: string, options?: { expected?: Expected<T> }): Promise<T>;
  softDelete(id: string, options?: { expected?: Expected<T> }): Promise<T>;
  hardDelete(id: string, options?: { expected?: Expected<T> }): Promise<void>;
  byIndex(index: string, query: IDBValidKey | IDBKeyRange): Promise<T[]>;
  revisionOf(record: T): string;
};

function defaultRevision(record: WithId): string {
  const version = (record as { version?: unknown }).version;
  if (typeof version === "number") return `v${version}`;
  return JSON.stringify(record);
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function createRepository<T extends WithId>(config: RepositoryConfig<T>): Repository<T> {
  const { getDb, store: storeName, schema } = config;
  const revision = config.revision ?? defaultRevision;
  const now = config.now ?? (() => new Date().toISOString());

  function parseStored(raw: unknown, id?: string): T {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const label = id ?? (raw as { id?: string } | null)?.id ?? "unknown";
      throw new UnreadableRecordError(
        `The stored record "${String(label)}" cannot be read, so it was left unchanged.`,
      );
    }
    return parsed.data;
  }

  function assertExpected(current: T, expected: Expected<T>) {
    if (expected === null || expected === undefined) return;
    const wanted = typeof expected === "string" ? expected : revision(expected);
    if (revision(current) !== wanted) {
      throw new ConflictError(
        "This record changed in another tab since it was read. Reload to see the latest version.",
        current,
      );
    }
  }

  function nextVersion(current: T): Record<string, unknown> {
    if (!hasOwn(current, "version")) return {};
    const version = (current as { version?: unknown }).version;
    return typeof version === "number" ? { version: version + 1 } : {};
  }

  function writeNext(current: T, patch: Partial<T>): T {
    const merged: Record<string, unknown> = {
      ...(current as object),
      ...(patch as object),
      id: current.id,
      updatedAt: now(),
      ...nextVersion(current),
    };
    if (hasOwn(current, "createdAt")) merged.createdAt = (current as { createdAt?: unknown }).createdAt;
    const parsed = schema.safeParse(merged);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ValidationError(
        `That record is not valid${issue ? `: ${issue.path.join(".") || "record"} ${issue.message}` : "."}`,
      );
    }
    return parsed.data;
  }

  async function withStore<R>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => Promise<R> | R): Promise<R> {
    try {
      const db = await getDb();
      return await runTransaction(db, [storeName], mode, (tx) => fn(tx.objectStore(storeName)));
    } catch (error) {
      if (error instanceof DataError) throw error;
      throw new StorageError(errorMessage(error, "The database operation failed."));
    }
  }

  function filter(record: T, options: ListOptions = {}): boolean {
    const row = record as unknown as { archivedAt?: string | null; deletedAt?: string | null };
    if (!options.includeDeleted && row.deletedAt != null) return false;
    if (!options.includeArchived && row.archivedAt != null) return false;
    return true;
  }

  const repo: Repository<T> = {
    revisionOf: revision,

    async list(options = {}) {
      return (await repo.listWithInvalid(options)).records;
    },

    async listWithInvalid(options = {}) {
      return withStore("readonly", async (store) => {
        const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
        const records: T[] = [];
        const invalid: RawEntry[] = [];
        keys.forEach((key, i) => {
          const raw = values[i];
          const parsed = schema.safeParse(raw);
          if (!parsed.success) invalid.push({ key, value: raw });
          else if (filter(parsed.data, options)) records.push(parsed.data);
        });
        return { records, invalid };
      });
    },

    async get(id) {
      return withStore("readonly", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) return undefined;
        return parseStored(raw, id);
      });
    },

    async getOrThrow(id) {
      const record = await repo.get(id);
      if (!record) throw new NotFoundError();
      return record;
    },

    async insert(record) {
      const parsed = schema.safeParse(record);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new ValidationError(
          `That record is not valid${issue ? `: ${issue.path.join(".") || "record"} ${issue.message}` : "."}`,
        );
      }
      if (!parsed.data.id) throw new ValidationError("A record needs an id.");
      return withStore("readwrite", async (store) => {
        const existing = await done(store.get(parsed.data.id));
        if (existing !== undefined) {
          throw new ConflictError("A record with that id already exists.", existing);
        }
        store.add(parsed.data);
        return parsed.data;
      });
    },

    async update(id, patch, options = {}) {
      return withStore("readwrite", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) throw new NotFoundError();
        const current = parseStored(raw, id);
        assertExpected(current, options.expected);
        const next = writeNext(current, patch);
        store.put(next);
        return next;
      });
    },

    async archive(id, options = {}) {
      return withStore("readwrite", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) throw new NotFoundError();
        const current = parseStored(raw, id);
        assertExpected(current, options.expected);
        if ((current as { archivedAt?: string | null }).archivedAt != null) return current;
        const next = writeNext(current, { archivedAt: now() } as unknown as Partial<T>);
        store.put(next);
        return next;
      });
    },

    async restore(id, options = {}) {
      return withStore("readwrite", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) throw new NotFoundError();
        const current = parseStored(raw, id);
        assertExpected(current, options.expected);
        const row = current as unknown as { archivedAt?: string | null; deletedAt?: string | null };
        if (row.archivedAt == null && row.deletedAt == null) return current;
        const next = writeNext(current, { archivedAt: null, deletedAt: null } as unknown as Partial<T>);
        store.put(next);
        return next;
      });
    },

    async softDelete(id, options = {}) {
      return withStore("readwrite", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) throw new NotFoundError();
        const current = parseStored(raw, id);
        assertExpected(current, options.expected);
        if ((current as { deletedAt?: string | null }).deletedAt != null) return current;
        const next = writeNext(current, { deletedAt: now() } as unknown as Partial<T>);
        store.put(next);
        return next;
      });
    },

    async hardDelete(id, options = {}) {
      return withStore("readwrite", async (store) => {
        const raw = await done(store.get(id));
        if (raw === undefined) throw new NotFoundError();
        const current = parseStored(raw, id);
        assertExpected(current, options.expected);
        store.delete(id);
      });
    },

    async byIndex(index, query) {
      return withStore("readonly", async (store) => {
        const values = await done(store.index(index).getAll(query));
        const records: T[] = [];
        for (const raw of values) {
          const parsed = schema.safeParse(raw);
          if (parsed.success) records.push(parsed.data);
        }
        return records;
      });
    },
  };

  return repo;
}

export type { RawEntry };
