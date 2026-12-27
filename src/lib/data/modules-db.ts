/**
 * The separate modules database (`project-2027-modules`) and its repositories.
 *
 * Stage 3.1 creates the shared structure all eight future modules will use —
 * records, links and module metadata — without implementing any module's own
 * record types. The core database (`project-2027`) is never touched or
 * re-versioned from here.
 */
import { done, MODULES_STORES, openCoreDatabase, openModulesDatabase, readAllEntries, runTransaction, type ModulesStoreName, type RawEntry } from "@/lib/data/database";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/data/errors";
import { createRepository, type Expected, type ListOptions, type Repository } from "@/lib/data/repository";
import {
  buildModuleLink,
  buildModuleRecord,
  ModuleIdSchema,
  ModuleLinkSchema,
  ModuleRecordSchema,
  ModulesMetaRowSchema,
  type LinkInput,
  type ModuleId,
  type ModuleLink,
  type ModuleRecord,
  type ModuleRecordInput,
  type RecordEndpoint,
} from "@/lib/data/record-schema";

export type ModulesRaw = {
  version: number;
  stores: Record<ModulesStoreName, RawEntry[]>;
};

/** Unvalidated copy of the modules database (all stores, invalid rows included). */
export async function readModulesRaw(): Promise<ModulesRaw> {
  const db = await openModulesDatabase();
  const entries = await Promise.all(MODULES_STORES.map((name) => readAllEntries(db, name)));
  const stores = Object.fromEntries(MODULES_STORES.map((name, i) => [name, entries[i]])) as ModulesRaw["stores"];
  return { version: db.version, stores };
}

export const moduleRecordRepository: Repository<ModuleRecord> = createRepository<ModuleRecord>({
  getDb: openModulesDatabase,
  store: "records",
  schema: ModuleRecordSchema,
});

export const moduleLinkRepository: Repository<ModuleLink> = createRepository<ModuleLink>({
  getDb: openModulesDatabase,
  store: "links",
  schema: ModuleLinkSchema,
});

function expectedOf<T extends { version: number }>(expected?: T | number): Expected<T> {
  if (typeof expected === "number") return `v${expected}`;
  return expected as Expected<T>;
}

export async function listModuleRecords(
  module?: ModuleId,
  options: ListOptions & { kind?: string } = {},
): Promise<ModuleRecord[]> {
  const records = await moduleRecordRepository.list(options);
  return records.filter(
    (record) => (module === undefined || record.module === module) && (options.kind === undefined || record.kind === options.kind),
  );
}

export async function getModuleRecord(id: string): Promise<ModuleRecord | undefined> {
  return moduleRecordRepository.get(id);
}

export async function createModuleRecord(input: ModuleRecordInput): Promise<ModuleRecord> {
  const parsedInput = { ...input, module: ModuleIdSchema.parse(input.module) };
  return moduleRecordRepository.insert(buildModuleRecord(parsedInput));
}

export async function updateModuleRecord(
  id: string,
  patch: { title?: string; kind?: string; data?: Record<string, unknown> },
  expected?: ModuleRecord | number,
): Promise<ModuleRecord> {
  return moduleRecordRepository.update(id, patch as Partial<ModuleRecord>, {
    expected: expectedOf(expected),
  });
}

export async function archiveModuleRecord(id: string, expected?: ModuleRecord | number): Promise<ModuleRecord> {
  return moduleRecordRepository.archive(id, { expected: expectedOf(expected) });
}

export async function restoreModuleRecord(id: string, expected?: ModuleRecord | number): Promise<ModuleRecord> {
  return moduleRecordRepository.restore(id, { expected: expectedOf(expected) });
}

export async function softDeleteModuleRecord(id: string, expected?: ModuleRecord | number): Promise<ModuleRecord> {
  return moduleRecordRepository.softDelete(id, { expected: expectedOf(expected) });
}

export async function deleteModuleRecord(id: string, expected?: ModuleRecord | number): Promise<void> {
  return moduleRecordRepository.hardDelete(id, { expected: expectedOf(expected) });
}

