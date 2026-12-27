/**
 * Backup version 3: one JSON file holding everything the app stores.
 *
 * A version 3 backup carries the raw rows of the core database (tasks, events,
 * meta — unreadable rows included), the raw rows of the modules database
 * (records, links, meta), the theme key, the list of records that cannot be
 * read and the application metadata/flags. Versions 1 and 2 (top-level tasks,
 * events, goals, settings) are still accepted so older files keep importing.
 */
import {
  BACKUP_APP,
  DEFAULT_SETTINGS,
  EventSchema,
  GoalSchema,
  SettingsSchema,
  TaskSchema,
  type CalendarEvent,
  type Goal,
  type Settings,
  type Task,
} from "@/lib/data/types";
import { coerceSettings } from "@/lib/data/validate";
import { THEME_STORAGE_KEY } from "@/lib/data/theme";
import { ModuleLinkSchema, ModuleRecordSchema } from "@/lib/data/record-schema";
import { invalidRecords, type InvalidRecord, type RawBackup } from "@/lib/data/safety";
import { openCoreDatabase, readAllEntries, type RawEntry } from "@/lib/data/database";
import { readModulesRaw } from "@/lib/data/modules-db";

export const BACKUP_FORMAT_VERSION = 3;

export type ImportLimits = {
  maxBytes: number;
  maxRecords: number;
};

/** Large but finite defaults; both can be changed with `configureImportLimits`. */
export const DEFAULT_IMPORT_LIMITS: ImportLimits = {
  maxBytes: 256 * 1024 * 1024,
  maxRecords: 200_000,
};

let limits: ImportLimits = { ...DEFAULT_IMPORT_LIMITS };

export function configureImportLimits(partial: Partial<ImportLimits>): ImportLimits {
  limits = { ...limits, ...partial };
  return { ...limits };
}

export function importLimits(): ImportLimits {
  return { ...limits };
}

export function resetImportLimits(): ImportLimits {
  limits = { ...DEFAULT_IMPORT_LIMITS };
  return { ...limits };
}

export type CoreStoresPayload = {
  tasks: RawEntry[];
  events: RawEntry[];
  meta: RawEntry[];
};

export type ModulesStoresPayload = {
  records: RawEntry[];
  links: RawEntry[];
  meta: RawEntry[];
};

export type BackupMetadata = {
  app: string;
  createdAt: string;
  exportedAt: string;
  backupId: string;
  coreVersion: number;
  modulesVersion: number;
  flags: Record<string, unknown>;
  counts: Record<string, number>;
};

/** One parsed backup, normalised across versions. */
export type ParsedBackup = {
  version: 1 | 2 | 3;
  tasks: Task[];
  events: CalendarEvent[];
  /** `null` means a version 1 file with no goal list, so stored goals are kept. */
  goals: Goal[] | null;
  settings: Settings;
  raw?: {
    core: CoreStoresPayload;
    modules: ModulesStoresPayload | null;
    localStorage: Record<string, string | null>;
    invalid: InvalidRecord[];
    metadata: Record<string, unknown>;
  };
};

export type BackupCounts = {
  tasks: number;
  events: number;
  goals: number;
  moduleRecords: number;
  links: number;
  invalid: number;
};

export type BackupPreview = {
  version: 1 | 2 | 3;
  counts: BackupCounts;
  parsed: ParsedBackup;
  warnings: string[];
};

const BACKUP_VERSIONS = new Set([1, 2, 3]);

function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

function tooLarge(raw: string): string | null {
  const max = importLimits().maxBytes;
  if (raw.length > max) {
    return `That file is ${sizeLabel(raw.length)}; the current import limit is ${sizeLabel(max)}. The limit can be raised with configureImportLimits().`;
  }
  return null;
}

