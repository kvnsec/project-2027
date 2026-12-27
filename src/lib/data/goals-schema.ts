/**
 * Goals module: validation, labels, progress rules and views.
 *
 * A goal is a record in the shared modules database (`project-2027-modules`):
 * `module: "goals"`, `kind: "goal"`, with the module record envelope from
 * Stage 3.1 and the goal fields below in `data`. Milestones and notes are
 * embedded in the goal's `data` so a goal is always written with its whole
 * shape in one versioned record.
 */
import { z } from "zod";
import { isRealDate } from "./time.ts";
import {
  GOAL_AREAS,
  GOAL_AREA_LABEL,
  PrioritySchema,
  type Goal,
  type GoalArea,
  type Priority,
} from "./types.ts";
import { TimestampSchema } from "./record-schema.ts";

export const GOALS_MODULE_ID = "goals" as const;
export const GOAL_RECORD_KIND = "goal" as const;
export const GOAL_ID_PREFIX = "goal-";
export const LEGACY_GOAL_ID_PREFIX = "goal-legacy-";

export const GOAL_TITLE_MAX = 140;
export const GOAL_DESCRIPTION_MAX = 4000;
export const GOAL_MILESTONES_MAX = 200;
export const GOAL_NOTES_MAX = 200;
export const GOAL_NOTE_MAX = 4000;
export const GOAL_MILESTONE_TITLE_MAX = 140;
export const GOAL_PROGRESS_MIN = 0;
export const GOAL_PROGRESS_MAX = 100;

// ---- status, priority, category ---------------------------------------------

export const GOAL_STATUSES = ["not_started", "in_progress", "completed", "on_hold"] as const;
export const GoalStatusSchema = z.enum(GOAL_STATUSES);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
  on_hold: "On Hold",
};

export const GOAL_PRIORITIES = ["low", "medium", "high"] as const;
export const GoalPrioritySchema = PrioritySchema;
export type GoalPriority = Priority;

export const GOAL_PRIORITY_LABEL: Record<GoalPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

/** Priority order for sorting: high first. */
export const GOAL_PRIORITY_RANK: Record<GoalPriority, number> = { high: 0, medium: 1, low: 2 };

export const GoalCategorySchema = z.enum(GOAL_AREAS);
export type GoalCategory = GoalArea;
export const GOAL_CATEGORIES = GOAL_AREAS;
export const GOAL_CATEGORY_LABEL: Record<GoalCategory, string> = GOAL_AREA_LABEL;

// ---- dates, milestones, notes ----------------------------------------------

/** A calendar date (`YYYY-MM-DD`) that actually exists. */
export const GoalDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.")
  .refine((value) => isRealDate(value), "Enter a real calendar date.");

export const GoalMilestoneSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(GOAL_MILESTONE_TITLE_MAX),
  done: z.boolean(),
  completedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
});
export type GoalMilestone = z.infer<typeof GoalMilestoneSchema>;

export const GoalNoteSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(GOAL_NOTE_MAX),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type GoalNote = z.infer<typeof GoalNoteSchema>;

/** A frozen copy of the legacy core goal this record was migrated from. */
export const LegacyGoalSnapshotSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(140),
  area: z.enum(GOAL_AREAS),
  current: z.number().int().min(0).max(10000),
  target: z.number().int().min(1).max(10000),
  unit: z.string().min(1).max(24),
  sample: z.boolean(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type LegacyGoalSnapshot = z.infer<typeof LegacyGoalSnapshotSchema>;

// ---- goal data --------------------------------------------------------------

export const GoalDataSchema = z
  .object({
    description: z.string().max(GOAL_DESCRIPTION_MAX),
    category: GoalCategorySchema,
    priority: PrioritySchema,
    status: GoalStatusSchema,
    startDate: GoalDateSchema.nullable(),
    targetDate: GoalDateSchema.nullable(),
    /** Manual progress percentage. Ignored for display while milestones exist. */
    progress: z.number().int().min(GOAL_PROGRESS_MIN).max(GOAL_PROGRESS_MAX),
    milestones: z.array(GoalMilestoneSchema).max(GOAL_MILESTONES_MAX),
    notes: z.array(GoalNoteSchema).max(GOAL_NOTES_MAX),
    legacy: LegacyGoalSnapshotSchema.nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.targetDate && data.targetDate < data.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDate"],
        message: "The target date cannot be before the start date.",
      });
    }
    const milestoneIds = new Set<string>();
    data.milestones.forEach((milestone, index) => {
      if (milestoneIds.has(milestone.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["milestones", index, "id"],
          message: `Milestone id "${milestone.id}" appears more than once.`,
        });
      }
      milestoneIds.add(milestone.id);
    });
    const noteIds = new Set<string>();
    data.notes.forEach((note, index) => {
      if (noteIds.has(note.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["notes", index, "id"],
          message: `Note id "${note.id}" appears more than once.`,
        });
      }
      noteIds.add(note.id);
    });
  });
