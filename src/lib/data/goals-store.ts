/**
 * Goals store: the Goals module's view of the shared modules database.
 *
 * Components read goals from here; every write goes through the goals
 * repository, which validates and checks the record's revision inside the
 * write transaction. A stale tab gets a conflict message and the latest record
 * is reloaded instead of overwriting the newer one. Other tabs are told to
 * refresh through a BroadcastChannel, and a workspace change (a backup import
 * or restore) triggers the legacy copy migration again before reloading.
 */
import { create } from "zustand";
import { ConflictError, errorMessage } from "@/lib/data/errors";
import type { ModuleLink } from "@/lib/data/record-schema";
import {
  addMilestone as repoAddMilestone,
  addNote as repoAddNote,
  archiveGoal as repoArchiveGoal,
  createGoal as repoCreateGoal,
  linkGoal as repoLinkGoal,
  listGoalsWithInvalid,
  listLinksForGoals,
  removeMilestone as repoRemoveMilestone,
  removeNote as repoRemoveNote,
  renameMilestone as repoRenameMilestone,
  restoreGoal as repoRestoreGoal,
  setGoalProgress as repoSetGoalProgress,
  setGoalStatus as repoSetGoalStatus,
  setMilestoneDone as repoSetMilestoneDone,
  softDeleteGoal as repoSoftDeleteGoal,
  unlinkGoal as repoUnlinkGoal,
  updateGoal as repoUpdateGoal,
  updateNote as repoUpdateNote,
  type GoalLinkTarget,
  type GoalRecord,
} from "@/lib/data/goals-repository";
import { migrateLegacyGoals, type GoalMigrationSummary } from "@/lib/data/goals-migrate";
import { parseGoalDraft, type GoalDraft, type GoalStatus } from "@/lib/data/goals-schema";

export type GoalActionResult = { ok: true; goal: GoalRecord } | { ok: false; error: string };
export type GoalLinkActionResult = { ok: true; link: ModuleLink } | { ok: false; error: string };

type GoalsState = {
  status: "idle" | "loading" | "ready" | "error";
  loadError: string | null;
  goals: GoalRecord[];
  links: ModuleLink[];
  invalidCount: number;
  migration: GoalMigrationSummary | null;
  hydrate: () => Promise<void>;
  refresh: (options?: { migrate?: boolean }) => Promise<void>;
  createGoal: (draft: GoalDraft) => Promise<GoalActionResult>;
  updateGoal: (id: string, draft: GoalDraft) => Promise<GoalActionResult>;
  setStatus: (id: string, status: GoalStatus) => Promise<GoalActionResult>;
  setProgress: (id: string, progress: number) => Promise<GoalActionResult>;
  archiveGoal: (id: string) => Promise<GoalActionResult>;
  restoreGoal: (id: string) => Promise<GoalActionResult>;
  deleteGoal: (id: string) => Promise<GoalActionResult>;
  addMilestone: (goalId: string, title: string) => Promise<GoalActionResult>;
  toggleMilestone: (goalId: string, milestoneId: string) => Promise<GoalActionResult>;
  renameMilestone: (goalId: string, milestoneId: string, title: string) => Promise<GoalActionResult>;
  removeMilestone: (goalId: string, milestoneId: string) => Promise<GoalActionResult>;
  addNote: (goalId: string, text: string) => Promise<GoalActionResult>;
  updateNote: (goalId: string, noteId: string, text: string) => Promise<GoalActionResult>;
  removeNote: (goalId: string, noteId: string) => Promise<GoalActionResult>;
  linkGoal: (goalId: string, target: GoalLinkTarget) => Promise<GoalLinkActionResult>;
  unlinkGoal: (linkId: string) => Promise<GoalLinkActionResult>;
};

const CONFLICT_MESSAGE = "This goal changed in another tab. The latest version is shown — try again.";

const goalsChannel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("project-2027-goals");
const workspaceChannel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("project-2027");

function upsert(goals: GoalRecord[], next: GoalRecord): GoalRecord[] {
  const index = goals.findIndex((goal) => goal.id === next.id);
  if (index === -1) return next.deletedAt != null ? goals : [...goals, next];
  if (next.deletedAt != null) return goals.filter((goal) => goal.id !== next.id);
  const copy = [...goals];
  copy[index] = next;
  return copy;
}

