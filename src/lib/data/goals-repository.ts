/**
 * Goals module repository and helpers, built on the Stage 3.1 modules database.
 *
 * Every goal is a record in `project-2027-modules` with `module: "goals"` and
 * `kind: "goal"`. Writes go through the shared repository, so they are
 * validated with Zod, carry consistent ids/timestamps, bump `version` and use
 * the compare-and-set check inside the write transaction: a write from a stale
 * tab raises `ConflictError` and leaves the newer record intact.
 */
import {
  archiveModuleRecord,
  createModuleLink,
  deleteModulesMeta,
  endpointExists,
  getModulesMeta,
  listModuleLinks,
  listLinksFor,
  moduleRecordRepository,
  restoreModuleRecord,
  setModulesMeta,
  softDeleteModuleLink,
  softDeleteModuleRecord,
  updateModuleRecord,
} from "@/lib/data/modules-db";
import { ConflictError, NotFoundError, UnreadableRecordError, ValidationError } from "@/lib/data/errors";
import {
  buildModuleRecord,
  newRecordId,
  type ModuleLink,
  type ModuleRecord,
  type RecordEndpoint,
} from "@/lib/data/record-schema";
import {
  GOAL_ID_PREFIX,
  GOAL_MILESTONES_MAX,
  GOAL_MILESTONE_TITLE_MAX,
  GOAL_NOTES_MAX,
  GOAL_NOTE_MAX,
  GOAL_PROGRESS_MAX,
  GOAL_PROGRESS_MIN,
  GOAL_RECORD_KIND,
  GOAL_TITLE_MAX,
  GOALS_MODULE_ID,
  GoalDataSchema,
  GoalStatusSchema,
  validateGoalFields,
  type GoalData,
  type GoalFields,
  type GoalMilestone,
  type GoalNote,
  type GoalStatus,
  type LegacyGoalSnapshot,
} from "@/lib/data/goals-schema";

export { GOAL_ID_PREFIX, LEGACY_GOAL_ID_PREFIX, GOALS_MODULE_ID, GOAL_RECORD_KIND } from "@/lib/data/goals-schema";

/** A goal record as stored: the module envelope plus validated goal data. */
export type GoalRecord = ModuleRecord & {
  module: "goals";
  kind: "goal";
  data: GoalData;
};

function isGoalModuleRecord(record: ModuleRecord): boolean {
  return record.module === GOALS_MODULE_ID && record.kind === GOAL_RECORD_KIND;
}

/**
 * Parse a module record as a goal. Returns null when the record belongs to
 * another module, or its goal data cannot be read (the stored row is kept
 * untouched in that case and reported separately).
 */
export function parseGoalRecord(record: ModuleRecord): GoalRecord | null {
  if (!isGoalModuleRecord(record)) return null;
  const parsed = GoalDataSchema.safeParse(record.data);
  if (!parsed.success) return null;
  if (record.title.length > GOAL_TITLE_MAX) return null;
  return { ...record, module: "goals", kind: "goal", data: parsed.data } as GoalRecord;
}

export type GoalListOptions = {
  includeArchived?: boolean;
  includeDeleted?: boolean;
};

/** Live goals (by default archived and soft-deleted goals are left out). */
export async function listGoals(options: GoalListOptions = {}): Promise<GoalRecord[]> {
  const records = await moduleRecordRepository.list(options);
  const goals: GoalRecord[] = [];
  for (const record of records) {
    const goal = parseGoalRecord(record);
    if (goal) goals.push(goal);
  }
  return goals;
}

/** Goals plus goal records whose data could not be read (never overwritten). */
export async function listGoalsWithInvalid(
  options: GoalListOptions = {},
): Promise<{ goals: GoalRecord[]; invalid: ModuleRecord[] }> {
  const records = await moduleRecordRepository.list(options);
  const goals: GoalRecord[] = [];
  const invalid: ModuleRecord[] = [];
  for (const record of records) {
    if (!isGoalModuleRecord(record)) continue;
    const goal = parseGoalRecord(record);
    if (goal) goals.push(goal);
    else invalid.push(record);
  }
  return { goals, invalid };
}

export async function getGoal(id: string): Promise<GoalRecord | undefined> {
  const record = await moduleRecordRepository.get(id);
  if (!record) return undefined;
  if (!isGoalModuleRecord(record)) return undefined;
  const goal = parseGoalRecord(record);
  if (!goal) {
    throw new UnreadableRecordError(
      `The stored goal "${record.title || id}" cannot be read, so it was left unchanged.`,
    );
  }
  return goal;
}

