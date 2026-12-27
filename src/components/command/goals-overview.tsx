import { goalDraftFor } from "@/lib/data/drafts";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GoalForm } from "@/components/goals/goal-form";
import { Modal } from "@/components/ui/modal";
import { GOAL_AREA_LABEL, GOAL_AREAS, type Goal } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";

export function GoalsOverview({ createSignal = 0 }: { createSignal?: number }) {
  const goals = useWorkspace((state) => state.goals);
  const setGoalCurrent = useWorkspace((state) => state.setGoalCurrent);
  const [creating, setCreating] = useState(false);
  const seen = useRef(createSignal);

  useEffect(() => {
    if (createSignal === seen.current) return;
    seen.current = createSignal;
    setCreating(true);
  }, [createSignal]);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="goals-overview-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="goals-overview-heading" className="text-base font-semibold tracking-tight text-fg">
          Goals
        </h2>
        <Link to="/goals" className="-my-3 inline-flex h-11 items-center text-sm font-medium text-fg underline decoration-line underline-offset-4">
          Manage
        </Link>
      </div>
      <ul className="grid gap-3">
        {GOAL_AREAS.map((area) => {
          const items = goals.filter((goal) => goal.area === area);
          const goal = pickGoal(items);
          const ratio = !goal || goal.target === 0 ? 0 : Math.min(100, Math.round((goal.current / goal.target) * 100));
          return (
            <li key={area} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-sm text-fg">{GOAL_AREA_LABEL[area]}</p>
                {goal ? (
                  <p className="shrink-0 text-xs tabular-nums text-muted">
                    {goal.current}/{goal.target}
                  </p>
                ) : (
                  <p className="shrink-0 text-xs text-faint">None</p>
                )}
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-subtle" aria-hidden>
                <div className="h-1.5 rounded-full bg-focus" style={{ width: `${ratio}%` }} />
              </div>
              {goal ? (
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-xs text-faint">
                    {goal.title}
                    {goal.sample ? " · Sample" : ""}
                    {items.length > 1 ? ` · +${items.length - 1}` : ""}
                  </p>
                  <button
                    type="button"
                    className="h-11 min-w-11 shrink-0 rounded-lg px-2 text-sm text-muted hover:bg-subtle hover:text-fg disabled:opacity-40"
                    disabled={goal.current >= goal.target}
                    onClick={() => void setGoalCurrent(goal.id, Math.min(goal.target, goal.current + 1))}
                  >
                    Log
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-xs text-faint">No goal in this area yet.</p>
              )}
            </li>
          );
        })}
      </ul>
      <Modal open={creating} onOpenChange={setCreating} title="Create goal" description="A count stored only on this device.">
        <GoalForm key="create-goal-command" initial={goalDraftFor(null)} submitLabel="Create goal" onDone={() => setCreating(false)} />
      </Modal>
    </section>
  );
}

function pickGoal(items: Goal[]): Goal | null {
  if (items.length === 0) return null;
  return [...items].sort((a, b) => a.current / a.target - b.current / b.target)[0];
}