export type GoalData = z.infer<typeof GoalDataSchema>;

/** The editable fields of a goal (everything except milestones/notes/legacy). */
export type GoalFields = {
  title: string;
  description: string;
  category: GoalCategory;
  priority: GoalPriority;
  status: GoalStatus;
  startDate: string | null;
  targetDate: string | null;
  progress: number;
};

export type GoalDraft = {
  title: string;
  description: string;
  category: GoalCategory | "";
  priority: GoalPriority | "";
  status: GoalStatus;
  startDate: string;
  targetDate: string;
  progress: string;
};

export function emptyGoalDraft(): GoalDraft {
  return {
    title: "",
    description: "",
    category: "",
    priority: "medium",
    status: "not_started",
    startDate: "",
    targetDate: "",
    progress: "0",
  };
}

export function goalToDraft(goal: GoalRecordLike): GoalDraft {
  return {
    title: goal.title,
    description: goal.data.description,
    category: goal.data.category,
    priority: goal.data.priority,
    status: goal.data.status,
    startDate: goal.data.startDate ?? "",
    targetDate: goal.data.targetDate ?? "",
    progress: String(goal.data.progress),
  };
}

export type GoalRecordLike = {
  id: string;
  title: string;
  data: GoalData;
};

export function parseGoalDraft(draft: GoalDraft): { ok: true; value: GoalFields } | { ok: false; error: string } {
  const title = draft.title.trim();
  const description = draft.description.trim();
  if (!title) return { ok: false, error: "Add a title." };
  if (title.length > GOAL_TITLE_MAX) return { ok: false, error: `Title must be ${GOAL_TITLE_MAX} characters or fewer.` };
  if (description.length > GOAL_DESCRIPTION_MAX) {
    return { ok: false, error: `Description must be ${GOAL_DESCRIPTION_MAX} characters or fewer.` };
  }
  if (!draft.category) return { ok: false, error: "Choose a category." };
  const category = GoalCategorySchema.safeParse(draft.category);
  if (!category.success) return { ok: false, error: "Choose a category." };
  const priority = GoalPrioritySchema.safeParse(draft.priority);
  if (!priority.success) return { ok: false, error: "Choose a priority." };
  const status = GoalStatusSchema.safeParse(draft.status);
  if (!status.success) return { ok: false, error: "Choose a status." };

  let startDate: string | null = null;
  const start = draft.startDate.trim();
  if (start) {
    if (!isRealDate(start)) return { ok: false, error: "Choose a valid start date." };
    startDate = start;
  }
  let targetDate: string | null = null;
  const target = draft.targetDate.trim();
  if (target) {
    if (!isRealDate(target)) return { ok: false, error: "Choose a valid target date." };
    targetDate = target;
  }
  if (startDate && targetDate && targetDate < startDate) {
    return { ok: false, error: "The target date cannot be before the start date." };
  }

  const progressText = draft.progress.trim();
  if (!/^\d{1,3}$/.test(progressText)) return { ok: false, error: "Progress must be a whole number from 0 to 100." };
  const progress = Number(progressText);
  if (!Number.isInteger(progress) || progress < GOAL_PROGRESS_MIN || progress > GOAL_PROGRESS_MAX) {
    return { ok: false, error: "Progress must be a whole number from 0 to 100." };
  }

  return {
    ok: true,
    value: {
      title,
      description,
      category: category.data,
      priority: priority.data,
      status: status.data,
      startDate,
      targetDate,
      progress,
    },
  };
}

