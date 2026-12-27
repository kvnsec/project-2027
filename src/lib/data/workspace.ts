import { create } from "zustand";
import { channel, persist, loadOrSeed, rawBackup, snapshotBeforeReplace, snapshotsAvailable } from "@/lib/data/idb";
import { buildSeed } from "@/lib/data/seed";
import { applyTheme } from "@/lib/data/theme";
import { BACKUP_APP, DEFAULT_SETTINGS, type CalendarEvent, type Goal, type Settings, type Task, type TaskStatus } from "@/lib/data/types";
import {
  parseEventDraft,
  parseGoalDraft,
  parseSettings,
  parseTaskDraft,
  sanitizeSnapshot,
  type EventDraft,
  type GoalDraft,
  type TaskDraft,
} from "@/lib/data/validate";
import { countsFromRaw, exportBackup, parseBackup, type BackupCounts, type ParsedBackup } from "@/lib/data/backup";
import {
  applyImport,
  recoverInterruptedImport,
  restoreRawBackup,
  restoreSnapshot as restoreSnapshotFlow,
  type ImportMode,
} from "@/lib/data/import-flow";
import type { SnapshotName } from "@/lib/data/safety";

type LegacyImport = {
  tasks: Task[];
  events: CalendarEvent[];
  goals: Goal[] | null;
  settings: Settings;
};

type WorkspaceState = {
  status: "loading" | "ready" | "error";
  loadError: string | null;
  saveError: string | null;
  snapshotsAvailable: boolean;
  recoveryNotice: string | null;
  tasks: Task[];
  events: CalendarEvent[];
  goals: Goal[];
  settings: Settings;
  hydrate: () => Promise<void>;
  dismissSaveError: () => void;
  saveSettings: (patch: Partial<Settings>) => Promise<string | null>;
  addTask: (draft: TaskDraft) => Promise<string | null>;
  updateTask: (id: string, draft: TaskDraft) => Promise<string | null>;
  setTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  addEvent: (draft: EventDraft) => Promise<string | null>;
  updateEvent: (id: string, draft: EventDraft) => Promise<string | null>;
  deleteEvent: (id: string) => Promise<void>;
  addGoal: (draft: GoalDraft) => Promise<string | null>;
  updateGoal: (id: string, draft: GoalDraft) => Promise<string | null>;
  setGoalCurrent: (id: string, current: number) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  removeSample: () => Promise<void>;
  eraseRecords: () => Promise<void>;
  restoreSample: () => Promise<void>;
  importSnapshot: (incoming: LegacyImport) => Promise<string | null>;
  applyBackup: (parsed: ParsedBackup, mode: ImportMode) => Promise<string | null>;
  restoreSnapshot: (name: SnapshotName) => Promise<string | null>;
  restoreRaw: (text: string) => Promise<string | null>;
  currentCounts: () => Promise<BackupCounts>;
  dismissRecoveryNotice: () => void;
  exportJson: () => Promise<string>;
};

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function message(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Could not save the workspace.";
}

