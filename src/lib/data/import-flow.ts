/**
 * Import, restore and recovery for PROJECT 2027.
 *
 * Every write that can touch more than one database runs through
 * `runJournaledOperation`:
 *   1. a verified safety snapshot of the current state is saved first,
 *   2. a journal entry marked `pending` is written to `project-2027-recovery`,
 *   3. the core database, the modules database and the theme key are written,
 *   4. only then is the journal entry marked complete and cleared.
 * If a write fails the pre-operation snapshot is restored and the error says
 * so. If the tab closes half-way, `recoverInterruptedImport()` finds the
 * pending journal on the next start and restores the snapshot.
 */
import {
  openCoreDatabase,
  openModulesDatabase,
  runTransaction,
  type RawEntry,
} from "@/lib/data/database";
import {
  ConflictError,
  UnreadableRecordError,
  errorMessage,
} from "@/lib/data/errors";
import {
  EventSchema,
  GoalSchema,
  SettingsSchema,
  TaskSchema,
  type Goal,
} from "@/lib/data/types";
import {
  invalidRecords,
  newImportName,
  readSnapshotCopy,
  sameData,
  writeSnapshotCopy,
  type RawBackup,
  type SnapshotName,
} from "@/lib/data/safety";
import { THEME_STORAGE_KEY } from "@/lib/data/theme";
import { ModuleLinkSchema, ModuleRecordSchema, ModulesMetaRowSchema } from "@/lib/data/record-schema";
import {
  clearJournal,
  listPendingJournals,
  newJournal,
  putJournal,
  type ImportJournal,
  type JournalPhase,
} from "@/lib/data/recovery";
import { rawBackup, SNAPSHOTS_UNAVAILABLE } from "@/lib/data/idb";
import type { ParsedBackup } from "@/lib/data/backup";

export type ImportMode = "merge" | "replace";

export const IMPORT_STOPPED_PREFIX = "Import stopped, nothing was changed.";

type ValueMap = Map<string, unknown>;

export type StoreChange = {
  puts: { key: string; value: unknown }[];
  deletes: string[];
};

export type CollectionStoreChange = StoreChange;

export type ImportPlan = {
  core: { tasks: StoreChange; events: StoreChange; meta: StoreChange };
  modules: { records: StoreChange; links: StoreChange; meta: StoreChange } | null;
  theme: string | null | undefined;
  conflicts: string[];
  summary: { add: number; update: number; remove: number; unchanged: number };
};

// ---- value helpers ---------------------------------------------------------