/** Validate already-typed goal fields (used by the repository before a write). */
export function validateGoalFields(fields: GoalFields): string | null {
  const parsed = parseGoalDraft({
    title: fields.title,
    description: fields.description,
    category: fields.category,
    priority: fields.priority,
    status: fields.status,
    startDate: fields.startDate ?? "",
    targetDate: fields.targetDate ?? "",
    progress: String(fields.progress),
  });
  return parsed.ok ? null : parsed.error;
}

// ---- progress ---------------------------------------------------------------

/** Progress derived from milestones when there are any, else the manual value. */
export function effectiveGoalProgress(data: Pick<GoalData, "progress" | "milestones">): number {
  if (data.milestones.length > 0) {
    const done = data.milestones.filter((milestone) => milestone.done).length;
    return Math.round((done / data.milestones.length) * GOAL_PROGRESS_MAX);
  }
  return clampProgress(data.progress);
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(GOAL_PROGRESS_MIN, Math.min(GOAL_PROGRESS_MAX, Math.round(value)));
}

export function milestoneCounts(data: Pick<GoalData, "milestones">): { done: number; total: number } {
  return {
    done: data.milestones.filter((milestone) => milestone.done).length,
    total: data.milestones.length,
  };
}

// ---- views, filtering, sorting, statistics ----------------------------------

export type GoalView = "active" | "completed" | "archived";
export type GoalSort = "updated" | "created" | "title" | "progress" | "target-date" | "priority";

export const GOAL_VIEWS: GoalView[] = ["active", "completed", "archived"];
export const GOAL_VIEW_LABEL: Record<GoalView, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

export const GOAL_SORTS: GoalSort[] = ["updated", "created", "title", "progress", "target-date", "priority"];
export const GOAL_SORT_LABEL: Record<GoalSort, string> = {
  updated: "Recently updated",
  created: "Newest",
  title: "Title A–Z",
  progress: "Progress",
  "target-date": "Target date",
  priority: "Priority",
};

export type GoalFilters = {
  view: GoalView;
  search: string;
  category: GoalCategory | "";
  priority: GoalPriority | "";
  status: GoalStatus | "";
  sort: GoalSort;
};

export const DEFAULT_GOAL_FILTERS: GoalFilters = {
  view: "active",
  search: "",
  category: "",
  priority: "",
  status: "",
  sort: "updated",
};

export type GoalListItem = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
  data: GoalData;
};

export function goalInView(goal: GoalListItem, view: GoalView): boolean {
  if (goal.deletedAt != null) return false;
  if (view === "archived") return goal.archivedAt != null;
  if (goal.archivedAt != null) return false;
  if (view === "completed") return goal.data.status === "completed";
  return goal.data.status !== "completed";
}

function matchesSearch(goal: GoalListItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const terms = needle.split(/\s+/);
  const haystack = [
    goal.title,
    goal.data.description,
    GOAL_CATEGORY_LABEL[goal.data.category],
    GOAL_STATUS_LABEL[goal.data.status],
    GOAL_PRIORITY_LABEL[goal.data.priority],
    ...goal.data.milestones.map((milestone) => milestone.title),
    ...goal.data.notes.map((note) => note.text),
  ]
    .join(" ")
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function filterAndSortGoals<T extends GoalListItem>(goals: T[], filters: GoalFilters): T[] {
  const filtered = goals.filter((goal) => {
    if (!goalInView(goal, filters.view)) return false;
    if (filters.category && goal.data.category !== filters.category) return false;
    if (filters.priority && goal.data.priority !== filters.priority) return false;
    if (filters.status && goal.data.status !== filters.status) return false;
    return matchesSearch(goal, filters.search);
  });
  return sortGoals(filtered, filters.sort);
}

export function sortGoals<T extends GoalListItem>(goals: T[], sort: GoalSort): T[] {
  const list = [...goals];
  switch (sort) {
    case "title":
      list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id));
      break;
    case "created":
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
      break;
    case "progress":
      list.sort(
        (a, b) =>
          effectiveGoalProgress(b.data) - effectiveGoalProgress(a.data) ||
          a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
      );
      break;
    case "target-date":
      list.sort((a, b) => {
        const ta = a.data.targetDate ?? "";
        const tb = b.data.targetDate ?? "";
        if (ta === tb) return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
        if (!ta) return 1;
        if (!tb) return -1;
        return ta.localeCompare(tb);
      });
      break;
    case "priority":
      list.sort(
        (a, b) =>
          GOAL_PRIORITY_RANK[a.data.priority] - GOAL_PRIORITY_RANK[b.data.priority] ||
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
      );
      break;
    case "updated":
    default:
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
      break;
  }
  return list;
}

