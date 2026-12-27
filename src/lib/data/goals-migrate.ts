/**
 * Legacy goals → Goals module copy migration.
 *
 * Existing goals live in the core database as one `goals` meta row holding an
 * array of legacy goal objects (`id, title, area, current, target, unit,
 * sample, createdAt, updatedAt`). That row is the legacy record of truth and is
 * NEVER modified, re-written or deleted here: migration only COPIES each
 * readable legacy goal into a goal record in `project-2027-modules`.
 *
 * The copy is repeatable and safe to run on every load:
 *  - the copy's record id is derived from the legacy id (`goal-legacy-<id>`),
 *    so the same legacy goal always maps to the same record;
 *  - a legacy goal that already has a copy — active, archived or soft-deleted —
 *    is skipped, so a re-run cannot duplicate, resurrect or overwrite it;
 *  - legacy entries that cannot be read are skipped and left untouched;
 *  - the legacy id → record id mapping is kept in the modules database meta
 *    store (`goals.legacyMigration`), and a copy whose legacy goal has since
 *    been removed from the legacy array (for example by a v2 backup replace or
 *    "remove sample data") is soft-deleted with the rest kept intact.
 */
import { done, openCoreDatabase, openModulesDatabase, readAllEntries, runTransaction } from "@/lib/data/database";
import { GoalSchema } from "@/lib/data/types";
import {
  GOALS_MODULE_ID,
  GOAL_RECORD_KIND,
  legacyGoalRecordId,
  legacyGoalToData,
} from "@/lib/data/goals-schema";
import { insertGoal } from "@/lib/data/goals-repository";
import { getModulesMeta, moduleRecordRepository, setModulesMeta, softDeleteModuleRecord } from "@/lib/data/modules-db";
import { UnreadableRecordError } from "@/lib/data/errors";

export const LEGACY_MIGRATION_META_KEY = "goals.legacyMigration";
export const LEGACY_MIGRATION_VERSION = 1;

export type LegacyMigrationEntry = {
  legacyId: string;
  recordId: string;
};

export type LegacyMigrationState = {
  version: number;
  migratedAt: string;
  entries: LegacyMigrationEntry[];
};

export type GoalMigrationSummary = {
  /** Whether the legacy `goals` row could be read as a list. */
  legacyReadable: boolean;
  legacyCount: number;
  validLegacy: number;
  invalidLegacy: number;
  created: number;
  alreadyCopied: number;
  removed: number;
  /** record id → legacy id for every legacy goal seen on this run. */
  copies: Record<string, string>;
};

function isValidState(value: unknown): value is LegacyMigrationState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<LegacyMigrationState>;
  return (
    typeof state.version === "number" &&
    typeof state.migratedAt === "string" &&
    Array.isArray(state.entries) &&
    state.entries.every(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        typeof (entry as LegacyMigrationEntry).legacyId === "string" &&
        typeof (entry as LegacyMigrationEntry).recordId === "string",
    )
  );
}

/** The raw legacy goals row: the core `meta` row with key `goals`, its `value`. */
export async function readLegacyGoalsRow(): Promise<unknown> {
  const db = await openCoreDatabase();
  return runTransaction(db, ["meta"], "readonly", async (tx) => {
    const row = await done(tx.objectStore("meta").get("goals"));
    return row === undefined ? undefined : (row as { value?: unknown }).value;
  });
}

function legacyIdOf(entry: unknown): string | null {
  const id = (entry as { id?: unknown } | null)?.id;
  return typeof id === "string" && id ? id : null;
}

function existingGoalCopies(entries: { key: IDBValidKey; value: unknown }[]) {
  const ids = new Set<string>();
  const byLegacy = new Map<string, string>();
  for (const entry of entries) {
    const id = String(entry.key);
    ids.add(id);
    const value = entry.value as { module?: unknown; kind?: unknown; data?: { legacy?: { id?: unknown } | null } } | null;
    if (!value || value.module !== GOALS_MODULE_ID || value.kind !== GOAL_RECORD_KIND) continue;
    const legacyId = value.data?.legacy?.id;
    if (typeof legacyId === "string" && legacyId && !byLegacy.has(legacyId)) byLegacy.set(legacyId, id);
  }
  return { ids, byLegacy };
}