function asLegacyVersion(data: Record<string, unknown>): string | null {
  if (!Array.isArray(data.tasks) || !Array.isArray(data.events)) {
    return "The backup is missing tasks or events.";
  }
  if (data.version === 2 && !Array.isArray(data.goals)) {
    return "The backup is missing goals.";
  }
  const maxRecords = importLimits().maxRecords;
  const total =
    (data.tasks as unknown[]).length +
    (data.events as unknown[]).length +
    (Array.isArray(data.goals) ? (data.goals as unknown[]).length : 0);
  if (total > maxRecords) {
    return `The backup has more than the current limit of ${maxRecords} records. The limit can be raised with configureImportLimits().`;
  }
  return null;
}

function parseLegacy(data: Record<string, unknown>, version: 1 | 2): { ok: true; parsed: ParsedBackup } | { ok: false; error: string } {
  const shapeError = asLegacyVersion(data);
  if (shapeError) return { ok: false, error: shapeError };

  const tasks: Task[] = [];
  for (let i = 0; i < (data.tasks as unknown[]).length; i += 1) {
    const parsed = TaskSchema.safeParse((data.tasks as unknown[])[i]);
    if (!parsed.success) return { ok: false, error: `Task ${i + 1} in the backup is not valid.` };
    tasks.push(parsed.data);
  }
  const events: CalendarEvent[] = [];
  for (let i = 0; i < (data.events as unknown[]).length; i += 1) {
    const parsed = EventSchema.safeParse((data.events as unknown[])[i]);
    if (!parsed.success || parsed.data.endMin <= parsed.data.startMin) {
      return { ok: false, error: `Event ${i + 1} in the backup is not valid.` };
    }
    events.push(parsed.data);
  }
  if (new Set(tasks.map((task) => task.id)).size !== tasks.length) {
    return { ok: false, error: "The backup contains duplicate task ids." };
  }
  if (new Set(events.map((event) => event.id)).size !== events.length) {
    return { ok: false, error: "The backup contains duplicate event ids." };
  }
  const goalRows = Array.isArray(data.goals) ? (data.goals as unknown[]) : [];
  const goals: Goal[] = [];
  for (let i = 0; i < goalRows.length; i += 1) {
    const parsed = GoalSchema.safeParse(goalRows[i]);
    if (!parsed.success) return { ok: false, error: `Goal ${i + 1} in the backup is not valid.` };
    goals.push(parsed.data);
  }
  if (new Set(goals.map((goal) => goal.id)).size !== goals.length) {
    return { ok: false, error: "The backup contains duplicate goal ids." };
  }
  if (typeof data.settings !== "object" || data.settings == null) {
    return { ok: false, error: "The backup preferences are not valid." };
  }
  const settings = coerceSettings(data.settings);
  const checked = SettingsSchema.safeParse(settings);
  if (!checked.success) return { ok: false, error: "The backup preferences are not valid." };
  return {
    ok: true,
    parsed: {
      version,
      tasks,
      events,
      goals: Array.isArray(data.goals) ? goals : null,
      settings: checked.data,
    },
  };
}

function validateEntries(value: unknown, store: string): { ok: true; entries: RawEntry[] } | { ok: false; error: string } {
  if (!Array.isArray(value)) return { ok: false, error: `The backup is missing the ${store} records.` };
  const seen = new Set<string>();
  const entries: RawEntry[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const row = value[i] as { key?: unknown; value?: unknown } | null;
    if (!row || typeof row !== "object" || row.key === undefined || row.key === null || row.value === undefined) {
      return { ok: false, error: `Record ${i + 1} in ${store} has no key or value.` };
    }
    const key = String(row.key);
    if (seen.has(key)) return { ok: false, error: `The backup contains duplicate ${store} keys (${key}).` };
    seen.add(key);
    entries.push({ key: row.key as IDBValidKey, value: row.value });
  }
  return { ok: true, entries };
}