export type GoalSummary = {
  active: number;
  completed: number;
  archived: number;
  total: number;
  byStatus: Record<GoalStatus, number>;
  averageProgress: number;
  milestonesDone: number;
  milestonesTotal: number;
  overdue: number;
};

/** Counts and averages across live (non-deleted) goals. */
export function summarizeGoals(goals: GoalListItem[], today: string): GoalSummary {
  const byStatus: Record<GoalStatus, number> = { not_started: 0, in_progress: 0, completed: 0, on_hold: 0 };
  let active = 0;
  let completed = 0;
  let archived = 0;
  let progressTotal = 0;
  let milestonesDone = 0;
  let milestonesTotal = 0;
  let overdue = 0;
  for (const goal of goals) {
    if (goal.deletedAt != null) continue;
    if (goal.archivedAt != null) archived += 1;
    byStatus[goal.data.status] += 1;
    const counts = milestoneCounts(goal.data);
    milestonesDone += counts.done;
    milestonesTotal += counts.total;
    if (goal.archivedAt != null) continue;
    if (goal.data.status === "completed") {
      completed += 1;
      continue;
    }
    active += 1;
    progressTotal += effectiveGoalProgress(goal.data);
    if (goal.data.targetDate && goal.data.targetDate < today) overdue += 1;
  }
  return {
    active,
    completed,
    archived,
    total: active + completed + archived,
    byStatus,
    averageProgress: active > 0 ? Math.round(progressTotal / active) : 0,
    milestonesDone,
    milestonesTotal,
    overdue,
  };
}

/** Whether a goal is past its target date and still open. */
export function isGoalOverdue(goal: GoalListItem, today: string): boolean {
  return (
    goal.deletedAt == null &&
    goal.archivedAt == null &&
    goal.data.status !== "completed" &&
    goal.data.targetDate != null &&
    goal.data.targetDate < today
  );
}

// ---- legacy goal copies -----------------------------------------------------

/** Deterministic record id for the copy of a legacy core goal. */
export function legacyGoalRecordId(legacyId: string): string {
  return `${LEGACY_GOAL_ID_PREFIX}${legacyId}`;
}

/** Status a copied legacy goal starts with, from its count. */
export function legacyGoalStatus(legacy: Pick<Goal, "current" | "target">): GoalStatus {
  if (legacy.current >= legacy.target) return "completed";
  if (legacy.current > 0) return "in_progress";
  return "not_started";
}

/**
 * Pure legacy → goal data mapping. The original legacy record is copied into
 * `legacy` unchanged and its count becomes the starting manual progress.
 */
export function legacyGoalToData(legacy: Goal): GoalData {
  const snapshot: LegacyGoalSnapshot = {
    id: legacy.id,
    title: legacy.title,
    area: legacy.area,
    current: legacy.current,
    target: legacy.target,
    unit: legacy.unit,
    sample: legacy.sample,
    createdAt: legacy.createdAt,
    updatedAt: legacy.updatedAt,
  };
  return {
    description: "",
    category: legacy.area,
    priority: "medium",
    status: legacyGoalStatus(legacy),
    startDate: null,
    targetDate: null,
    progress: clampProgress((legacy.current / legacy.target) * 100),
    milestones: [],
    notes: [],
    legacy: snapshot,
  };
}
