import { isRealDate, timeToMin } from "@/lib/data/time";
import {
  DEFAULT_SETTINGS,
  EventSchema,
  GoalSchema,
  SettingsSchema,
  TaskSchema,
  type CalendarEvent,
  type DomainId,
  type Goal,
  type GoalArea,
  type Priority,
  type Settings,
  type Task,
  type WorkspaceSnapshot,
} from "@/lib/data/types";

export type TaskDraft = {
  title: string;
  notes: string;
  label: string;
  domain: DomainId | "";
  priority: Priority | "";
  durationMin: string;
  dueDate: string;
};

export type EventDraft = {
  title: string;
  notes: string;
  location: string;
  domain: DomainId | "";
  date: string;
  start: string;
  end: string;
};

export type GoalDraft = {
  title: string;
  area: GoalArea | "";
  current: string;
  target: string;
  unit: string;
};

export type ParsedGoal = Omit<Goal, "id" | "sample" | "createdAt" | "updatedAt">;
export type ParsedTask = Omit<Task, "id" | "status" | "sample" | "createdAt" | "updatedAt">;
export type ParsedEvent = Omit<CalendarEvent, "id" | "sample" | "createdAt" | "updatedAt">;

export function emptyTaskDraft(domain: DomainId | "" = "", label = ""): TaskDraft {
  return {
    title: "",
    notes: "",
    label,
    domain,
    priority: "medium",
    durationMin: "",
    dueDate: "",
  };
}

export function taskToDraft(task: Task): TaskDraft {
  return {
    title: task.title,
    notes: task.notes,
    label: task.label,
    domain: task.domain,
    priority: task.priority,
    durationMin: task.durationMin == null ? "" : String(task.durationMin),
    dueDate: task.dueDate ?? "",
  };
}

export function emptyEventDraft(domain: DomainId | "" = "", date = ""): EventDraft {
  return {
    title: "",
    notes: "",
    location: "",
    domain,
    date,
    start: "",
    end: "",
  };
}

export function eventToDraft(event: CalendarEvent): EventDraft {
  return {
    title: event.title,
    notes: event.notes,
    location: event.location,
    domain: event.domain,
    date: event.date,
    start: minutesToInput(event.startMin),
    end: event.endMin >= 1440 ? "23:59" : minutesToInput(event.endMin),
  };
}