/** Deterministic JSON for equality checks (object key order must not matter). */
export function stableStringify(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

function sameValue(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

function updatedAtOf(value: unknown): string {
  const stamp = (value as { updatedAt?: unknown } | null)?.updatedAt;
  return typeof stamp === "string" ? stamp : "";
}

function newerOrEqual(incoming: unknown, current: unknown): boolean {
  return updatedAtOf(incoming) >= updatedAtOf(current);
}

function toMap(entries: RawEntry[]): ValueMap {
  return new Map(entries.map((entry) => [String(entry.key), entry.value]));
}

function metaValueOf(row: unknown): unknown {
  return row && typeof row === "object" ? (row as { value?: unknown }).value : undefined;
}

// ---- unreadable detection (mirrors safety.ts) ------------------------------

function coreValueUnreadable(store: "tasks" | "events" | "meta", key: string, value: unknown): boolean {
  if (store === "tasks") return !TaskSchema.safeParse(value).success;
  if (store === "events") {
    const parsed = EventSchema.safeParse(value);
    return !parsed.success || parsed.data.endMin <= parsed.data.startMin;
  }
  const logical = metaValueOf(value);
  if (key === "goals") return !Array.isArray(logical);
  if (key === "settings") return !SettingsSchema.safeParse(logical).success;
  return false;
}

function moduleValueUnreadable(store: "records" | "links" | "meta", key: string, value: unknown): boolean {
  if (store === "records") return !ModuleRecordSchema.safeParse(value).success;
  if (store === "links") return !ModuleLinkSchema.safeParse(value).success;
  const parsed = ModulesMetaRowSchema.safeParse(value);
  return !parsed.success || parsed.data.key !== key;
}

function goalIdOf(goal: unknown): string | null {
  const id = (goal as { id?: unknown } | null)?.id;
  return typeof id === "string" && id ? id : null;
}

function goalValid(goal: unknown): boolean {
  return GoalSchema.safeParse(goal).success;
}

// ---- planning --------------------------------------------------------------

function diffMaps(current: ValueMap, final: ValueMap): StoreChange {
  const puts: StoreChange["puts"] = [];
  const deletes: string[] = [];
  for (const [key, value] of final) {
    if (!current.has(key) || !sameValue(current.get(key), value)) puts.push({ key, value });
  }
  for (const key of current.keys()) {
    if (!final.has(key)) deletes.push(key);
  }
  return { puts, deletes };
}

function planCollection(args: {
  currentEntries: RawEntry[];
  incomingEntries: RawEntry[];
  mode: ImportMode;
  isUnreadable: (key: string, value: unknown) => boolean;
  label: (key: string) => string;
  conflicts: string[];
}): StoreChange {
  const { currentEntries, incomingEntries, mode, isUnreadable, label, conflicts } = args;
  const currentMap = toMap(currentEntries);
  const incomingMap = toMap(incomingEntries);
  const final = new Map(currentMap);

  if (mode === "merge") {
    for (const [key, inc] of incomingMap) {
      const cur = final.get(key);
      if (cur === undefined) {
        final.set(key, inc);
        continue;
      }
      if (isUnreadable(key, cur)) {
        if (!sameValue(cur, inc)) conflicts.push(label(key));
        continue;
      }
      if (isUnreadable(key, inc)) {
        if (!sameValue(cur, inc)) conflicts.push(label(key));
        continue;
      }
      if (sameValue(cur, inc)) continue;
      if (newerOrEqual(inc, cur)) final.set(key, inc);
    }
  } else {
    const incomingKeys = new Set(incomingMap.keys());
    for (const [key, inc] of incomingMap) {
      const cur = final.get(key);
      if (cur !== undefined && isUnreadable(key, cur)) {
        if (!sameValue(cur, inc)) conflicts.push(label(key));
        continue;
      }
      final.set(key, inc);
    }
    for (const [key, cur] of currentMap) {
      if (incomingKeys.has(key)) continue;
      if (isUnreadable(key, cur)) continue; // unreadable rows are never deleted
      final.delete(key);
    }
  }
  return diffMaps(currentMap, final);
}

function mergeGoals(args: {
  currentArray: unknown[];
  incomingArray: unknown[];
  mode: ImportMode;
  conflicts: string[];
}): unknown[] {
  const { currentArray, incomingArray, mode, conflicts } = args;
  if (mode === "replace") {
    const incomingIds = new Set(incomingArray.map(goalIdOf).filter((id): id is string => Boolean(id)));
    const keptInvalid: unknown[] = [];
    for (const bad of currentArray) {
      if (goalValid(bad)) continue;
      const id = goalIdOf(bad);
      if (id && incomingIds.has(id)) {
        if (!incomingArray.some((goal) => goalIdOf(goal) === id && sameValue(goal, bad))) conflicts.push(`goal ${id}`);
      } else {
        keptInvalid.push(bad);
      }
    }
    return [...incomingArray, ...keptInvalid];
  }

  const out = [...currentArray];
  for (const inc of incomingArray) {
    const id = goalIdOf(inc);
    if (!id) {
      if (!out.some((entry) => sameValue(entry, inc))) out.push(inc);
      continue;
    }
    const index = out.findIndex((entry) => goalIdOf(entry) === id);
    if (index === -1) {
      out.push(inc);
      continue;
    }
    const cur = out[index];
    const curOk = goalValid(cur);
    const incOk = goalValid(inc);
    if (!curOk) {
      if (!sameValue(cur, inc)) conflicts.push(`goal ${id}`);
      continue;
    }
    if (!incOk) {
      if (!sameValue(cur, inc)) conflicts.push(`goal ${id}`);
      continue;
    }
    if (sameValue(cur, inc)) continue;
    if (newerOrEqual(inc, cur)) out[index] = inc;
  }
  return out;
}

function ensureMeta(final: ValueMap, key: string, value: unknown): void {
  if (!final.has(key)) final.set(key, { key, value });
}

function planMeta(parsed: ParsedBackup, currentEntries: RawEntry[], mode: ImportMode, conflicts: string[]): StoreChange {
  const currentMap = toMap(currentEntries);
  const final = new Map(currentMap);
  const v3 = parsed.version === 3;
  const incomingMap: ValueMap = v3 && parsed.raw ? toMap(parsed.raw.core.meta) : new Map();
  if (!v3) {
    if (parsed.goals !== null) incomingMap.set("goals", { key: "goals", value: parsed.goals });
    incomingMap.set("settings", { key: "settings", value: parsed.settings });
  }
  const incomingKeys = new Set(incomingMap.keys());
  const unreadable = (key: string, value: unknown) => coreValueUnreadable("meta", key, value);

  // Settings
  const incomingSettings = incomingMap.get("settings");
  if (incomingSettings !== undefined) {
    const cur = final.get("settings");
    if (mode === "merge") {
      if (cur === undefined) final.set("settings", incomingSettings);
    } else if (cur !== undefined && unreadable("settings", cur)) {
      if (!sameValue(cur, incomingSettings)) conflicts.push("settings");
    } else {
      final.set("settings", incomingSettings);
    }
    incomingMap.delete("settings");
  }

  // Goals list: merged per goal so invalid goal entries are never overwritten or lost
  const incomingGoals = incomingMap.get("goals");
  if (incomingGoals !== undefined) {
    const cur = final.get("goals");
    const curLogical = cur === undefined ? undefined : metaValueOf(cur);
    const incLogical = metaValueOf(incomingGoals);
    if (curLogical !== undefined && !Array.isArray(curLogical)) {
      if (!sameValue(cur, incomingGoals)) conflicts.push("goals");
    } else if (!Array.isArray(incLogical)) {
      if (mode === "replace") final.set("goals", incomingGoals);
      else if (cur === undefined) final.set("goals", incomingGoals);
    } else {
      const currentArray = Array.isArray(curLogical) ? curLogical : [];
      const next = mergeGoals({ currentArray, incomingArray: incLogical, mode, conflicts });
      final.set("goals", { key: "goals", value: next });
    }
    incomingMap.delete("goals");
  } else if (v3 && mode === "replace") {
    const cur = final.get("goals");
    if (cur !== undefined && !unreadable("goals", cur)) final.delete("goals");
  }

  // Other meta rows (flags, notes, app metadata)
  for (const [key, inc] of incomingMap) {
    const cur = final.get(key);
    if (mode === "merge") {
      if (cur === undefined) final.set(key, inc);
      continue;
    }
    if (cur !== undefined && unreadable(key, cur)) {
      if (!sameValue(cur, inc)) conflicts.push(key === "settings" ? "settings" : key);
      continue;
    }
    final.set(key, inc);
  }

  if (v3 && mode === "replace") {
    for (const [key, cur] of currentMap) {
      if (incomingKeys.has(key)) continue;
      if (unreadable(key, cur)) continue;
      final.delete(key);
    }
  }

  // The app must not mistake an empty import for a brand-new workspace.
  ensureMeta(final, "initialized", true);
  ensureMeta(final, "schema", 2);
  ensureMeta(final, "sampleRevision", 4);

  return diffMaps(currentMap, final);
}

function planModulesMeta(currentEntries: RawEntry[], incomingEntries: RawEntry[], mode: ImportMode, conflicts: string[]): StoreChange {
  const currentMap = toMap(currentEntries);
  const incomingMap = toMap(incomingEntries);
  const final = new Map(currentMap);
  if (mode === "merge") {
    for (const [key, inc] of incomingMap) {
      const cur = final.get(key);
      if (cur === undefined) {
        final.set(key, inc);
        continue;
      }
      if (moduleValueUnreadable("meta", key, cur) && !sameValue(cur, inc)) conflicts.push(`modules metadata ${key}`);
    }
  } else {
    for (const [key, inc] of incomingMap) {
      const cur = final.get(key);
      if (cur !== undefined && moduleValueUnreadable("meta", key, cur)) {
        if (!sameValue(cur, inc)) conflicts.push(`modules metadata ${key}`);
        continue;
      }
      final.set(key, inc);
    }
    for (const [key, cur] of currentMap) {
      if (incomingMap.has(key)) continue;
      if (moduleValueUnreadable("meta", key, cur)) continue;
      final.delete(key);
    }
  }
  return diffMaps(currentMap, final);
}

function summarize(plan: Omit<ImportPlan, "summary">): ImportPlan["summary"] {
  let add = 0;
  let update = 0;
  let remove = 0;
  const all: StoreChange[] = [
    plan.core.tasks,
    plan.core.events,
    plan.core.meta,
    ...(plan.modules ? [plan.modules.records, plan.modules.links, plan.modules.meta] : []),
  ];
  for (const change of all) {
    update += change.puts.length;
    remove += change.deletes.length;
  }
  add = update; // puts include new records; "update" counts every written record
  return { add, update, remove, unchanged: 0 };
}

/** Work out exactly which rows would change, before anything is written. */
export function computeImportPlan(parsed: ParsedBackup, current: RawBackup, mode: ImportMode): ImportPlan {
  const conflicts: string[] = [];
  const core = {
    tasks: planCollection({
      currentEntries: current.stores.tasks,
      incomingEntries:
        parsed.version === 3 && parsed.raw
          ? parsed.raw.core.tasks
          : parsed.tasks.map((task) => ({ key: task.id, value: task })),
      mode,
      isUnreadable: (key, value) => coreValueUnreadable("tasks", key, value),
      label: (key) => `task ${key}`,
      conflicts,
    }),
    events: planCollection({
      currentEntries: current.stores.events,
      incomingEntries:
        parsed.version === 3 && parsed.raw
          ? parsed.raw.core.events
          : parsed.events.map((event) => ({ key: event.id, value: event })),
      mode,
      isUnreadable: (key, value) => coreValueUnreadable("events", key, value),
      label: (key) => `event ${key}`,
      conflicts,
    }),
    meta: planMeta(parsed, current.stores.meta, mode, conflicts),
  };

  let modules: ImportPlan["modules"] = null;
  if (parsed.version === 3 && parsed.raw?.modules) {
    const incomingModules = parsed.raw.modules;
    const currentModules = current.modules?.stores ?? { records: [], links: [], meta: [] };
    modules = {
      records: planCollection({
        currentEntries: currentModules.records,
        incomingEntries: incomingModules.records,
        mode,
        isUnreadable: (key, value) => moduleValueUnreadable("records", key, value),
        label: (key) => `module record ${key}`,
        conflicts,
      }),
      links: planCollection({
        currentEntries: currentModules.links,
        incomingEntries: incomingModules.links,
        mode,
        isUnreadable: (key, value) => moduleValueUnreadable("links", key, value),
        label: (key) => `link ${key}`,
        conflicts,
      }),
      meta: planModulesMeta(currentModules.meta, incomingModules.meta, mode, conflicts),
    };
  }

  let theme: string | null | undefined;
  if (parsed.version === 3 && parsed.raw) {
    const storage = parsed.raw.localStorage;
    if (Object.prototype.hasOwnProperty.call(storage, THEME_STORAGE_KEY)) {
      const incomingTheme = storage[THEME_STORAGE_KEY] ?? null;
      theme = mode === "merge" ? (current.localStorage[THEME_STORAGE_KEY] ?? incomingTheme) : incomingTheme;
    }
  }

  const withoutSummary = { core, modules, theme, conflicts };
  return { ...withoutSummary, summary: summarize(withoutSummary) };
}

// ---- raw state writes ------------------------------------------------------

export function writeThemeValue(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, value);
  } catch {
    /* storage blocked */
  }
}

