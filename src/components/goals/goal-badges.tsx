import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  GOAL_CATEGORY_LABEL,
  GOAL_PRIORITY_LABEL,
  GOAL_STATUS_LABEL,
  type GoalCategory,
  type GoalPriority,
  type GoalStatus,
} from "@/lib/data/goals-schema";

const chip = "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap";

const priorityTone: Record<GoalPriority, string> = {
  high: "border-danger/30 bg-danger/8 text-danger",
  medium: "border-warn/30 bg-warn/8 text-warn",
  low: "border-line bg-bg text-faint",
};

const statusTone: Record<GoalStatus, string> = {
  not_started: "border-line bg-bg text-muted",
  in_progress: "border-focus/35 bg-focus/10 text-focus",
  completed: "border-ok/30 bg-ok/10 text-ok",
  on_hold: "border-warn/30 bg-warn/8 text-warn",
};

export function CategoryChip({ category }: { category: GoalCategory }) {
  return <span className={cn(chip, "border-line bg-bg text-muted")}>{GOAL_CATEGORY_LABEL[category]}</span>;
}

export function PriorityChip({ priority }: { priority: GoalPriority }) {
  return (
    <span className={cn(chip, priorityTone[priority])}>
      <span className="sr-only">Priority: </span>
      {GOAL_PRIORITY_LABEL[priority]}
    </span>
  );
}

export function StatusChip({ status }: { status: GoalStatus }) {
  return <span className={cn(chip, statusTone[status])}>{GOAL_STATUS_LABEL[status]}</span>;
}

export function ProgressBar({
  value,
  tone = "focus",
  label,
  className,
}: {
  value: number;
  tone?: "focus" | "ok";
  label?: string;
  className?: string;
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-subtle", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safe}
      aria-label={label ?? "Progress"}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", tone === "ok" ? "bg-ok" : "bg-focus")}
        style={{ width: `${safe}%` }}
      />
    </div>
  );
}

export function MetaRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap items-center gap-1.5", className)}>{children}</div>;
}
