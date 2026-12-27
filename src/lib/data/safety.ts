// Raw, unvalidated copies of the databases. Snapshots live in their own
// database, so "project-2027" keeps its version-1 schema untouched.
import { EventSchema, GoalSchema, SettingsSchema, TaskSchema } from "@/lib/data/types";
import { THEME_STORAGE_KEY } from "@/lib/data/theme";
import { ModuleLinkSchema, ModuleRecordSchema, ModulesMetaRowSchema } from "@/lib/data/record-schema";
import type { RawEntry } from "@/lib/data/database";

const STORES = ["tasks", "events", "meta"] as const;
export type CoreStoreName = (typeof STORES)[number];
export type CoreRawStores = Record<CoreStoreName, RawEntry[]>;
export type ModulesRawSnapshot = {
  version: number;
  stores: { records: RawEntry[]; links: RawEntry[]; meta: RawEntry[] };
};

export type RawBackup = {
  app: "project-2027-raw";
  exportedAt: string;
  /** Core database version (always 1 while the core schema is unchanged). */
  version: number;
  /** Present on copies written after Stage 3.1; older copies have only the core part. */
  formatVersion?: number;
  stores: CoreRawStores;
  modules?: ModulesRawSnapshot;
  localStorage: Record<string, string | null>;
};

