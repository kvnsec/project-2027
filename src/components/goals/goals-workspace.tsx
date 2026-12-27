import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Search, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { GoalCard } from "@/components/goals/goal-card";
import { GoalDetail } from "@/components/goals/goal-detail";
import { GoalForm } from "@/components/goals/goal-form";
import { ProgressBar } from "@/components/goals/goal-badges";
import {
  DEFAULT_GOAL_FILTERS,
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABEL,
  GOAL_PRIORITIES,
  GOAL_PRIORITY_LABEL,
  GOAL_SORTS,
  GOAL_SORT_LABEL,
  GOAL_STATUSES,
  GOAL_STATUS_LABEL,
  GOAL_VIEWS,
  GOAL_VIEW_LABEL,
  emptyGoalDraft,
  filterAndSortGoals,
  goalToDraft,
  summarizeGoals,
  type GoalCategory,
  type GoalDraft,
  type GoalFilters,
  type GoalPriority,
  type GoalSort,
  type GoalStatus,
  type GoalView,
} from "@/lib/data/goals-schema";
import { useGoals } from "@/lib/data/goals-store";
import { todayISO } from "@/lib/data/time";
import { cn } from "@/lib/utils";

export function GoalsWorkspace() {
  const status = useGoals((state) => state.status);
  const loadError = useGoals((state) => state.loadError);
  const goals = useGoals((state) => state.goals);
  const links = useGoals((state) => state.links);
  const invalidCount = useGoals((state) => state.invalidCount);
  const [filters, setFilters] = useState<GoalFilters>(DEFAULT_GOAL_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<GoalDraft | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const previousSelected = useRef<string | null>(null);
  const today = todayISO();

  useEffect(() => {
    const state = useGoals.getState();
    if (state.status === "idle" || state.status === "error") void state.hydrate();
    else if (state.status === "ready") void state.refresh();
  }, []);

  const summary = useMemo(() => summarizeGoals(goals, today), [goals, today]);
  const visible = useMemo(() => filterAndSortGoals(goals, filters), [goals, filters]);
  const selected = selectedId ? goals.find((goal) => goal.id === selectedId) ?? null : null;
  const hasFilters = filters.search.trim() !== "" || filters.category !== "" || filters.priority !== "" || filters.status !== "";
  const viewCounts: Record<GoalView, number> = {
    active: summary.active,
    completed: summary.completed,
    archived: summary.archived,
  };

  useEffect(() => {
    if (selectedId && status === "ready" && !selected) setSelectedId(null);
  }, [selectedId, selected, status]);

  useEffect(() => {
    if (previousSelected.current === selectedId) return;
    previousSelected.current = selectedId;
    topRef.current?.scrollIntoView({ block: "start" });
  }, [selectedId]);

  if (status === "loading" || status === "idle") {
    return (
      <div className="mt-6 grid gap-4" aria-busy="true" aria-live="polite">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="surface h-24 animate-pulse p-4" />
          ))}
        </div>
        <div className="surface h-14 animate-pulse" />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="surface h-44 animate-pulse" />
          <div className="surface h-44 animate-pulse" />
        </div>
        <p className="text-sm text-muted">Loading your goals…</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="surface mt-6 p-4 sm:p-5" role="alert">
        <h2 className="font-display text-2xl text-fg">Your goals did not open</h2>
        <p className="mt-2 text-sm text-muted">{loadError ?? "The goals list could not be read on this device."}</p>
        <Button className="mt-3" variant="secondary" onClick={() => void useGoals.getState().refresh({ migrate: true })}>
          <RefreshCw className="size-4" />
          Try again
        </Button>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="mt-6 grid gap-4" ref={topRef}>
        <GoalDetail
          goal={selected}
          links={links}
          today={today}
          onBack={() => setSelectedId(null)}
          onEdit={() => setEditing(goalToDraft(selected))}
        />
        <Modal
          open={editing != null}
          onOpenChange={(open) => !open && setEditing(null)}
          title="Edit goal"
          description="Milestones and notes stay as they are."
        >
          {editing ? (
            <GoalForm
              key={selected.id}
              goalId={selected.id}
              initial={editing}
              submitLabel="Save changes"
              onDone={() => setEditing(null)}
            />
          ) : null}
        </Modal>
      </div>
    );
  }

  return (
    <div className="mt-6 grid gap-4" ref={topRef}>
      <section aria-label="Goals summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryTile label="Active" value={String(summary.active)} note={summary.overdue ? `${summary.overdue} overdue` : "In progress or waiting"} warn={summary.overdue > 0} />
        <SummaryTile label="Completed" value={String(summary.completed)} note="Finished goals" />
        <div className="surface flex min-w-0 flex-col justify-between p-4">
          <p className="text-xs font-medium tracking-wide text-faint">Average progress</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{summary.averageProgress}%</p>
          <ProgressBar value={summary.averageProgress} className="mt-2" label="Average active goal progress" />
        </div>
        <SummaryTile
          label="Milestones"
          value={summary.milestonesTotal > 0 ? `${summary.milestonesDone}/${summary.milestonesTotal}` : "—"}
          note={summary.milestonesTotal > 0 ? "Completed steps" : "No milestones yet"}
        />
      </section>

      <section className="surface min-w-0 p-4 sm:p-5" aria-labelledby="goals-list-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="goals-list-heading" className="sr-only">
            Your goals
          </h2>
          <div
            role="tablist"
            aria-label="Goal views"
            className="inline-flex min-w-0 max-w-full flex-wrap gap-1 rounded-full border border-line bg-bg p-1"
          >
            {GOAL_VIEWS.map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={filters.view === view}
                onClick={() => setFilters((current) => ({ ...current, view }))}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium",
                  filters.view === view ? "bg-accent text-accent-fg" : "text-muted hover:bg-subtle hover:text-fg",
                )}
              >
                {GOAL_VIEW_LABEL[view]}
                <span className={cn("text-xs tabular-nums", filters.view === view ? "opacity-80" : "text-faint")}>
                  {viewCounts[view]}
                </span>
              </button>
            ))}
          </div>
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New goal
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_repeat(4,minmax(0,auto))] md:items-center">
          <div className="relative col-span-2 min-w-0 md:col-span-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <Input
              id="goals-search"
              aria-label="Search goals"
              placeholder="Search goals, milestones and notes"
              value={filters.search}
              className="pl-9"
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            />
          </div>
          <Select
            aria-label="Category filter"
            value={filters.category}
            onChange={(event) =>
              setFilters((current) => ({ ...current, category: event.target.value as GoalCategory | "" }))
            }
          >
            <option value="">All categories</option>
            {GOAL_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {GOAL_CATEGORY_LABEL[category]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Priority filter"
            value={filters.priority}
            onChange={(event) =>
              setFilters((current) => ({ ...current, priority: event.target.value as GoalPriority | "" }))
            }
          >
            <option value="">All priorities</option>
            {GOAL_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {GOAL_PRIORITY_LABEL[priority]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Status filter"
            value={filters.status}
            onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value as GoalStatus | "" }))}
          >
            <option value="">All statuses</option>
            {GOAL_STATUSES.map((item) => (
              <option key={item} value={item}>
                {GOAL_STATUS_LABEL[item]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort goals"
            value={filters.sort}
            onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value as GoalSort }))}
          >
            {GOAL_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {GOAL_SORT_LABEL[sort]}
              </option>
            ))}
          </Select>
        </div>
        {hasFilters ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-xs text-muted">
              {visible.length} {visible.length === 1 ? "goal" : "goals"} shown
            </p>
            <Button
              variant="ghost"
              className="h-9 text-xs"
              onClick={() => setFilters((current) => ({ ...current, search: "", category: "", priority: "", status: "" }))}
            >
              Clear filters
            </Button>
          </div>
        ) : null}

        {invalidCount > 0 ? (
          <p className="mt-3 rounded-2xl border border-line bg-bg px-3 py-2 text-xs text-muted" role="status">
            {invalidCount} stored {invalidCount === 1 ? "goal record" : "goal records"} could not be read and{" "}
            {invalidCount === 1 ? "was" : "were"} left unchanged.
          </p>
        ) : null}

        {visible.length === 0 ? (
          <EmptyState
            view={filters.view}
            hasFilters={hasFilters}
            onClear={() => setFilters((current) => ({ ...current, search: "", category: "", priority: "", status: "" }))}
            onCreate={() => setCreating(true)}
          />
        ) : (
          <ul className="mt-4 grid gap-3 md:grid-cols-2" aria-label="Goals">
            {visible.map((goal) => (
              <li key={goal.id} className="min-w-0">
                <GoalCard goal={goal} today={today} onOpen={setSelectedId} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title="Create goal"
        description="Stored on this device. You can add milestones and notes after creating it."
      >
        <GoalForm key="create-goal" initial={emptyGoalDraft()} submitLabel="Create goal" onDone={() => setCreating(false)} />
      </Modal>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  note,
  warn,
}: {
  label: string;
  value: string;
  note: string;
  warn?: boolean;
}) {
  return (
    <div className="surface flex min-w-0 flex-col justify-between p-4">
      <p className="text-xs font-medium tracking-wide text-faint">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{value}</p>
      <p className={cn("mt-1 truncate text-xs", warn ? "font-medium text-danger" : "text-muted")}>{note}</p>
    </div>
  );
}

function EmptyState({
  view,
  hasFilters,
  onClear,
  onCreate,
}: {
  view: GoalView;
  hasFilters: boolean;
  onClear: () => void;
  onCreate: () => void;
}) {
  if (hasFilters) {
    return (
      <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-bg px-4 py-10 text-center">
        <Search className="size-5 text-faint" />
        <p className="text-sm font-medium text-fg">No goals match these filters</p>
        <p className="max-w-sm text-xs text-muted">Try a different search, or clear the filters to see every goal.</p>
        <Button variant="secondary" className="mt-1" onClick={onClear}>
          Clear filters
        </Button>
      </div>
    );
  }
  const text: Record<GoalView, { title: string; body: string }> = {
    active: {
      title: "No active goals yet",
      body: "Create a goal with a category, a priority and a target date. Milestones will track its progress.",
    },
    completed: {
      title: "No completed goals yet",
      body: "When you finish a goal, mark its status Completed and it will appear here.",
    },
    archived: {
      title: "Nothing is archived",
      body: "Archived goals are kept out of the way here and can be restored at any time.",
    },
  };
  return (
    <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-bg px-4 py-10 text-center">
      <Target className="size-5 text-faint" />
      <p className="text-sm font-medium text-fg">{text[view].title}</p>
      {view === "active" ? (
        <>
          <p className="max-w-sm text-xs text-muted">{text[view].body}</p>
          <Button className="mt-1" onClick={onCreate}>
            <Plus className="size-4" />
            New goal
          </Button>
        </>
      ) : (
        <p className="max-w-sm text-xs text-muted">{text[view].body}</p>
      )}
    </div>
  );
}