function goalId(id?: string): string {
  if (id !== undefined) {
    const trimmed = id.trim();
    if (!trimmed || trimmed.length > 120) throw new ValidationError("A goal needs a valid id.");
    return trimmed;
  }
  return `${GOAL_ID_PREFIX}${newRecordId()}`;
}

function buildGoalData(fields: GoalFields, extras: Partial<Pick<GoalData, "milestones" | "notes" | "legacy">> = {}): GoalData {
  const parsed = GoalDataSchema.safeParse({
    description: fields.description,
    category: fields.category,
    priority: fields.priority,
    status: fields.status,
    startDate: fields.startDate,
    targetDate: fields.targetDate,
    progress: fields.progress,
    milestones: extras.milestones ?? [],
    notes: extras.notes ?? [],
    legacy: extras.legacy ?? null,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(
      issue?.message ??
        `That goal is not valid${issue ? `: ${issue.path.join(".") || "goal"} ${issue.message}` : "."}`,
    );
  }
  return parsed.data;
}

export type CreateGoalInput = GoalFields & {
  id?: string;
  milestones?: GoalMilestone[];
  notes?: GoalNote[];
  legacy?: LegacyGoalSnapshot | null;
};

/** Insert a complete goal record (used by the migration for exact timestamps). */
export async function insertGoal(input: {
  id: string;
  title: string;
  data: GoalData;
  createdAt?: string;
  updatedAt?: string;
}): Promise<GoalRecord> {
  const now = new Date().toISOString();
  const title = input.title.trim();
  if (!title || title.length > GOAL_TITLE_MAX) {
    throw new ValidationError(`Title must be 1 to ${GOAL_TITLE_MAX} characters.`);
  }
  const parsed = GoalDataSchema.safeParse(input.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "That goal is not valid.");
  }
  const record = buildModuleRecord(
    {
      module: GOALS_MODULE_ID,
      kind: GOAL_RECORD_KIND,
      title,
      data: parsed.data,
    },
    {
      id: input.id,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
      deletedAt: null,
      archivedAt: null,
      version: 1,
      schemaVersion: 1,
    },
  );
  const saved = await moduleRecordRepository.insert(record);
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be saved.");
  return goal;
}

/** Create a goal from validated fields. A duplicate id is refused, never overwritten. */
export async function createGoal(input: CreateGoalInput): Promise<GoalRecord> {
  const { id: wantedId, milestones, notes, legacy, ...fields } = input;
  const error = validateGoalFields(fields);
  if (error) throw new ValidationError(error);
  const data = buildGoalData(fields, { milestones, notes, legacy });
  const id = goalId(wantedId);
  const existing = await moduleRecordRepository.get(id);
  if (existing !== undefined) throw new ConflictError("A record with that id already exists.", existing);
  const now = new Date().toISOString();
  const record = buildModuleRecord(
    {
      module: GOALS_MODULE_ID,
      kind: GOAL_RECORD_KIND,
      title: fields.title,
      data,
    },
    {
      id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      archivedAt: null,
      version: 1,
      schemaVersion: 1,
    },
  );
  const saved = await moduleRecordRepository.insert(record);
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be saved.");
  return goal;
}

export type ExpectedGoal = GoalRecord | number | undefined;

function expectedOf(expected: ExpectedGoal): GoalRecord | number | undefined {
  return expected;
}

async function requireGoal(id: string): Promise<GoalRecord> {
  const goal = await getGoal(id);
  if (!goal) throw new NotFoundError("That goal no longer exists.");
  return goal;
}

/** Read-modify-write one goal with compare-and-set on the revision read. */
async function mutateGoal(
  id: string,
  mutate: (goal: GoalRecord, now: string) => { title?: string; data: GoalData },
  expected?: ExpectedGoal,
): Promise<GoalRecord> {
  const current = await requireGoal(id);
  const now = new Date().toISOString();
  const next = mutate(current, now);
  const parsed = GoalDataSchema.safeParse(next.data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "That goal is not valid.");
  }
  const title = (next.title ?? current.title).trim();
  if (!title || title.length > GOAL_TITLE_MAX) {
    throw new ValidationError(`Title must be 1 to ${GOAL_TITLE_MAX} characters.`);
  }
  const saved = await updateModuleRecord(
    id,
    { title, data: parsed.data as Record<string, unknown> },
    expectedOf(expected) ?? current,
  );
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be saved.");
  return goal;
}

