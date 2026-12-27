import { buildSeed } from "@/lib/data/seed";
import { openCoreDatabase } from "@/lib/data/database";
import { readModulesRaw } from "@/lib/data/modules-db";
import { DEFAULT_SETTINGS, type Settings, type WorkspaceSnapshot } from "@/lib/data/types";
import { sanitizeSnapshot } from "@/lib/data/validate";
import { changes, mergeList, type Row } from "@/lib/data/diff";
import { done, newReplaceName, readRaw, readSnapshotCopy, writeSnapshotCopy, type RawBackup } from "@/lib/data/safety";

const SAMPLE_REVISION = 4;

/** What this tab last read or wrote. Saves are the difference from this. */
let seen: WorkspaceSnapshot = { tasks: [], events: [], goals: [], settings: DEFAULT_SETTINGS };
export const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("project-2027");

/**
 * Everything stored on this device: the core database raw, the modules database
 * raw and the theme key. If the modules database cannot be read the copy still
 * carries the core data (and the modules part is absent rather than empty).
 */
export async function rawBackup(): Promise<RawBackup> {
  const core = await readRaw(await openCoreDatabase());
  let modules: RawBackup["modules"];
  try {
    modules = await readModulesRaw();
  } catch {
    modules = undefined;
  }
  return modules ? { ...core, formatVersion: 2, modules } : core;
}

export const SNAPSHOTS_UNAVAILABLE = "Safety snapshots are unavailable, so nothing was changed.";

/** False once the safety database has failed; loading and everyday saves carry on without it. */
export let snapshotsAvailable = true;

/** Required before any bulk change: throws, and so stops the change, if no copy could be saved. */
export async function snapshotBeforeReplace(): Promise<void> {
  const raw = await rawBackup();
  try {
    await writeSnapshotCopy(newReplaceName(), raw);
  } catch {
    throw new Error(SNAPSHOTS_UNAVAILABLE);
  }
}

/**
 * Reads never delete or rewrite. Sample data is added only to a database with nothing in it.
 * Records that fail validation are left out of the screen but stay in storage.
 */
export async function loadOrSeed(): Promise<WorkspaceSnapshot> {
  const raw = await rawBackup();
  const meta = new Map(raw.stores.meta.map((row) => [row.key, (row.value as { value?: unknown }).value]));
  const empty = !raw.stores.tasks.length && !raw.stores.events.length && !meta.has("goals") && !meta.has("settings");
  const seeding = empty && !meta.get("initialized");
  try {
    const firstRun = await readSnapshotCopy("first-run");
    if (!seeding && !firstRun) {
      // Another tab may have written it in the meantime, which is fine.
      await writeSnapshotCopy("first-run", raw).catch(async (error) => {
        if (!(await readSnapshotCopy("first-run"))) throw error;
      });
    }
    snapshotsAvailable = true;
  } catch {
    snapshotsAvailable = false;
  }
  if (seeding) {
    seen = { tasks: [], events: [], goals: [], settings: DEFAULT_SETTINGS };
    await persist(buildSeed());
  }
  const now = await rawBackup();
  const rows = new Map(now.stores.meta.map((row) => [row.key, (row.value as { value?: unknown }).value]));
  seen = sanitizeSnapshot({
    tasks: now.stores.tasks.map((row) => row.value),
    events: now.stores.events.map((row) => row.value),
    goals: rows.get("goals"),
    settings: rows.get("settings") as Settings | undefined,
  });
  return seen;
}

/** Writes only what changed, inside one transaction, on top of whatever is stored now. */
export async function persist(next: WorkspaceSnapshot): Promise<void> {
  const db = await openCoreDatabase();
  const before = seen;
  const tx = db.transaction(["tasks", "events", "meta"], "readwrite");
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save the workspace."));
    tx.onabort = () => reject(tx.error ?? new Error("Save was aborted."));
  });
  const meta = tx.objectStore("meta");

  async function records(name: "tasks" | "events", old: Row[], rows: Row[]) {
    const store = tx.objectStore(name);
    const diff = changes(old, rows);
    const priorById = new Map(old.map((row) => [row.id, row as Row & { updatedAt?: string }]));
    for (const id of diff.remove) store.delete(id);
    for (const row of diff.put) {
      const stored = (await done(store.get(row.id))) as (object & { updatedAt?: string }) | undefined;
      const prior = priorById.get(row.id);
      // Another tab edited this record since we last read it: refuse rather than clobber.
      if (stored && prior) {
        const storedAt = stored.updatedAt;
        const priorAt = prior.updatedAt;
        const mine = (row as Row & { updatedAt?: string }).updatedAt;
        if (typeof storedAt === "string" && typeof priorAt === "string" && storedAt !== priorAt && storedAt !== mine) {
          throw new Error("Another tab changed this record while you were editing. Reload to see the latest version.");
        }
      }
      if (stored || !diff.existed(row.id)) store.put({ ...stored, ...row });
    }
  }
  async function goals() {
    if (JSON.stringify(before.goals) === JSON.stringify(next.goals)) return;
    const value = ((await done(meta.get("goals"))) as { value?: unknown } | undefined)?.value ?? [];
    if (!Array.isArray(value)) throw new Error("Stored goals cannot be read, so they were not changed.");
    meta.put({ key: "goals", value: mergeList(value, before.goals, next.goals) });
  }
  async function settings() {
    const changed = (Object.keys(next.settings) as (keyof Settings)[]).filter(
      (key) => JSON.stringify(before.settings[key]) !== JSON.stringify(next.settings[key]),
    );
    const stored = (await done(meta.get("settings"))) as { value?: object } | undefined;
    if (stored && !changed.length) return;
    const patch = stored ? Object.fromEntries(changed.map((key) => [key, next.settings[key]])) : next.settings;
    meta.put({ key: "settings", value: { ...stored?.value, ...patch } });
  }

  try {
    await Promise.all([records("tasks", before.tasks, next.tasks), records("events", before.events, next.events), goals(), settings()]);
    meta.put({ key: "initialized", value: true });
    meta.put({ key: "schema", value: 2 });
    meta.put({ key: "sampleRevision", value: SAMPLE_REVISION });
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
  seen = next;
  channel?.postMessage("changed");
}