function snapshotOf(state: WorkspaceState) {
  return { tasks: state.tasks, events: state.events, goals: state.goals, settings: state.settings };
}

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  status: "loading",
  loadError: null,
  saveError: null,
  snapshotsAvailable: true,
  recoveryNotice: null,
  tasks: [],
  events: [],
  goals: [],
  settings: DEFAULT_SETTINGS,

  dismissSaveError: () => set({ saveError: null }),
  dismissRecoveryNotice: () => set({ recoveryNotice: null }),

  hydrate: () =>
    enqueue(async () => {
      if (get().status === "ready") return;
      set({ status: "loading", loadError: null });
      // Finish or undo an import a closed tab left half-way before reading data.
      const recoveryNotice = await recoverInterruptedImport().catch(() => null);
      try {
        const snapshot = sanitizeSnapshot(await loadOrSeed());
        applyTheme(snapshot.settings.theme);
        set({
          tasks: snapshot.tasks,
          events: snapshot.events,
          goals: snapshot.goals,
          settings: snapshot.settings,
          status: "ready",
          loadError: null,
          snapshotsAvailable,
          recoveryNotice,
        });
      } catch (error) {
        set({ status: "error", loadError: message(error) });
      }
    }),

  saveSettings: (patch) =>
    enqueue(async () => {
      const parsed = parseSettings({ ...get().settings, ...patch });
      if (!parsed.ok) return parsed.error;
      const next = { ...snapshotOf(get()), settings: parsed.value };
      try {
        await persist(next);
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      applyTheme(parsed.value.theme);
      set({ settings: parsed.value, saveError: null });
      return null;
    }),

  addTask: (draft) =>
    enqueue(async () => {
      const parsed = parseTaskDraft(draft);
      if (!parsed.ok) return parsed.error;
      const now = new Date().toISOString();
      const task: Task = {
        id: crypto.randomUUID(),
        ...parsed.value,
        status: "open",
        sample: false,
        createdAt: now,
        updatedAt: now,
      };
      const next = { ...snapshotOf(get()), tasks: [task, ...get().tasks] };
      try {
        await persist(next);
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ tasks: next.tasks, saveError: null });
      return null;
    }),

  updateTask: (id, draft) =>
    enqueue(async () => {
      const current = get().tasks.find((task) => task.id === id);
      if (!current) return "That task is no longer on this device.";
      const parsed = parseTaskDraft(draft);
      if (!parsed.ok) return parsed.error;
      const tasks = get().tasks.map((task) =>
        task.id === id ? { ...task, ...parsed.value, updatedAt: new Date().toISOString() } : task,
      );
      const next = { ...snapshotOf(get()), tasks };
      try {
        await persist(next);
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ tasks, saveError: null });
      return null;
    }),

  setTaskStatus: (id, status) =>
    enqueue(async () => {
      const tasks = get().tasks.map((task) =>
        task.id === id ? { ...task, status, updatedAt: new Date().toISOString() } : task,
      );
      try {
        await persist({ ...snapshotOf(get()), tasks });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ tasks, saveError: null });
    }),

  deleteTask: (id) =>
    enqueue(async () => {
      const tasks = get().tasks.filter((task) => task.id !== id);
      const settings =
        get().settings.focus.taskId === id
          ? { ...get().settings, focus: { ...get().settings.focus, taskId: null } }
          : get().settings;
      try {
        await persist({ ...snapshotOf(get()), tasks, settings });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ tasks, settings, saveError: null });
    }),

  addEvent: (draft) =>
    enqueue(async () => {
      const parsed = parseEventDraft(draft);
      if (!parsed.ok) return parsed.error;
      const now = new Date().toISOString();
      const event: CalendarEvent = {
        id: crypto.randomUUID(),
        ...parsed.value,
        sample: false,
        createdAt: now,
        updatedAt: now,
      };
      const events = [...get().events, event];
      try {
        await persist({ ...snapshotOf(get()), events });
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ events, saveError: null });
      return null;
    }),

  updateEvent: (id, draft) =>
    enqueue(async () => {
      const current = get().events.find((event) => event.id === id);
      if (!current) return "That event is no longer on this device.";
      const parsed = parseEventDraft(draft);
      if (!parsed.ok) return parsed.error;
      const events = get().events.map((event) =>
        event.id === id ? { ...event, ...parsed.value, updatedAt: new Date().toISOString() } : event,
      );
      try {
        await persist({ ...snapshotOf(get()), events });
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ events, saveError: null });
      return null;
    }),

  deleteEvent: (id) =>
    enqueue(async () => {
      const events = get().events.filter((event) => event.id !== id);
      try {
        await persist({ ...snapshotOf(get()), events });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ events, saveError: null });
    }),

  addGoal: (draft) =>
    enqueue(async () => {
      const parsed = parseGoalDraft(draft);
      if (!parsed.ok) return parsed.error;
      const now = new Date().toISOString();
      const goal: Goal = {
        id: crypto.randomUUID(),
        ...parsed.value,
        sample: false,
        createdAt: now,
        updatedAt: now,
      };
      const goals = [goal, ...get().goals];
      try {
        await persist({ ...snapshotOf(get()), goals });
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ goals, saveError: null });
      return null;
    }),

  updateGoal: (id, draft) =>
    enqueue(async () => {
      const current = get().goals.find((goal) => goal.id === id);
      if (!current) return "That goal is no longer on this device.";
      const parsed = parseGoalDraft(draft);
      if (!parsed.ok) return parsed.error;
      const goals = get().goals.map((goal) =>
        goal.id === id ? { ...goal, ...parsed.value, updatedAt: new Date().toISOString() } : goal,
      );
      try {
        await persist({ ...snapshotOf(get()), goals });
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      set({ goals, saveError: null });
      return null;
    }),

  setGoalCurrent: (id, current) =>
    enqueue(async () => {
      const next = Math.max(0, Math.min(10000, Math.round(current)));
      const goals = get().goals.map((goal) =>
        goal.id === id ? { ...goal, current: next, updatedAt: new Date().toISOString() } : goal,
      );
      try {
        await persist({ ...snapshotOf(get()), goals });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ goals, saveError: null });
    }),

  deleteGoal: (id) =>
    enqueue(async () => {
      const goals = get().goals.filter((goal) => goal.id !== id);
      try {
        await persist({ ...snapshotOf(get()), goals });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ goals, saveError: null });
    }),

  removeSample: () =>
    enqueue(async () => {
      try {
        await snapshotBeforeReplace();
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      const tasks = get().tasks.filter((task) => !task.sample);
      const events = get().events.filter((event) => !event.sample);
      const goals = get().goals.filter((goal) => !goal.sample);
      try {
        await persist({ ...snapshotOf(get()), tasks, events, goals });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ tasks, events, goals, saveError: null });
    }),

  eraseRecords: () =>
    enqueue(async () => {
      try {
        await snapshotBeforeReplace();
        await persist({ ...snapshotOf(get()), tasks: [], events: [] });
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ tasks: [], events: [], saveError: null });
    }),

  restoreSample: () =>
    enqueue(async () => {
      try {
        await snapshotBeforeReplace();
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      const sample = buildSeed(get().settings);
      // Existing goals are kept; sample goals are only added when there are none.
      const seeded = { ...sample, goals: get().goals.length ? get().goals : sample.goals };
      try {
        await persist(seeded);
      } catch (error) {
        set({ saveError: message(error) });
        return;
      }
      set({ tasks: seeded.tasks, events: seeded.events, goals: seeded.goals, saveError: null });
    }),

  importSnapshot: (incoming) =>
    enqueue(async () => {
      const document = {
        app: BACKUP_APP,
        version: incoming.goals ? 2 : 1,
        tasks: incoming.tasks,
        events: incoming.events,
        settings: incoming.settings,
        ...(incoming.goals ? { goals: incoming.goals } : {}),
      };
      const parsed = parseBackup(JSON.stringify(document));
      if (!parsed.ok) {
        set({ saveError: parsed.error });
        return parsed.error;
      }
      return applyAndReload(parsed.parsed, "replace");
    }),

  applyBackup: (parsed, mode) => enqueue(() => applyAndReload(parsed, mode)),

  restoreSnapshot: (name) =>
    enqueue(async () => {
      try {
        await restoreSnapshotFlow(name);
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      return reloadAfterImport();
    }),

  restoreRaw: (text) =>
    enqueue(async () => {
      try {
        await restoreRawBackup(text);
      } catch (error) {
        const text = message(error);
        set({ saveError: text });
        return text;
      }
      return reloadAfterImport();
    }),

  currentCounts: async () => countsFromRaw(await rawBackup()),

  exportJson: () => exportBackup(),

}));

/** After an import or restore: read storage again and tell other tabs to reload. */
async function reloadAfterImport(): Promise<string | null> {
  try {
    const next = sanitizeSnapshot(await loadOrSeed());
    applyTheme(next.settings.theme);
    useWorkspace.setState({ ...next, status: "ready", saveError: null, snapshotsAvailable });
    channel?.postMessage("changed");
    return null;
  } catch (error) {
    const text = message(error);
    useWorkspace.setState({ saveError: text });
    return text;
  }
}

async function applyAndReload(parsed: ParsedBackup, mode: ImportMode): Promise<string | null> {
  try {
    await applyImport(parsed, mode);
  } catch (error) {
    const text = message(error);
    useWorkspace.setState({ saveError: text });
    return text;
  }
  return reloadAfterImport();
}

// Another tab saved: reload so this one is not showing old records.
channel?.addEventListener("message", () => {
  void enqueue(async () => {
    if (useWorkspace.getState().status !== "ready") return;
    const next = await loadOrSeed();
    applyTheme(next.settings.theme);
    useWorkspace.setState({ ...next, snapshotsAvailable });
  });
});