/** Update a goal's fields; milestones, notes and legacy copy are kept. */
export async function updateGoal(id: string, changes: Partial<GoalFields>, expected?: ExpectedGoal): Promise<GoalRecord> {
  return mutateGoal(
    id,
    (goal) => {
      const merged: GoalFields = {
        title: changes.title !== undefined ? changes.title.trim() : goal.title,
        description: changes.description !== undefined ? changes.description.trim() : goal.data.description,
        category: changes.category ?? goal.data.category,
        priority: changes.priority ?? goal.data.priority,
        status: changes.status ?? goal.data.status,
        startDate: changes.startDate !== undefined ? changes.startDate : goal.data.startDate,
        targetDate: changes.targetDate !== undefined ? changes.targetDate : goal.data.targetDate,
        progress: changes.progress ?? goal.data.progress,
      };
      const error = validateGoalFields(merged);
      if (error) throw new ValidationError(error);
      return {
        title: merged.title,
        data: { ...goal.data, ...merged },
      };
    },
    expected,
  );
}

export async function setGoalStatus(id: string, status: GoalStatus, expected?: ExpectedGoal): Promise<GoalRecord> {
  const parsedStatus = GoalStatusSchema.safeParse(status);
  if (!parsedStatus.success) throw new ValidationError("Choose a valid status.");
  return mutateGoal(id, (goal) => ({ data: { ...goal.data, status: parsedStatus.data } }), expected);
}

export async function setGoalProgress(id: string, progress: number, expected?: ExpectedGoal): Promise<GoalRecord> {
  if (!Number.isInteger(progress) || progress < GOAL_PROGRESS_MIN || progress > GOAL_PROGRESS_MAX) {
    throw new ValidationError("Progress must be a whole number from 0 to 100.");
  }
  return mutateGoal(id, (goal) => ({ data: { ...goal.data, progress } }), expected);
}

// ---- milestones -------------------------------------------------------------

function cleanMilestoneTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) throw new ValidationError("Add a milestone title.");
  if (trimmed.length > GOAL_MILESTONE_TITLE_MAX) {
    throw new ValidationError(`A milestone title must be ${GOAL_MILESTONE_TITLE_MAX} characters or fewer.`);
  }
  return trimmed;
}

export async function addMilestone(goalId: string, title: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  const clean = cleanMilestoneTitle(title);
  return mutateGoal(
    goalId,
    (goal, now) => {
      if (goal.data.milestones.length >= GOAL_MILESTONES_MAX) {
        throw new ValidationError("This goal already has the maximum number of milestones.");
      }
      const milestone: GoalMilestone = {
        id: `ms-${newRecordId()}`,
        title: clean,
        done: false,
        completedAt: null,
        createdAt: now,
      };
      return { data: { ...goal.data, milestones: [...goal.data.milestones, milestone] } };
    },
    expected,
  );
}

export async function renameMilestone(
  goalId: string,
  milestoneId: string,
  title: string,
  expected?: ExpectedGoal,
): Promise<GoalRecord> {
  const clean = cleanMilestoneTitle(title);
  return mutateGoal(
    goalId,
    (goal) => {
      if (!goal.data.milestones.some((milestone) => milestone.id === milestoneId)) {
        throw new NotFoundError("That milestone no longer exists.");
      }
      return {
        data: {
          ...goal.data,
          milestones: goal.data.milestones.map((milestone) =>
            milestone.id === milestoneId ? { ...milestone, title: clean } : milestone,
          ),
        },
      };
    },
    expected,
  );
}

export async function setMilestoneDone(
  goalId: string,
  milestoneId: string,
  done: boolean,
  expected?: ExpectedGoal,
): Promise<GoalRecord> {
  return mutateGoal(
    goalId,
    (goal, now) => {
      if (!goal.data.milestones.some((milestone) => milestone.id === milestoneId)) {
        throw new NotFoundError("That milestone no longer exists.");
      }
      return {
        data: {
          ...goal.data,
          milestones: goal.data.milestones.map((milestone) =>
            milestone.id === milestoneId
              ? {
                  ...milestone,
                  done,
                  completedAt: done ? (milestone.completedAt ?? now) : null,
                }
              : milestone,
          ),
        },
      };
    },
    expected,
  );
}

export async function removeMilestone(goalId: string, milestoneId: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  return mutateGoal(
    goalId,
    (goal) => {
      if (!goal.data.milestones.some((milestone) => milestone.id === milestoneId)) {
        throw new NotFoundError("That milestone no longer exists.");
      }
      return {
        data: {
          ...goal.data,
          milestones: goal.data.milestones.filter((milestone) => milestone.id !== milestoneId),
        },
      };
    },
    expected,
  );
}

// ---- notes ------------------------------------------------------------------

function cleanNoteText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw new ValidationError("Write something first.");
  if (trimmed.length > GOAL_NOTE_MAX) throw new ValidationError(`A note must be ${GOAL_NOTE_MAX} characters or fewer.`);
  return trimmed;
}