function validateStores(
  value: unknown,
  names: string[],
  label: string,
): { ok: true; stores: Record<string, RawEntry[]> } | { ok: false; error: string } {
  if (!value || typeof value !== "object") return { ok: false, error: `The backup is missing its ${label} stores.` };
  const row = value as Record<string, unknown>;
  const stores: Record<string, RawEntry[]> = {};
  for (const name of names) {
    const result = validateEntries(row[name], `${label}.${name}`);
    if (!result.ok) return result;
    stores[name] = result.entries;
  }
  return { ok: true, stores };
}

function readMetaValue(entries: RawEntry[], key: string): unknown {
  const row = entries.find((entry) => String(entry.key) === key);
  if (!row) return undefined;
  return (row.value as { value?: unknown } | null)?.value;
}

function parseV3(data: Record<string, unknown>): { ok: true; parsed: ParsedBackup } | { ok: false; error: string } {
  const coreCont = data.core as { stores?: unknown } | undefined;
  const coreResult = validateStores(coreCont?.stores, ["tasks", "events", "meta"], "core");
  if (!coreResult.ok) return { ok: false, error: coreResult.error };
  const core: CoreStoresPayload = {
    tasks: coreResult.stores.tasks,
    events: coreResult.stores.events,
    meta: coreResult.stores.meta,
  };

  let modules: ModulesStoresPayload | null = null;
  if (data.modules !== undefined && data.modules !== null) {
    const modulesCont = data.modules as { stores?: unknown };
    const modulesResult = validateStores(modulesCont?.stores, ["records", "links", "meta"], "modules");
    if (!modulesResult.ok) return { ok: false, error: modulesResult.error };
    modules = {
      records: modulesResult.stores.records,
      links: modulesResult.stores.links,
      meta: modulesResult.stores.meta,
    };
  }

  const total =
    core.tasks.length +
    core.events.length +
    core.meta.length +
    (modules ? modules.records.length + modules.links.length + modules.meta.length : 0);
  if (total > importLimits().maxRecords) {
    return {
      ok: false,
      error: `The backup has more than the current limit of ${importLimits().maxRecords} records. The limit can be raised with configureImportLimits().`,
    };
  }

  // Derive the readable view without discarding anything: the raw rows stay in
  // `raw` and are written back exactly, invalid rows included.
  const tasks: Task[] = [];
  for (const entry of core.tasks) {
    const parsed = TaskSchema.safeParse(entry.value);
    if (parsed.success) tasks.push(parsed.data);
  }
  const events: CalendarEvent[] = [];
  for (const entry of core.events) {
    const parsed = EventSchema.safeParse(entry.value);
    if (parsed.success && parsed.data.endMin > parsed.data.startMin) events.push(parsed.data);
  }
  if (new Set(tasks.map((task) => task.id)).size !== tasks.length) {
    return { ok: false, error: "The backup contains duplicate task ids." };
  }
  if (new Set(events.map((event) => event.id)).size !== events.length) {
    return { ok: false, error: "The backup contains duplicate event ids." };
  }
  const goalsRaw = readMetaValue(core.meta, "goals");
  if (goalsRaw !== undefined && !Array.isArray(goalsRaw)) {
    // An unreadable goals row is kept raw; the readable view is empty.
  }
  const goals: Goal[] = [];
  if (Array.isArray(goalsRaw)) {
    for (const row of goalsRaw) {
      const parsed = GoalSchema.safeParse(row);
      if (parsed.success) goals.push(parsed.data);
    }
    if (new Set(goals.map((goal) => goal.id)).size !== goals.length) {
      return { ok: false, error: "The backup contains duplicate goal ids." };
    }
  }
  const settingsRaw = readMetaValue(core.meta, "settings");
  const settings = coerceSettings(settingsRaw ?? DEFAULT_SETTINGS);

  const localStorageRaw = data.localStorage && typeof data.localStorage === "object"
    ? (data.localStorage as Record<string, unknown>)
    : {};
  const localStorage: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(localStorageRaw)) {
    if (typeof key !== "string") continue;
    if (typeof value === "string" || value === null) localStorage[key] = value;
  }

  const rawForInvalid: RawBackup = {
    app: "project-2027-raw",
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : new Date().toISOString(),
    version: 1,
    stores: { tasks: core.tasks, events: core.events, meta: core.meta },
    localStorage: {},
    modules: modules ? { version: 1, stores: modules } : undefined,
  };
  const invalid = invalidRecords(rawForInvalid);
  const declared = data.invalid as { records?: unknown } | undefined;
  const declaredCount =
    declared && Array.isArray(declared.records) ? declared.records.length : 0;
  if (declaredCount > invalid.length) {
    // The file names records we cannot reproduce from its stores; keep the file intact in metadata.
  }
  const metadata: Record<string, unknown> =
    data.metadata && typeof data.metadata === "object" && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : {};
  const warnings: string[] = [];
  if (invalid.length) {
    warnings.push(`${invalid.length} record(s) in the file cannot be read. They will be kept exactly as they are.`);
  }

  return {
    ok: true,
    parsed: {
      version: 3,
      tasks,
      events,
      goals,
      settings,
      raw: { core, modules, localStorage, invalid, metadata: { ...metadata, warnings } },
    },
  };
}