async function replaceStores(db: IDBDatabase, stores: string[], entries: Record<string, RawEntry[]>): Promise<void> {
  await runTransaction(db, stores, "readwrite", (tx) => {
    for (const storeName of stores) {
      const store = tx.objectStore(storeName);
      store.clear();
      for (const entry of entries[storeName] ?? []) store.put(entry.value);
    }
  });
}

/** Make both databases and the theme key exactly match a raw copy (rollback / snapshot restore). */
export async function writeRawStateExact(raw: RawBackup): Promise<void> {
  const coreDb = await openCoreDatabase();
  await replaceStores(coreDb, ["tasks", "events", "meta"], {
    tasks: raw.stores.tasks,
    events: raw.stores.events,
    meta: raw.stores.meta,
  });
  if (raw.modules) {
    const modulesDb = await openModulesDatabase();
    await replaceStores(modulesDb, ["records", "links", "meta"], {
      records: raw.modules.stores.records,
      links: raw.modules.stores.links,
      meta: raw.modules.stores.meta,
    });
  }
  if (raw.localStorage && Object.prototype.hasOwnProperty.call(raw.localStorage, THEME_STORAGE_KEY)) {
    writeThemeValue(raw.localStorage[THEME_STORAGE_KEY] ?? null);
  }
}

