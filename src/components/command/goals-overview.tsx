import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GoalForm } from "@/components/goals/goal-form";
import { Modal } from "@/components/ui/modal";
import { ProgressBar, StatusChip } from "@/components/goals/goal-badges";
import {
  DEFAULT_GOAL_FILTERS,
  effectiveGoalProgress,
  emptyGoalDraft,
  filterAndSortGoals,
  summarizeGoals,
} from "@/lib/data/goals-schema";
import { useGoals } from "@/lib/data/goals-store";
import { todayISO } from "@/lib/data/time";

export function GoalsOverview({ createSignal = 0 }: { createSignal?: number }) {
  const status = useGoals((state) => state.status);
  const goals = useGoals((state) => state.goals);
  const [creating, setCreating] = useState(false);
  const today = todayISO();

  useEffect(() => {
    const state = useGoals.getState();
    if (state.status === "idle" || state.status === "error") void state.hydrate();
    else if (state.status === "ready") void state.refresh();
  }, []);

  useEffect(() => {
    if (createSignal === 0) return;
    setCreating(true);
  }, [createSignal]);

  const summary = useMemo(() => summarizeGoals(goals, today), [goals, today]);
  const top = useMemo(
    () => filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, view: "active", sort: "priority" }).slice(0, 3),
    [goals],
  );
  const loading = status === "idle" || status === "loading";

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="goals-overview-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="goals-overview-heading" className="text-base font-semibold tracking-tight text-fg">
          Goals
        </h2>
        <Link
          to="/goals"
          className="-my-3 inline-flex h-11 items-center text-sm font-medium text-fg underline decoration-line underline-offset-4"
        >
          Manage
        </Link>
      </div>

      {loading ? (
        <div className="grid gap-3" aria-busy="true" aria-live="polite">
          <div className="h-14 animate-pulse rounded-2xl bg-subtle" />
          <div className="h-14 animate-pulse rounded-2xl bg-subtle" />
          <p className="text-sm text-muted">Loading goals…</p>
        </div>
      ) : status === "error" ? (
        <p className="text-sm text-danger">Goals could not be read on this device.</p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {summary.active} active · {summary.completed} completed · {summary.averageProgress}% average progress
          </p>
          {top.length === 0 ? (
            <p className="mt-4 text-sm text-faint">No active goals yet. Create one to see it here.</p>
          ) : (
            <ul className="mt-3 grid gap-3">
              {top.map((goal) => {
                const progress = effectiveGoalProgress(goal.data);
                return (
                  <li key={goal.id} className="min-w-0">
                    <Link to="/goals" className="block min-w-0 rounded-lg">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 truncate text-sm text-fg">{goal.title}</p>
                        <p className="shrink-0 text-xs font-medium tabular-nums text-muted">{progress}%</p>
                      </div>
                      <ProgressBar value={progress} className="mt-1.5" label={`${progress}% of ${goal.title}`} />
                      <div className="mt-1.5 flex items-center gap-2">
                        <StatusChip status={goal.data.status} />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title="Create goal"
        description="Stored on this device. You can add milestones and notes after creating it."
      >
        <GoalForm key="create-goal-command" initial={emptyGoalDraft()} submitLabel="Create goal" onDone={() => setCreating(false)} />
      </Modal>
    </section>
  );
}