/** Parse a backup file (version 1, 2 or 3) without touching any database. */
export function parseBackup(raw: string): { ok: true; parsed: ParsedBackup; warnings: string[] } | { ok: false; error: string } {
  const sizeError = tooLarge(raw);
  if (sizeError) return { ok: false, error: sizeError };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "That file is not a PROJECT 2027 backup." };
  }
  const record = data as Record<string, unknown>;
  if (record.app !== BACKUP_APP || !BACKUP_VERSIONS.has(record.version as number)) {
    return { ok: false, error: "That file is not a PROJECT 2027 backup." };
  }
  if (record.version === 3) {
    const result = parseV3(record);
    if (!result.ok) return result;
    const warnings = (result.parsed.raw?.metadata?.warnings as string[] | undefined) ?? [];
    return { ok: true, parsed: result.parsed, warnings };
  }
  const legacy = parseLegacy(record, record.version as 1 | 2);
  if (!legacy.ok) return legacy;
  return { ok: true, parsed: legacy.parsed, warnings: [] };
}

export function countParsed(parsed: ParsedBackup): BackupCounts {
  const raw = parsed.raw;
  if (raw) {
    const goalsValue = readMetaValue(raw.core.meta, "goals");
    return {
      tasks: raw.core.tasks.length,
      events: raw.core.events.length,
      goals: Array.isArray(goalsValue) ? goalsValue.length : 0,
      moduleRecords: raw.modules?.records.length ?? 0,
      links: raw.modules?.links.length ?? 0,
      invalid: raw.invalid.length,
    };
  }
  return {
    tasks: parsed.tasks.length,
    events: parsed.events.length,
    goals: parsed.goals?.length ?? 0,
    moduleRecords: 0,
    links: 0,
    invalid: 0,
  };
}

/** Counts of what is stored right now, for the import preview's "affected" wording. */
export function countsFromRaw(raw: RawBackup): BackupCounts {
  const goalsRow = raw.stores.meta.find((entry) => String(entry.key) === "goals");
  const goals = (goalsRow?.value as { value?: unknown } | undefined)?.value;
  return {
    tasks: raw.stores.tasks.length,
    events: raw.stores.events.length,
    goals: Array.isArray(goals) ? goals.length : 0,
    moduleRecords: raw.modules?.stores.records.length ?? 0,
    links: raw.modules?.stores.links.length ?? 0,
    invalid: invalidRecords(raw).length,
  };
}

/** Read a backup file text and build the preview shown before anything changes. */
export function previewBackup(raw: string): { ok: true; preview: BackupPreview } | { ok: false; error: string } {
  const result = parseBackup(raw);
  if (!result.ok) return result;
  return {
    ok: true,
    preview: {
      version: result.parsed.version,
      counts: countParsed(result.parsed),
      parsed: result.parsed,
      warnings: result.warnings,
    },
  };
}