async function applyCoreChanges(changes: ImportPlan["core"]): Promise<void> {
  const db = await openCoreDatabase();
  await runTransaction(db, ["tasks", "events", "meta"], "readwrite", (tx) => {
    for (const storeName of ["tasks", "events", "meta"] as const) {
      const store = tx.objectStore(storeName);
      for (const put of changes[storeName].puts) store.put(put.value);
      for (const key of changes[storeName].deletes) store.delete(key);
    }
  });
}

async function applyModuleChanges(changes: NonNullable<ImportPlan["modules"]>): Promise<void> {
  const db = await openModulesDatabase();
  await runTransaction(db, ["records", "links", "meta"], "readwrite", (tx) => {
    for (const storeName of ["records", "links", "meta"] as const) {
      const store = tx.objectStore(storeName);
      for (const put of changes[storeName].puts) store.put(put.value);
      for (const key of changes[storeName].deletes) store.delete(key);
    }
  });
}

// ---- journaled operation ---------------------------------------------------

async function takeVerifiedSnapshot(name: SnapshotName): Promise<void> {
  let raw: RawBackup;
  try {
    raw = await rawBackup();
  } catch {
    throw new Error(SNAPSHOTS_UNAVAILABLE);
  }
  try {
    await writeSnapshotCopy(name, raw);
  } catch {
    throw new Error(SNAPSHOTS_UNAVAILABLE);
  }
  try {
    const stored = await readSnapshotCopy(name);
    if (!stored || !sameData(raw, stored)) throw new Error("The safety copy could not be verified.");
  } catch {
    throw new Error(SNAPSHOTS_UNAVAILABLE);
  }
}