export async function addNote(goalId: string, text: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  const clean = cleanNoteText(text);
  return mutateGoal(
    goalId,
    (goal, now) => {
      if (goal.data.notes.length >= GOAL_NOTES_MAX) {
        throw new ValidationError("This goal already has the maximum number of notes.");
      }
      const note: GoalNote = {
        id: `note-${newRecordId()}`,
        text: clean,
        createdAt: now,
        updatedAt: now,
      };
      return { data: { ...goal.data, notes: [...goal.data.notes, note] } };
    },
    expected,
  );
}

export async function updateNote(
  goalId: string,
  noteId: string,
  text: string,
  expected?: ExpectedGoal,
): Promise<GoalRecord> {
  const clean = cleanNoteText(text);
  return mutateGoal(
    goalId,
    (goal, now) => {
      if (!goal.data.notes.some((note) => note.id === noteId)) throw new NotFoundError("That note no longer exists.");
      return {
        data: {
          ...goal.data,
          notes: goal.data.notes.map((note) =>
            note.id === noteId ? { ...note, text: clean, updatedAt: now } : note,
          ),
        },
      };
    },
    expected,
  );
}

export async function removeNote(goalId: string, noteId: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  return mutateGoal(
    goalId,
    (goal) => {
      if (!goal.data.notes.some((note) => note.id === noteId)) throw new NotFoundError("That note no longer exists.");
      return { data: { ...goal.data, notes: goal.data.notes.filter((note) => note.id !== noteId) } };
    },
    expected,
  );
}

// ---- archive, restore, soft delete -----------------------------------------

export async function archiveGoal(id: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  await requireGoal(id);
  const saved = await archiveModuleRecord(id, expectedOf(expected));
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be archived.");
  return goal;
}

export async function restoreGoal(id: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  await requireGoal(id);
  const saved = await restoreModuleRecord(id, expectedOf(expected));
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be restored.");
  return goal;
}

export async function softDeleteGoal(id: string, expected?: ExpectedGoal): Promise<GoalRecord> {
  await requireGoal(id);
  const saved = await softDeleteModuleRecord(id, expectedOf(expected));
  const goal = parseGoalRecord(saved);
  if (!goal) throw new ValidationError("That goal could not be deleted.");
  return goal;
}

// ---- links: goals to tasks, events and other records ------------------------

export const GOAL_LINK_RELATIONS = {
  task: "tracks",
  event: "scheduled",
  goal: "supports",
  record: "related",
} as const;

export type GoalLinkTargetKind = keyof typeof GOAL_LINK_RELATIONS;

export type GoalLinkTarget = {
  kind: GoalLinkTargetKind;
  id: string;
};

export function goalEndpoint(goalId: string): RecordEndpoint {
  return { database: "modules", store: "records", id: goalId };
}

export function targetEndpoint(target: GoalLinkTarget): RecordEndpoint {
  if (target.kind === "task") return { database: "core", store: "tasks", id: target.id };
  if (target.kind === "event") return { database: "core", store: "events", id: target.id };
  return { database: "modules", store: "records", id: target.id };
}

/** Link a goal to a task, event, another goal or a module record. */
export async function linkGoal(
  goalId: string,
  target: GoalLinkTarget,
  relation: string = GOAL_LINK_RELATIONS[target.kind],
): Promise<ModuleLink> {
  const goal = await getGoal(goalId);
  if (!goal) throw new NotFoundError("That goal no longer exists.");
  const link = await createModuleLink({
    relation,
    from: { database: "modules", store: "records", id: goalId },
    to: targetEndpoint(target),
  });
  return link;
}

export async function unlinkGoal(linkId: string): Promise<ModuleLink> {
  return softDeleteModuleLink(linkId);
}

/** Links for one goal, from either side. */
export async function listGoalLinks(goalId: string): Promise<ModuleLink[]> {
  return listLinksFor(goalEndpoint(goalId));
}

/** Every live link that touches one of the given goal records. */
export async function listLinksForGoals(goalIds: Iterable<string>): Promise<ModuleLink[]> {
  const ids = new Set(goalIds);
  if (ids.size === 0) return [];
  const links = await listModuleLinks();
  return links.filter((link) => {
    const fromGoal = link.fromDatabase === "modules" && link.fromStore === "records" && ids.has(link.fromId);
    const toGoal = link.toDatabase === "modules" && link.toStore === "records" && ids.has(link.toId);
    return fromGoal || toGoal;
  });
}

export { endpointExists, getModulesMeta, setModulesMeta, deleteModulesMeta };