export function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Core stores plus the theme key; modules are added by `rawBackup()` in idb.ts. */
export async function readRaw(db: IDBDatabase): Promise<RawBackup> {
  const tx = db.transaction([...STORES], "readonly");
  const rows = await Promise.all(
    STORES.map(async (name) => {
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
      return [name, keys.map((key, i) => ({ key, value: values[i] as unknown }))] as const;
    }),
  );
  let theme: string | null = null;
  try {
    theme = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  return {
    app: "project-2027-raw",
    exportedAt: new Date().toISOString(),
    version: db.version,
    stores: Object.fromEntries(rows) as CoreRawStores,
    localStorage: { [THEME_STORAGE_KEY]: theme },
  };
}

export type InvalidRecord = {
  database: "core" | "modules";
  store: string;
  key: string;
  reason: string;
};

function reasonOf(error: { issues: { path: PropertyKey[]; message: string }[] } | null): string {
  const issue = error?.issues?.[0];
  if (!issue) return "Record does not match its schema";
  return `${issue.path.map(String).join(".") || "record"}: ${issue.message}`;
}

function coreJson(raw: RawBackup): { tasks: Map<string, unknown>; events: Map<string, unknown>; meta: Map<string, unknown> } {
  const map = (rows: RawEntry[]) => new Map(rows.map((row) => [String(row.key), row.value]));
  return {
    tasks: map(raw.stores.tasks),
    events: map(raw.stores.events),
    meta: map(raw.stores.meta),
  };
}

function moduleMaps(raw: RawBackup) {
  const empty = () => new Map<string, unknown>();
  if (!raw.modules) return { records: empty(), links: empty(), meta: empty() };
  const map = (rows: RawEntry[]) => new Map(rows.map((row) => [String(row.key), row.value]));
  return {
    records: map(raw.modules.stores.records),
    links: map(raw.modules.stores.links),
    meta: map(raw.modules.stores.meta),
  };
}

/** Records that fail validation, with where they live and why. They stay in storage exactly as they are. */
export function invalidRecords(raw: RawBackup): InvalidRecord[] {
  const out: InvalidRecord[] = [];

  const core = coreJson(raw);
  for (const [key, value] of core.tasks) {
    const parsed = TaskSchema.safeParse(value);
    if (!parsed.success) out.push({ database: "core", store: "tasks", key, reason: reasonOf(parsed.error) });
  }
  for (const [key, value] of core.events) {
    const parsed = EventSchema.safeParse(value);
    if (!parsed.success) {
      out.push({ database: "core", store: "events", key, reason: reasonOf(parsed.error) });
    } else if (parsed.data.endMin <= parsed.data.startMin) {
      out.push({ database: "core", store: "events", key, reason: "end time must be after the start time" });
    }
  }
  const goalsRow = core.meta.get("goals") as { value?: unknown } | undefined;
  const goals = goalsRow?.value;
  if (Array.isArray(goals)) {
    goals.forEach((goal, i) => {
      const parsed = GoalSchema.safeParse(goal);
      if (!parsed.success) {
        const id = (goal as { id?: unknown } | null)?.id;
        out.push({
          database: "core",
          store: "goals",
          key: typeof id === "string" && id ? id : String(i + 1),
          reason: reasonOf(parsed.error),
        });
      }
    });
  } else if (goals !== undefined) {
    out.push({ database: "core", store: "meta", key: "goals", reason: "Goals list is not an array" });
  }
  if (core.meta.has("settings") && !SettingsSchema.safeParse(core.meta.get("settings")).success) {
    out.push({ database: "core", store: "meta", key: "settings", reason: "Preferences do not match the settings schema" });
  }

  const modules = moduleMaps(raw);
  for (const [key, value] of modules.records) {
    const parsed = ModuleRecordSchema.safeParse(value);
    if (!parsed.success) out.push({ database: "modules", store: "records", key, reason: reasonOf(parsed.error) });
  }
  for (const [key, value] of modules.links) {
    const parsed = ModuleLinkSchema.safeParse(value);
    if (!parsed.success) out.push({ database: "modules", store: "links", key, reason: reasonOf(parsed.error) });
  }
  for (const [key, value] of modules.meta) {
    const parsed = ModulesMetaRowSchema.safeParse(value);
    if (!parsed.success || (parsed.success && parsed.data.key !== key)) {
      out.push({
        database: "modules",
        store: "meta",
        key,
        reason: parsed.success ? "Metadata key does not match its stored key" : reasonOf(parsed.error),
      });
    }
  }
  return out;
}

/** Human-readable labels for records that fail validation. They stay in storage exactly as they are. */
export function unreadable(raw: RawBackup): string[] {
  return invalidRecords(raw).map((item) => {
    if (item.store === "tasks") return `Task ${item.key}`;
    if (item.store === "events") return `Event ${item.key}`;
    if (item.store === "goals") return `Goal ${item.key}`;
    if (item.database === "core" && item.store === "meta") {
      return item.key === "goals" ? "Goals list" : item.key === "settings" ? "Settings" : `Setting ${item.key}`;
    }
    if (item.store === "records") return `Module record ${item.key}`;
    if (item.store === "links") return `Link ${item.key}`;
    return `Modules metadata ${item.key}`;
  });
}

/** Stored ids, per kind, of records that fail validation. */
export function unreadableIds(raw: RawBackup) {
  const badRows = (rows: RawEntry[], ok: (value: unknown) => boolean) =>
    new Set(rows.filter((row) => !ok(row.value)).map((row) => String(row.key)));
  const goals = (raw.stores.meta.find((row) => row.key === "goals")?.value as { value?: unknown } | undefined)?.value;
  const moduleRecords = raw.modules ? raw.modules.stores.records : [];
  const links = raw.modules ? raw.modules.stores.links : [];
  return {
    tasks: badRows(raw.stores.tasks, (value) => TaskSchema.safeParse(value).success),
    events: badRows(raw.stores.events, (value) => {
      const parsed = EventSchema.safeParse(value);
      return parsed.success && parsed.data.endMin > parsed.data.startMin;
    }),
    goals: new Set(
      (Array.isArray(goals) ? goals : [])
        .filter((goal) => !GoalSchema.safeParse(goal).success)
        .map((goal) => String((goal as { id?: unknown } | null)?.id)),
    ),
    moduleRecords: badRows(moduleRecords, (value) => ModuleRecordSchema.safeParse(value).success),
    links: badRows(links, (value) => ModuleLinkSchema.safeParse(value).success),
  };
}

/** "first-run", or a unique "before-replace"/"before-import" name (older copies have no suffix). */
export type SnapshotName = "first-run" | `before-replace${string}` | `before-import${string}`;

export function newReplaceName(): SnapshotName {
  return `before-replace:${new Date().toISOString()}:${crypto.randomUUID()}`;
}

export function newImportName(): SnapshotName {
  return `before-import:${new Date().toISOString()}:${crypto.randomUUID()}`;
}

const OPEN_TIMEOUT_MS = 4000;

function openSafety(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("project-2027-safety", 1);
    let gaveUp = false;
    // Never let a stuck safety database hold up the app.
    const timer = setTimeout(() => {
      gaveUp = true;
      reject(new Error("The safety database did not respond."));
    }, OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
    req.onsuccess = () => {
      clearTimeout(timer);
      if (gaveUp) req.result.close();
      else resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
  });
}

export async function readSnapshotCopy(name: SnapshotName): Promise<RawBackup | undefined> {
  const db = await openSafety();
  try {
    return (await done(db.transaction("snapshots").objectStore("snapshots").get(name))) as RawBackup | undefined;
  } finally {
    db.close();
  }
}

export async function writeSnapshotCopy(name: SnapshotName, raw: RawBackup): Promise<void> {
  const db = await openSafety();
  try {
    const tx = db.transaction("snapshots", "readwrite");
    // add(), not put(): an existing copy is never overwritten.
    tx.objectStore("snapshots").add(raw, name);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Could not save a safety copy."));
    });
  } finally {
    db.close();
  }
}

/** Every stored snapshot, newest first. */
export async function listSnapshots(): Promise<{ name: SnapshotName; raw: RawBackup }[]> {
  const db = await openSafety();
  try {
    const store = db.transaction("snapshots").objectStore("snapshots");
    const [names, copies] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
    return names
      .map((name, i) => ({ name: name as SnapshotName, raw: copies[i] as RawBackup }))
      .sort((a, b) => b.raw.exportedAt.localeCompare(a.raw.exportedAt));
  } finally {
    db.close();
  }
}

/** True when a downloaded file holds the same records as storage does now. */
export function sameData(a: RawBackup, b: RawBackup): boolean {
  return (
    a?.app === b.app &&
    JSON.stringify([a.stores, a.localStorage, a.modules ?? null]) ===
      JSON.stringify([b.stores, b.localStorage, b.modules ?? null])
  );
}