export type JournaledOperation = {
  kind: string;
  mode: string;
  backupVersion: number;
  work: (progress: (phase: JournalPhase) => Promise<void>) => Promise<void>;
};

/**
 * Run a multi-database write with a safety snapshot and a recovery journal.
 * Throws a user-facing Error if it fails; the pre-operation state is restored
 * (and the error says so) unless even the rollback failed.
 */
export async function runJournaledOperation(options: JournaledOperation): Promise<void> {
  const snapshotName = newImportName();
  await takeVerifiedSnapshot(snapshotName);

  let journal: ImportJournal = newJournal({
    kind: options.kind,
    mode: options.mode,
    backupVersion: options.backupVersion,
    snapshotName,
  });
  try {
    await putJournal(journal);
  } catch (error) {
    throw new Error(
      `Could not start the ${options.kind}: the recovery journal is unavailable. Nothing was changed. (${errorMessage(error)})`,
    );
  }

  const progress = async (phase: JournalPhase) => {
    journal = { ...journal, phase, updatedAt: new Date().toISOString() };
    await putJournal(journal).catch(() => undefined);
  };

  try {
    await options.work(progress);
    await progress("done");
    journal = { ...journal, status: "complete", updatedAt: new Date().toISOString() };
    await putJournal(journal).catch(() => undefined);
    await clearJournal(journal.id).catch(() => undefined);
    return;
  } catch (error) {
    const failure = errorMessage(error, "The operation failed.");
    try {
      const snapshot = await readSnapshotCopy(snapshotName);
      if (!snapshot) throw new Error("The safety copy is missing.");
      await writeRawStateExact(snapshot);
      journal = { ...journal, status: "rolled-back", error: failure, updatedAt: new Date().toISOString() };
      await putJournal(journal).catch(() => undefined);
      throw new Error(`The ${options.kind} failed and was rolled back: ${failure} Nothing was changed.`);
    } catch (rollbackError) {
      if (rollbackError instanceof Error && rollbackError.message.includes("was rolled back")) throw rollbackError;
      journal = { ...journal, status: "pending", error: failure, updatedAt: new Date().toISOString() };
      await putJournal(journal).catch(() => undefined);
      throw new Error(
        `The ${options.kind} failed and could not be rolled back (${failure}). Reload the app to recover the copy saved before it started.`,
      );
    }
  }
}

