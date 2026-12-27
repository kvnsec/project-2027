import { Link } from "@tanstack/react-router";
import { Panel } from "@/components/ui/panel";
import { planDay } from "@/lib/data/day-plan";
import { domainLabel } from "@/lib/data/domains";
import { useWorkspace } from "@/lib/data/workspace";
import { formatClock, formatDuration, formatRange, minutesNow, todayISO } from "@/lib/data/time";

export function PlannerPage() {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const today = todayISO();
  const nowMin = minutesNow();
  const plan = planDay({ events, tasks, today, nowMin });
  const open = tasks.filter((task) => task.status === "open");

  return (
    <div className="fade-in">
      <p className="text-sm text-muted">Planner</p>
      <h1 className="mt-1 font-display text-3xl text-fg md:text-4xl">A clock, not a chatbot</h1>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        Open tasks that are due today or overdue, and that have a duration, fill the earliest free gap between 7:00 AM
        and 10:00 PM. Events stay fixed. This page does not call a language model, and it will not pretend a sentence
        was understood.
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel
          title="Placed today"
          action={
            <Link to="/" className="text-sm font-medium text-fg underline decoration-line underline-offset-4">
              Command Centre
            </Link>
          }
        >
          {plan.blocks.length === 0 ? (
            <p className="py-6 text-sm text-muted">Nothing placed. Add a commitment on the calendar, or a timed task due today.</p>
          ) : (
            <ul>
              {plan.blocks.map((block) => (
                <li key={`${block.kind}-${block.id}`} className="border-t border-line py-3 first:border-t-0">
                  <p className="text-sm tabular-nums text-muted">
                    {block.kind === "event" ? formatRange(block.startMin, block.endMin) : `${formatClock(block.startMin)} · ${formatDuration(block.endMin - block.startMin)}`}
                  </p>
                  <p className="text-sm font-medium text-fg">{block.title}</p>
                  <p className="text-xs text-faint">
                    {domainLabel(block.domain)} · {block.kind === "event" ? "Commitment" : "Placed task"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted">
            Free before 10 PM: {plan.freeMin === 0 ? "none" : formatDuration(plan.freeMin)}.
          </p>
        </Panel>
        <Panel title="Not placed">
          {plan.unplaced.length === 0 ? (
            <p className="py-6 text-sm text-muted">
              {open.length === 0
                ? "No open tasks."
                : "Every timed task that is due today fits, or there is nothing left to place."}{" "}
              <Link to="/" className="font-medium text-fg underline decoration-line underline-offset-4">
                Add work from Command
              </Link>
              .
            </p>
          ) : (
            <ul>
              {plan.unplaced.map((item) => (
                <li key={item.id} className="flex items-baseline justify-between gap-3 border-t border-line py-3 first:border-t-0">
                  <span className="min-w-0 truncate text-sm text-fg">{item.title}</span>
                  <span className="shrink-0 text-sm tabular-nums text-muted">{formatDuration(item.durationMin)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-faint">Tasks due later, or without a duration, are left off this list on purpose.</p>
        </Panel>
      </div>
    </div>
  );
}