// ---- export ----------------------------------------------------------------

export type BuildingBackupInput = {
  /** Core raw rows plus the theme key, as read from the core database. */
  core: RawBackup;
  /** Raw modules database, or null when it could not be read. */
  modules?: RawBackup["modules"];
};

/**
 * Build the version 3 document from raw database contents. Invalid records are
 * never filtered out: every stored row is carried across.
 */
export function buildBackupV3({ core, modules }: BuildingBackupInput): Record<string, unknown> {
  const exportedAt = new Date().toISOString();
  const withModules: RawBackup = modules ? { ...core, modules } : core;
  const invalid = invalidRecords(withModules);
  const metaValue = (key: string) => {
    const row = core.stores.meta.find((entry) => String(entry.key) === key);
    return (row?.value as { value?: unknown } | undefined)?.value;
  };
  const goalsValue = metaValue("goals");
  const moduleRecords = modules?.stores.records.length ?? 0;
  const links = modules?.stores.links.length ?? 0;
  const metadata: BackupMetadata = {
    app: "PROJECT 2027",
    createdAt: exportedAt,
    exportedAt,
    backupId: crypto.randomUUID(),
    coreVersion: core.version,
    modulesVersion: modules?.version ?? 1,
    flags: {
      initialized: metaValue("initialized") === true,
      schema: metaValue("schema") ?? null,
      sampleRevision: metaValue("sampleRevision") ?? null,
      theme: core.localStorage[THEME_STORAGE_KEY] ?? null,
      themeStored: Object.prototype.hasOwnProperty.call(core.localStorage, THEME_STORAGE_KEY),
    },
    counts: {
      tasks: core.stores.tasks.length,
      events: core.stores.events.length,
      goals: Array.isArray(goalsValue) ? goalsValue.length : 0,
      moduleRecords,
      links,
      invalid: invalid.length,
    },
  };
  return {
    app: BACKUP_APP,
    version: BACKUP_FORMAT_VERSION,
    exportedAt,
    createdAt: exportedAt,
    backupId: metadata.backupId,
    core: {
      database: "project-2027",
      version: core.version,
      stores: {
        tasks: core.stores.tasks,
        events: core.stores.events,
        meta: core.stores.meta,
      },
    },
    modules: {
      database: "project-2027-modules",
      version: modules?.version ?? 1,
      stores: modules
        ? { records: modules.stores.records, links: modules.stores.links, meta: modules.stores.meta }
        : { records: [], links: [], meta: [] },
    },
    localStorage: core.localStorage,
    invalid: { count: invalid.length, records: invalid },
    metadata,
  };
}

/** Read both databases and produce the export text. Never drops a stored row. */
export async function exportBackup(): Promise<string> {
  const coreDb = await openCoreDatabase();
  const [tasks, events, meta] = await Promise.all([
    readAllEntries(coreDb, "tasks"),
    readAllEntries(coreDb, "events"),
    readAllEntries(coreDb, "meta"),
  ]);
  let theme: string | null = null;
  try {
    theme = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  const core: RawBackup = {
    app: "project-2027-raw",
    exportedAt: new Date().toISOString(),
    version: coreDb.version,
    stores: { tasks, events, meta },
    localStorage: { [THEME_STORAGE_KEY]: theme },
  };
  let modules: RawBackup["modules"];
  try {
    modules = await readModulesRaw();
  } catch (error) {
    throw new Error(
      `The modules database could not be read, so nothing was exported (${error instanceof Error ? error.message : "unknown error"}).`,
    );
  }
  return JSON.stringify(buildBackupV3({ core, modules }), null, 2);
}

/** Schema checks used by the raw-backup reader too. */
export const backupSchemas = { TaskSchema, EventSchema, GoalSchema, SettingsSchema, ModuleRecordSchema, ModuleLinkSchema };