// ---- public operations -----------------------------------------------------

/** Apply a parsed backup (version 1, 2 or 3) in merge or replace mode. */
export async function applyImport(parsed: ParsedBackup, mode: ImportMode): Promise<void> {
  const current = await rawBackup();
  const plan = computeImportPlan(parsed, current, mode);
  if (plan.conflicts.length) {
    throw new Error(
      `${IMPORT_STOPPED_PREFIX} It would overwrite stored items that cannot be read: ${plan.conflicts.join(", ")}.`,
    );
  }
  await runJournaledOperation({
    kind: "import",
    mode,
    backupVersion: parsed.version,
    work: async (progress) => {
      await applyCoreChanges(plan.core);
      await progress("core");
      if (plan.modules) {
        await applyModuleChanges(plan.modules);
        await progress("modules");
      }
      if (plan.theme !== undefined) writeThemeValue(plan.theme);
      await progress("theme");
    },
  });
}

/** Labels for current unreadable records that a raw restore would drop or change. */
export function rawRestoreConflicts(current: RawBackup, incoming: RawBackup): string[] {
  const out: string[] = [];
  const currentInvalid = invalidRecords(current);

  const entryOf = (raw: RawBackup, database: "core" | "modules", store: string, key: string): { found: boolean; value?: unknown } => {
    if (database === "core") {
      if (store === "tasks" || store === "events" || store === "meta") {
        const row = raw.stores[store].find((entry) => String(entry.key) === key);
        return { found: row !== undefined, value: row?.value };
      }
      if (store === "goals") {
        const row = raw.stores.meta.find((entry) => String(entry.key) === "goals");
        const goals = metaValueOf(row?.value);
        if (!Array.isArray(goals)) return { found: false };
        const goal = goals.find((item) => goalIdOf(item) === key);
        return { found: goal !== undefined, value: goal };
      }
      return { found: false };
    }
    const stores = raw.modules?.stores;
    if (!stores) return { found: false };
    const rows = stores[store as "records" | "links" | "meta"];
    if (!rows) return { found: false };
    const row = rows.find((entry) => String(entry.key) === key);
    return { found: row !== undefined, value: row?.value };
  };

  for (const item of currentInvalid) {
    const cur = entryOf(current, item.database, item.store, item.key);
    const inc = entryOf(incoming, item.database, item.store, item.key);
    const label =
      item.store === "tasks"
        ? `task ${item.key}`
        : item.store === "events"
          ? `event ${item.key}`
          : item.store === "goals"
            ? `goal ${item.key}`
            : item.store === "records"
              ? `module record ${item.key}`
              : item.store === "links"
                ? `link ${item.key}`
                : `${item.database} ${item.store} ${item.key}`;
    if (!inc.found || !cur.found || !sameValue(cur.value, inc.value)) out.push(label);
  }
  return out;
}

/** Restore a stored safety snapshot (a raw copy taken before a bulk change or import). */
export async function restoreSnapshot(name: SnapshotName): Promise<void> {
  const snapshot = await readSnapshotCopy(name);
  if (!snapshot) throw new Error("That safety snapshot could not be found.");
  const current = await rawBackup();
  const conflicts = rawRestoreConflicts(current, snapshot);
  if (conflicts.length) {
    throw new Error(
      `${IMPORT_STOPPED_PREFIX} Restoring that copy would overwrite stored items that cannot be read: ${conflicts.join(", ")}.`,
    );
  }
  await runJournaledOperation({
    kind: "restore",
    mode: "replace",
    backupVersion: 3,
    work: async (progress) => {
      await writeRawStateExact(snapshot);
      await progress("core");
      await progress("modules");
      await progress("theme");
    },
  });
}

