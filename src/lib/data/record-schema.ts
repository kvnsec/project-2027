/**
 * Common record schemas for the shared modules database.
 *
 * All eight future modules (the domain pages) store their records through
 * these schemas, so validation, timestamps, soft delete, archive and versioning
 * behave the same everywhere. No module-specific record type is implemented in
 * Stage 3.1 — only the shared shape and the identifiers the modules will use.
 */
import { z } from "zod";

export const MODULE_IDS = [
  "academics",
  "career",
  "projects",
  "swimming",
  "fitness",
  "faith",
  "languages",
  "goals",
] as const;

export const ModuleIdSchema = z.enum(MODULE_IDS);
export type ModuleId = z.infer<typeof ModuleIdSchema>;

/** ISO-8601 timestamp helper: every record timestamp is stored as a full ISO string. */
export const TimestampSchema = z.string().min(1).max(40);

export const SCHEMA_VERSION = 1;

/** Fields every modules-database record carries. */
export const RecordMetaSchema = z.object({
  id: z.string().min(1).max(120),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  deletedAt: TimestampSchema.nullable(),
  archivedAt: TimestampSchema.nullable(),
  version: z.number().int().min(1),
  schemaVersion: z.number().int().min(1),
});
export type RecordMeta = z.infer<typeof RecordMetaSchema>;

/** A module record: shared envelope plus an opaque, module-owned `data` object. */
export const ModuleRecordSchema = RecordMetaSchema.extend({
  module: ModuleIdSchema,
  kind: z.string().min(1).max(80),
  title: z.string().max(200),
  data: z.record(z.string(), z.unknown()),
}).loose();
export type ModuleRecord = z.infer<typeof ModuleRecordSchema>;

export const DATABASE_KINDS = ["core", "modules"] as const;
export const DatabaseKindSchema = z.enum(DATABASE_KINDS);
export type DatabaseKind = z.infer<typeof DatabaseKindSchema>;

/** Store names a relationship endpoint may point at. */
export const CORE_STORES = ["tasks", "events", "goals", "meta"] as const;
export const MODULE_STORES = ["records", "meta"] as const;

export const EndpointSchema = z.object({
  database: DatabaseKindSchema,
  store: z.string().min(1).max(40),
  id: z.string().min(1).max(120),
});
export type RecordEndpoint = z.infer<typeof EndpointSchema>;

/** A typed link between two records, in either database. */
export const ModuleLinkSchema = RecordMetaSchema.extend({
  relation: z.string().min(1).max(80),
  fromDatabase: DatabaseKindSchema,
  fromStore: z.string().min(1).max(40),
  fromId: z.string().min(1).max(120),
  toDatabase: DatabaseKindSchema,
  toStore: z.string().min(1).max(40),
  toId: z.string().min(1).max(120),
}).loose();
export type ModuleLink = z.infer<typeof ModuleLinkSchema>;

/** Key/value rows in the modules metadata store (flags, module state). */
export const ModulesMetaRowSchema = z.object({
  key: z.string().min(1).max(120),
  value: z.unknown(),
});
export type ModulesMetaRow = z.infer<typeof ModulesMetaRowSchema>;

export function newRecordId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowTimestamp(): string {
  return new Date().toISOString();
}

/** The base fields a brand-new record gets before module-specific fields are added. */
export function newRecordMeta(now: string = nowTimestamp(), id: string = newRecordId()): RecordMeta {
  return {
    id,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    archivedAt: null,
    version: 1,
    schemaVersion: SCHEMA_VERSION,
  };
}

export type ModuleRecordInput = {
  module: ModuleId;
  kind: string;
  title?: string;
  data?: Record<string, unknown>;
};

export function buildModuleRecord(input: ModuleRecordInput, meta: RecordMeta = newRecordMeta()): ModuleRecord {
  return ModuleRecordSchema.parse({
    ...meta,
    module: input.module,
    kind: input.kind,
    title: input.title ?? "",
    data: input.data ?? {},
  });
}

export type LinkInput = {
  relation: string;
  from: RecordEndpoint;
  to: RecordEndpoint;
};

export function buildModuleLink(input: LinkInput, meta: RecordMeta = newRecordMeta()): ModuleLink {
  return ModuleLinkSchema.parse({
    ...meta,
    relation: input.relation,
    fromDatabase: input.from.database,
    fromStore: input.from.store,
    fromId: input.from.id,
    toDatabase: input.to.database,
    toStore: input.to.store,
    toId: input.to.id,
  });
}

/** Whether a record is active (neither archived nor soft-deleted). */
export function isActive(record: { archivedAt: string | null; deletedAt: string | null }): boolean {
  return record.archivedAt === null && record.deletedAt === null;
}