function freeRecordId(base: string, taken: Set<string>): string {
  let candidate = base;
  let counter = 2;
  while (taken.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function stateChanged(previous: LegacyMigrationState | null, entries: LegacyMigrationEntry[]): boolean {
  if (!previous) return entries.length > 0;
  if (previous.entries.length !== entries.length) return true;
  const before = [...previous.entries].sort((a, b) => a.legacyId.localeCompare(b.legacyId));
  const after = [...entries].sort((a, b) => a.legacyId.localeCompare(b.legacyId));
  return before.some((entry, index) => entry.legacyId !== after[index].legacyId || entry.recordId !== after[index].recordId);
}

/**
 * Copy every readable legacy goal that has no copy yet, and reconcile copies
 * whose legacy goal has gone. Safe to call repeatedly.
 */
export async function migrateLegacyGoals(): Promise<GoalMigrationSummary> {
  const summary: GoalMigrationSummary = {
    legacyReadable: false,
    legacyCount: 0,
    validLegacy: 0,
    invalidLegacy: 0,
    created: 0,
    alreadyCopied: 0,
    removed: 0,
    copies: {},
  };
  const legacyRow = await readLegacyGoalsRow();
  if (legacyRow === undefined) return summary;
  if (!Array.isArray(legacyRow)) return summary;
  summary.legacyReadable = true;
  summary.legacyCount = legacyRow.length;

  const modulesDb = await openModulesDatabase();
  const records = await readAllEntries(modulesDb, "records");
  const { ids, byLegacy } = existingGoalCopies(records);
  const metaState = await getModulesMeta(LEGACY_MIGRATION_META_KEY);
  const previous = isValidState(metaState) ? metaState : null;

  const entriesByLegacy = new Map<string, LegacyMigrationEntry>();
  if (previous) {
    for (const entry of previous.entries) entriesByLegacy.set(entry.legacyId, { ...entry });
  }
  for (const [legacyId, recordId] of byLegacy) {
    if (!entriesByLegacy.has(legacyId)) entriesByLegacy.set(legacyId, { legacyId, recordId });
  }

  const presentLegacyIds = new Set<string>();
  const now = new Date().toISOString();

  for (const raw of legacyRow) {
    const legacyId = legacyIdOf(raw);
    if (legacyId) presentLegacyIds.add(legacyId);
    const parsed = GoalSchema.safeParse(raw);
    if (!parsed.success) {
      summary.invalidLegacy += 1;
      continue;
    }
    const legacy = parsed.data;
    summary.validLegacy += 1;
    const existing = byLegacy.get(legacy.id);
    if (existing) {
      summary.alreadyCopied += 1;
      entriesByLegacy.set(legacy.id, { legacyId: legacy.id, recordId: existing });
      summary.copies[existing] = legacy.id;
      continue;
    }
    const base = legacyGoalRecordId(legacy.id);
    const recordId = freeRecordId(base.slice(0, 110), ids);
    const goal = await insertGoal({
      id: recordId,
      title: legacy.title,
      data: legacyGoalToData(legacy),
      createdAt: legacy.createdAt,
      updatedAt: legacy.updatedAt,
    });
    ids.add(recordId);
    byLegacy.set(legacy.id, goal.id);
    entriesByLegacy.set(legacy.id, { legacyId: legacy.id, recordId: goal.id });
    summary.copies[goal.id] = legacy.id;
    summary.created += 1;
  }

  // Copies whose legacy goal is no longer in the legacy array: soft-delete the
  // copy (kept in storage, never hard removed) and forget the mapping.
  for (const [legacyId, entry] of [...entriesByLegacy]) {
    if (presentLegacyIds.has(legacyId)) continue;
    const record = await moduleRecordRepository.get(entry.recordId).catch(() => undefined);
    if (record) {
      const row = record as { deletedAt?: string | null };
      if (row.deletedAt == null) {
        try {
          await softDeleteModuleRecord(entry.recordId, record);
          summary.removed += 1;
        } catch (error) {
          if (!(error instanceof UnreadableRecordError)) throw error;
        }
      }
    }
    entriesByLegacy.delete(legacyId);
  }

  const entries = [...entriesByLegacy.values()].sort((a, b) => a.legacyId.localeCompare(b.legacyId));
  if (stateChanged(previous, entries)) {
    await setModulesMeta(LEGACY_MIGRATION_META_KEY, {
      version: LEGACY_MIGRATION_VERSION,
      migratedAt: now,
      entries,
    } satisfies LegacyMigrationState);
  }
  return summary;
}

/** Read the stored migration state (records what has been copied so far). */
export async function readLegacyMigrationState(): Promise<LegacyMigrationState | null> {
  const value = await getModulesMeta(LEGACY_MIGRATION_META_KEY);
  return isValidState(value) ? value : null;
}