/** Validate a raw backup file (the "Download raw backup" format, old or new). */
export function parseRawBackupText(text: string): RawBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("That file is not a raw PROJECT 2027 backup.");
  }
  const record = data as Record<string, unknown>;
  if (record.app !== "project-2027-raw" || !record.stores || typeof record.stores !== "object") {
    throw new Error("That file is not a raw PROJECT 2027 backup.");
  }
  const stores = record.stores as Record<string, unknown>;
  const checkEntries = (value: unknown, name: string): RawEntry[] => {
    if (!Array.isArray(value)) throw new Error(`The raw backup is missing ${name}.`);
    return value.map((row, index) => {
      const entry = row as { key?: unknown; value?: unknown } | null;
      if (!entry || typeof entry !== "object" || entry.key === undefined || entry.key === null || entry.value === undefined) {
        throw new Error(`Record ${index + 1} in ${name} has no key or value.`);
      }
      return { key: entry.key as IDBValidKey, value: entry.value };
    });
  };
  const coreStores = {
    tasks: checkEntries(stores.tasks, "tasks"),
    events: checkEntries(stores.events, "events"),
    meta: checkEntries(stores.meta, "meta"),
  };
  let modules: RawBackup["modules"];
  if (record.modules && typeof record.modules === "object") {
    const moduleRecord = record.modules as { stores?: Record<string, unknown>; version?: unknown };
    const moduleStores = moduleRecord.stores;
    if (!moduleStores || typeof moduleStores !== "object") {
      throw new Error("The raw backup's modules section is not valid.");
    }
    modules = {
      version: typeof moduleRecord.version === "number" ? moduleRecord.version : 1,
      stores: {
        records: checkEntries(moduleStores.records, "modules.records"),
        links: checkEntries(moduleStores.links, "modules.links"),
        meta: checkEntries(moduleStores.meta, "modules.meta"),
      },
    };
  }
  const storageRaw = record.localStorage && typeof record.localStorage === "object"
    ? (record.localStorage as Record<string, unknown>)
    : {};
  const localStorage: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(storageRaw)) {
    if (typeof value === "string" || value === null) localStorage[key] = value;
  }
  return {
    app: "project-2027-raw",
    exportedAt: typeof record.exportedAt === "string" ? record.exportedAt : new Date().toISOString(),
    version: typeof record.version === "number" ? record.version : 1,
    ...(modules ? { formatVersion: 2 } : {}),
    stores: coreStores,
    ...(modules ? { modules } : {}),
    localStorage,
  };
}

/** Restore a raw backup file (from "Download raw backup"), old format included. */
export async function restoreRawBackup(text: string): Promise<void> {
  const incoming = parseRawBackupText(text);
  const current = await rawBackup();
  const conflicts = rawRestoreConflicts(current, incoming);
  if (conflicts.length) {
    throw new Error(
      `${IMPORT_STOPPED_PREFIX} Restoring that file would overwrite stored items that cannot be read: ${conflicts.join(", ")}.`,
    );
  }
  await runJournaledOperation({
    kind: "restore",
    mode: "replace",
    backupVersion: 3,
    work: async (progress) => {
      await writeRawStateExact(incoming);
      await progress("core");
      await progress("modules");
      await progress("theme");
    },
  });
}

/**
 * Restore the snapshot left by an import that was interrupted (a tab closed
 * between the core write and the modules write, for example). Runs before the
 * app reads its data, returns a notice for the user, or null when all is well.
 */
export async function recoverInterruptedImport(): Promise<string | null> {
  let pending: ImportJournal[];
  try {
    pending = await listPendingJournals();
  } catch {
    return null; // the recovery database being unavailable must not stop the app
  }
  if (!pending.length) return null;
  const notices: string[] = [];
  for (const entry of pending) {
    try {
      const snapshot = await readSnapshotCopy(entry.snapshotName as SnapshotName);
      const stamp = new Date().toISOString();
      if (snapshot) {
        await writeRawStateExact(snapshot);
        await putJournal({ ...entry, status: "recovered", error: null, updatedAt: stamp }).catch(() => undefined);
        notices.push("An import did not finish, so the copy saved before it started was restored.");
      } else {
        await putJournal({ ...entry, status: "failed", error: "Safety copy missing", updatedAt: stamp }).catch(() => undefined);
        notices.push("An interrupted import was found, but its safety copy could not be read. Nothing was changed.");
      }
    } catch {
      notices.push("An interrupted import could not be recovered automatically.");
    }
  }
  return [...new Set(notices)].join(" ");
}

// Re-exported for callers that map repository errors into import wording.
export { ConflictError, UnreadableRecordError };
export type { Goal };