function minutesToInput(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function parseTaskDraft(draft: TaskDraft): { ok: true; value: ParsedTask } | { ok: false; error: string } {
  const title = draft.title.trim();
  const notes = draft.notes.trim();
  const label = draft.label.trim();
  if (!title) return { ok: false, error: "Add a title." };
  if (title.length > 140) return { ok: false, error: "Title must be 140 characters or fewer." };
  if (!draft.domain) return { ok: false, error: "Choose an area." };
  if (!draft.priority) return { ok: false, error: "Choose a priority." };
  if (notes.length > 2000) return { ok: false, error: "Notes must be 2,000 characters or fewer." };
  if (label.length > 40) return { ok: false, error: "Label must be 40 characters or fewer." };

  let durationMin: number | null = null;
  const duration = draft.durationMin.trim();
  if (duration) {
    if (!/^\d+$/.test(duration)) return { ok: false, error: "Duration must be a whole number of minutes." };
    durationMin = Number(duration);
    if (durationMin < 5 || durationMin > 480) {
      return { ok: false, error: "Duration must be between 5 and 480 minutes." };
    }
  }

  let dueDate: string | null = null;
  const due = draft.dueDate.trim();
  if (due) {
    if (!isRealDate(due)) return { ok: false, error: "Choose a valid due date." };
    dueDate = due;
  }

  return {
    ok: true,
    value: {
      title,
      notes,
      label,
      domain: draft.domain,
      priority: draft.priority,
      durationMin,
      dueDate,
    },
  };
}

export function parseEventDraft(
  draft: EventDraft,
): { ok: true; value: ParsedEvent } | { ok: false; error: string } {
  const title = draft.title.trim();
  const notes = draft.notes.trim();
  const location = draft.location.trim();
  if (!title) return { ok: false, error: "Add a title." };
  if (title.length > 140) return { ok: false, error: "Title must be 140 characters or fewer." };
  if (!draft.domain) return { ok: false, error: "Choose an area." };
  if (!isRealDate(draft.date)) return { ok: false, error: "Choose a valid date." };
  const startMin = timeToMin(draft.start);
  const endMin = timeToMin(draft.end);
  if (startMin == null || endMin == null) return { ok: false, error: "Choose a start and end time." };
  if (endMin <= startMin) return { ok: false, error: "End time must be after the start time." };
  if (location.length > 80) return { ok: false, error: "Location must be 80 characters or fewer." };
  if (notes.length > 2000) return { ok: false, error: "Notes must be 2,000 characters or fewer." };
  return {
    ok: true,
    value: {
      title,
      notes,
      location,
      domain: draft.domain,
      date: draft.date,
      startMin,
      endMin,
    },
  };
}

export function parseSettings(input: Settings): { ok: true; value: Settings } | { ok: false; error: string } {
  const displayName = input.displayName.trim();
  const note = input.note.trim();
  if (displayName.length > 40) return { ok: false, error: "Name must be 40 characters or fewer." };
  if (note.length > 160) return { ok: false, error: "The note must be 160 characters or fewer." };
  const parsed = SettingsSchema.safeParse({ ...input, displayName, note, focus: input.focus });
  if (!parsed.success) return { ok: false, error: "Those preferences are not valid." };
  return { ok: true, value: parsed.data };
}

export function coerceSettings(input: unknown): Settings {
  const record = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const focusRaw = record.focus && typeof record.focus === "object" ? (record.focus as Record<string, unknown>) : {};
  const duration = focusRaw.durationMin === 15 || focusRaw.durationMin === 25 || focusRaw.durationMin === 50 ? focusRaw.durationMin : 25;
  const remaining = typeof focusRaw.remainingSec === "number" ? Math.round(focusRaw.remainingSec) : duration * 60;
  const candidate = {
    displayName: typeof record.displayName === "string" ? record.displayName.slice(0, 40) : "",
    note: typeof record.note === "string" ? record.note.slice(0, 160) : "",
    theme: record.theme === "light" || record.theme === "dark" || record.theme === "system" ? record.theme : "system",
    weekStartsOn: record.weekStartsOn === 0 ? 0 : 1,
    sidebarCollapsed: record.sidebarCollapsed === true,
    focus: {
      taskId: typeof focusRaw.taskId === "string" && focusRaw.taskId ? focusRaw.taskId : null,
      durationMin: duration,
      remainingSec: Math.min(50 * 60, Math.max(0, remaining)),
      running: focusRaw.running === true && typeof focusRaw.endsAt === "number",
      endsAt: typeof focusRaw.endsAt === "number" ? focusRaw.endsAt : null,
      finished: focusRaw.finished === true,
    },
  };
  const parsed = SettingsSchema.safeParse(candidate);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export function emptyGoalDraft(area: GoalArea | "" = ""): GoalDraft {
  return { title: "", area, current: "0", target: "1", unit: "" };
}

export function goalToDraft(goal: Goal): GoalDraft {
  return {
    title: goal.title,
    area: goal.area,
    current: String(goal.current),
    target: String(goal.target),
    unit: goal.unit,
  };
}

export function parseGoalDraft(draft: GoalDraft): { ok: true; value: ParsedGoal } | { ok: false; error: string } {
  const title = draft.title.trim();
  const unit = draft.unit.trim();
  if (!title) return { ok: false, error: "Add a title." };
  if (title.length > 140) return { ok: false, error: "Title must be 140 characters or fewer." };
  if (!draft.area) return { ok: false, error: "Choose an area." };
  if (!unit) return { ok: false, error: "Add a unit, such as chapters or sessions." };
  if (unit.length > 24) return { ok: false, error: "Unit must be 24 characters or fewer." };
  if (!/^\d+$/.test(draft.current.trim()) || !/^\d+$/.test(draft.target.trim())) {
    return { ok: false, error: "Progress and target must be whole numbers." };
  }
  const current = Number(draft.current.trim());
  const target = Number(draft.target.trim());
  if (target < 1 || target > 10000) return { ok: false, error: "Target must be between 1 and 10,000." };
  if (current < 0 || current > 10000) return { ok: false, error: "Progress must be between 0 and 10,000." };
  return { ok: true, value: { title, area: draft.area, current, target, unit } };
}

export function sanitizeSnapshot(raw: {
  tasks: unknown;
  events: unknown;
  goals?: unknown;
  settings: unknown;
}): WorkspaceSnapshot {
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.flatMap((item) => {
        const parsed = TaskSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  const events = Array.isArray(raw.events)
    ? raw.events.flatMap((item) => {
        const parsed = EventSchema.safeParse(item);
        return parsed.success && parsed.data.endMin > parsed.data.startMin ? [parsed.data] : [];
      })
    : [];
  const settings = coerceSettings(raw.settings);
  const goals = Array.isArray(raw.goals)
    ? raw.goals.flatMap((item) => {
        const parsed = GoalSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  return { tasks, events, goals, settings };
}