let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export const useGoals = create<GoalsState>((set, get) => {
  async function loadLinks(goals: GoalRecord[]): Promise<ModuleLink[]> {
    return listLinksForGoals(goals.map((goal) => goal.id));
  }

  async function load(migrate: boolean, showLoading: boolean): Promise<void> {
    if (showLoading) set({ status: "loading", loadError: null });
    try {
      const migration = migrate ? await migrateLegacyGoals() : null;
      const { goals, invalid } = await listGoalsWithInvalid({ includeArchived: true });
      const links = await loadLinks(goals);
      set((state) => ({
        status: "ready",
        loadError: null,
        goals,
        links,
        invalidCount: invalid.length,
        migration: migration ?? state.migration,
      }));
    } catch (error) {
      set({ status: "error", loadError: errorMessage(error, "Could not open your goals.") });
    }
  }

  function current(id: string): GoalRecord | undefined {
    return get().goals.find((goal) => goal.id === id);
  }

  async function mutate(id: string, run: (expected: GoalRecord) => Promise<GoalRecord>): Promise<GoalActionResult> {
    const expected = current(id);
    if (!expected) return { ok: false, error: "That goal is no longer on this device." };
    try {
      const goal = await run(expected);
      set((state) => ({ goals: upsert(state.goals, goal), status: "ready", loadError: null }));
      goalsChannel?.postMessage("changed");
      return { ok: true, goal };
    } catch (error) {
      if (error instanceof ConflictError) {
        await load(false, false);
        return { ok: false, error: CONFLICT_MESSAGE };
      }
      return { ok: false, error: errorMessage(error, "Could not save the goal.") };
    }
  }

  return {
    status: "idle",
    loadError: null,
    goals: [],
    links: [],
    invalidCount: 0,
    migration: null,

    hydrate: () =>
      enqueue(async () => {
        if (get().status === "ready" || get().status === "loading") return;
        await load(true, true);
      }),

    refresh: (options = {}) =>
      enqueue(async () => {
        await load(options.migrate === true, false);
      }),

    createGoal: (draft) =>
      enqueue(async () => {
        const parsed = parseGoalDraft(draft);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        try {
          const goal = await repoCreateGoal(parsed.value);
          set((state) => ({ goals: upsert(state.goals, goal), status: "ready", loadError: null }));
          goalsChannel?.postMessage("changed");
          return { ok: true, goal };
        } catch (error) {
          return { ok: false, error: errorMessage(error, "Could not create the goal.") };
        }
      }),

    updateGoal: (id, draft) =>
      enqueue(async () => {
        const parsed = parseGoalDraft(draft);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        return mutate(id, (expected) => repoUpdateGoal(id, parsed.value, expected));
      }),

    setStatus: (id, status) => enqueue(() => mutate(id, (expected) => repoSetGoalStatus(id, status, expected))),

    setProgress: (id, progress) =>
      enqueue(() => mutate(id, (expected) => repoSetGoalProgress(id, progress, expected))),

    archiveGoal: (id) => enqueue(() => mutate(id, (expected) => repoArchiveGoal(id, expected))),

    restoreGoal: (id) => enqueue(() => mutate(id, (expected) => repoRestoreGoal(id, expected))),

    deleteGoal: (id) =>
      enqueue(async () => {
        const result = await mutate(id, (expected) => repoSoftDeleteGoal(id, expected));
        if (result.ok) set((state) => ({ goals: state.goals.filter((goal) => goal.id !== id) }));
        return result;
      }),

    addMilestone: (goalId, title) =>
      enqueue(() => mutate(goalId, (expected) => repoAddMilestone(goalId, title, expected))),

    toggleMilestone: (goalId, milestoneId) =>
      enqueue(() =>
        mutate(goalId, (expected) => {
          const milestone = expected.data.milestones.find((item) => item.id === milestoneId);
          if (!milestone) return Promise.reject(new Error("That milestone no longer exists."));
          return repoSetMilestoneDone(goalId, milestoneId, !milestone.done, expected);
        }),
      ),

    renameMilestone: (goalId, milestoneId, title) =>
      enqueue(() => mutate(goalId, (expected) => repoRenameMilestone(goalId, milestoneId, title, expected))),

    removeMilestone: (goalId, milestoneId) =>
      enqueue(() => mutate(goalId, (expected) => repoRemoveMilestone(goalId, milestoneId, expected))),

    addNote: (goalId, text) => enqueue(() => mutate(goalId, (expected) => repoAddNote(goalId, text, expected))),

    updateNote: (goalId, noteId, text) =>
      enqueue(() => mutate(goalId, (expected) => repoUpdateNote(goalId, noteId, text, expected))),

    removeNote: (goalId, noteId) =>
      enqueue(() => mutate(goalId, (expected) => repoRemoveNote(goalId, noteId, expected))),

    linkGoal: (goalId, target) =>
      enqueue(async () => {
        const expected = current(goalId);
        if (!expected) return { ok: false, error: "That goal is no longer on this device." };
        try {
          const link = await repoLinkGoal(goalId, target);
          const links = await loadLinks(get().goals);
          set({ links });
          goalsChannel?.postMessage("changed");
          return { ok: true, link };
        } catch (error) {
          return { ok: false, error: errorMessage(error, "Could not link that record.") };
        }
      }),

    unlinkGoal: (linkId) =>
      enqueue(async () => {
        try {
          const link = await repoUnlinkGoal(linkId);
          set((state) => ({ links: state.links.filter((item) => item.id !== linkId) }));
          goalsChannel?.postMessage("changed");
          return { ok: true, link };
        } catch (error) {
          return { ok: false, error: errorMessage(error, "Could not remove that link.") };
        }
      }),
  };
});

goalsChannel?.addEventListener("message", () => {
  if (useGoals.getState().status !== "ready") return;
  void useGoals.getState().refresh();
});

workspaceChannel?.addEventListener("message", () => {
  if (useGoals.getState().status !== "ready") return;
  void useGoals.getState().refresh({ migrate: true });
});
