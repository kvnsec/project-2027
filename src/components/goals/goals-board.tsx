import { goalDraftFor } from "@/lib/data/drafts";
import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { GoalForm } from "@/components/goals/goal-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { GOAL_AREA_LABEL, GOAL_AREAS, type Goal } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";

export function GoalsBoard({ createSignal = 0 }: { createSignal?: number }) {
  const goals = useWorkspace((state) => state.goals);
  const setGoalCurrent = useWorkspace((state) => state.setGoalCurrent);
  const deleteGoal = useWorkspace((state) => state.deleteGoal);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const seen = useRef(createSignal);

  useEffect(() => {
    if (createSignal === seen.current) return;
    seen.current = createSignal;
    setCreating(true);
  }, [createSignal]);

  return (
    <Panel
      title="Goals"
      action={
        <Button variant="secondary" onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          Create goal
        </Button>
      }
    >
      <div className="grid gap-4">
        {GOAL_AREAS.map((area) => {
          const items = goals.filter((goal) => goal.area === area);
          return (
            <div key={area} className="min-w-0">
              <h3 className="text-xs font-medium tracking-wide text-faint">{GOAL_AREA_LABEL[area]}</h3>
              {items.length === 0 ? (
                <p className="mt-1 text-sm text-muted">No goal yet.</p>
              ) : (
                <ul className="mt-2 grid gap-3">
                  {items.map((goal) => {
                    const ratio = goal.target === 0 ? 0 : Math.min(100, Math.round((goal.current / goal.target) * 100));
                    const complete = goal.current >= goal.target;
                    return (
                      <li key={goal.id} className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-fg">
                              {goal.title}
                              {goal.sample ? <span className="ml-2 text-xs font-normal text-faint">Sample</span> : null}
                            </p>
                            <p className="text-xs tabular-nums text-muted">
                              {goal.current} / {goal.target} {goal.unit}
                            </p>
                          </div>
                          <div className="flex shrink-0">
                            <button
                              type="button"
                              className="h-11 rounded-lg px-2 text-sm text-muted hover:bg-subtle hover:text-fg disabled:opacity-40"
                              disabled={complete}
                              onClick={() => void setGoalCurrent(goal.id, Math.min(goal.target, goal.current + 1))}
                            >
                              Log
                            </button>
                            <button
                              type="button"
                              aria-label={`Edit ${goal.title}`}
                              className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle"
                              onClick={() => setEditing(goal)}
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${goal.title}`}
                              className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle"
                              onClick={() => setDeleting(goal)}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-subtle" aria-hidden>
                          <div className="h-1.5 rounded-full bg-accent" style={{ width: `${ratio}%` }} />
                        </div>
                        <p className="sr-only">{ratio}% of {goal.title}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={creating} onOpenChange={setCreating} title="Create goal" description="A count stored only on this device.">
        <GoalForm key="create-goal" initial={goalDraftFor(null)} submitLabel="Create goal" onDone={() => setCreating(false)} />
      </Modal>
      <Modal open={editing != null} onOpenChange={(open) => !open && setEditing(null)} title="Edit goal">
        {editing ? (
          <GoalForm
            key={editing.id}
            goalId={editing.id}
            initial={goalDraftFor(editing)}
            submitLabel="Save changes"
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Modal>
      <ConfirmDialog
        open={deleting != null}
        title={deleting ? `Delete “${deleting.title}”?` : "Delete?"}
        body="This removes the goal from this device. Tasks are left as they are."
        confirmLabel="Delete"
        danger
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() => {
          if (deleting) void deleteGoal(deleting.id);
        }}
      />
    </Panel>
  );
}
