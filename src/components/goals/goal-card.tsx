import { CalendarDays, CheckSquare, ListChecks, StickyNote } from "lucide-react";
import { CategoryChip, PriorityChip, ProgressBar, StatusChip } from "@/components/goals/goal-badges";
import { formatGoalDate } from "@/components/goals/goal-format";
import { effectiveGoalProgress, isGoalOverdue, milestoneCounts } from "@/lib/data/goals-schema";
import type { GoalRecord } from "@/lib/data/goals-repository";
import { cn } from "@/lib/utils";

export function GoalCard({
  goal,
  today,
  onOpen,
}: {
  goal: GoalRecord;
  today: string;
  onOpen: (id: string) => void;
}) {
  const progress = effectiveGoalProgress(goal.data);
  const milestones = milestoneCounts(goal.data);
  const overdue = isGoalOverdue(goal, today);
  const completed = goal.data.status === "completed";

  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={() => onOpen(goal.id)}
        className="surface group flex w-full min-w-0 flex-col gap-3 p-4 text-left transition-shadow hover:shadow-md sm:p-5"
        aria-label={`Open goal ${goal.title}`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <CategoryChip category={goal.data.category} />
          <PriorityChip priority={goal.data.priority} />
          <StatusChip status={goal.data.status} />
          {goal.data.legacy ? (
            <span className="inline-flex items-center rounded-full border border-line bg-bg px-2.5 py-0.5 text-xs text-faint">
              From old goals
            </span>
          ) : null}
        </div>

        <div className="min-w-0">
          <h3 className="line-clamp-2 text-base font-semibold tracking-tight text-fg">{goal.title}</h3>
          {goal.data.description ? (
            <p className="mt-1 line-clamp-2 text-sm text-muted">{goal.data.description}</p>
          ) : null}
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted">
              {milestones.total > 0
                ? `${milestones.done} of ${milestones.total} milestones`
                : completed
                  ? "Completed"
                  : "Progress"}
            </span>
            <span className="text-sm font-semibold tabular-nums text-fg">{progress}%</span>
          </div>
          <ProgressBar value={progress} tone={completed ? "ok" : "focus"} label={`${progress}% complete`} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
          {goal.data.targetDate ? (
            <span className={cn("inline-flex items-center gap-1", overdue && "font-medium text-danger")}>
              <CalendarDays className="size-3.5" />
              {overdue ? "Overdue · " : "Target "}
              {formatGoalDate(goal.data.targetDate)}
            </span>
          ) : null}
          {goal.data.startDate ? (
            <span className="inline-flex items-center gap-1">
              Start {formatGoalDate(goal.data.startDate)}
            </span>
          ) : null}
          {milestones.total > 0 ? (
            <span className="inline-flex items-center gap-1">
              <ListChecks className="size-3.5" />
              {milestones.done}/{milestones.total}
            </span>
          ) : null}
          {goal.data.notes.length > 0 ? (
            <span className="inline-flex items-center gap-1">
              <StickyNote className="size-3.5" />
              {goal.data.notes.length}
            </span>
          ) : null}
          {goal.archivedAt ? (
            <span className="inline-flex items-center gap-1">
              <CheckSquare className="size-3.5" />
              Archived
            </span>
          ) : null}
        </div>
      </button>
    </article>
  );
}