/** Whether a link endpoint actually exists in its database/store. */
export async function endpointExists(endpoint: RecordEndpoint): Promise<boolean> {
  if (endpoint.database === "modules") {
    if (endpoint.store !== "records" && endpoint.store !== "meta") return false;
    const db = await openModulesDatabase();
    return runTransaction(db, [endpoint.store], "readonly", async (tx) => {
      const key = await done(tx.objectStore(endpoint.store).getKey(endpoint.id));
      return key !== undefined;
    });
  }
  const db = await openCoreDatabase();
  if (endpoint.store === "goals") {
    const row = await runTransaction(db, ["meta"], "readonly", (tx) => done(tx.objectStore("meta").get("goals")));
    const goals = (row as { value?: unknown } | undefined)?.value;
    return Array.isArray(goals) && goals.some((goal) => (goal as { id?: string } | null)?.id === endpoint.id);
  }
  if (!["tasks", "events", "meta"].includes(endpoint.store)) return false;
  return runTransaction(db, [endpoint.store], "readonly", async (tx) => {
    const key = await done(tx.objectStore(endpoint.store).getKey(endpoint.id));
    return key !== undefined;
  });
}

export type CreateLinkOptions = {
  /** Override the endpoint existence check (defaults to `endpointExists`). */
  exists?: (endpoint: RecordEndpoint) => Promise<boolean> | boolean;
};

export async function createModuleLink(input: LinkInput, options: CreateLinkOptions = {}): Promise<ModuleLink> {
  const exists = options.exists ?? endpointExists;
  if (
    input.from.database === input.to.database &&
    input.from.store === input.to.store &&
    input.from.id === input.to.id
  ) {
    throw new ValidationError("A record cannot be linked to itself.");
  }
  if (!(await exists(input.from))) throw new ValidationError("The record this link starts from does not exist.");
  if (!(await exists(input.to))) throw new ValidationError("The record this link points to does not exist.");
  const active = await listLinksFor(input.from);
  const duplicate = active.find(
    (link) =>
      link.relation === input.relation &&
      link.fromDatabase === input.from.database &&
      link.fromStore === input.from.store &&
      link.fromId === input.from.id &&
      link.toDatabase === input.to.database &&
      link.toStore === input.to.store &&
      link.toId === input.to.id,
  );
  if (duplicate) throw new ConflictError("A link like that already exists.", duplicate);
  return moduleLinkRepository.insert(buildModuleLink(input));
}

/** Active links touching an endpoint, from either side. */
export async function listLinksFor(endpoint: RecordEndpoint): Promise<ModuleLink[]> {
  const links = await moduleLinkRepository.list();
  return links.filter(
    (link) =>
      (link.fromDatabase === endpoint.database && link.fromStore === endpoint.store && link.fromId === endpoint.id) ||
      (link.toDatabase === endpoint.database && link.toStore === endpoint.store && link.toId === endpoint.id),
  );
}

export async function listModuleLinks(relation?: string): Promise<ModuleLink[]> {
  const links = await moduleLinkRepository.list();
  return relation === undefined ? links : links.filter((link) => link.relation === relation);
}

export async function archiveModuleLink(id: string, expected?: ModuleLink | number): Promise<ModuleLink> {
  return moduleLinkRepository.archive(id, { expected: expectedOf(expected) });
}

export async function restoreModuleLink(id: string, expected?: ModuleLink | number): Promise<ModuleLink> {
  return moduleLinkRepository.restore(id, { expected: expectedOf(expected) });
}

export async function softDeleteModuleLink(id: string, expected?: ModuleLink | number): Promise<ModuleLink> {
  return moduleLinkRepository.softDelete(id, { expected: expectedOf(expected) });
}

export async function getModuleLink(id: string): Promise<ModuleLink | undefined> {
  return moduleLinkRepository.get(id);
}

/** Make sure a record exists before something else references it. */
export async function requireModuleRecord(id: string): Promise<ModuleRecord> {
  const record = await moduleRecordRepository.get(id);
  if (!record) throw new NotFoundError("That record no longer exists.");
  return record;
}

// ---- module metadata (flags, module state) ---------------------------------

export async function getModulesMeta(key: string): Promise<unknown> {
  const db = await openModulesDatabase();
  const row = await runTransaction(db, ["meta"], "readonly", (tx) => done(tx.objectStore("meta").get(key)));
  return row === undefined ? undefined : (row as { value?: unknown }).value;
}

export async function setModulesMeta(key: string, value: unknown): Promise<void> {
  const row = ModulesMetaRowSchema.parse({ key, value });
  const db = await openModulesDatabase();
  await runTransaction(db, ["meta"], "readwrite", (tx) => {
    tx.objectStore("meta").put(row);
  });
}

export async function deleteModulesMeta(key: string): Promise<void> {
  const db = await openModulesDatabase();
  await runTransaction(db, ["meta"], "readwrite", (tx) => {
    tx.objectStore("meta").delete(key);
  });
}

export { ModuleIdSchema };
export type { ModuleId, ModuleLink, ModuleRecord, RecordEndpoint };
