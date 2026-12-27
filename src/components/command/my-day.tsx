import { useState } from "react";
import { Ring } from "@/components/ui/ring";
import { domainLabel } from "@/lib/data/domains";
import { planDay } from "@/lib/data/day-plan";
import {
  currentDayPart,
  formatClock,
  formatDuration,
  localDay,
  minutesNow,
  paceLabel,
  partRange,
  todayISO,
  type DayPart,
} from "@/lib/data/time";
import type { CalendarEvent, Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

const PARTS: { id: DayPart; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

export function MyDay({
  onEditTask,
  onEditEvent,
}: {
  onEditTask: (task: Task) => void;
  onEditEvent: (event: CalendarEvent) => void;
}) {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const today = todayISO();
  const nowMin = minutesNow();
  const [part, setPart] = useState<DayPart>(() => currentDayPart(nowMin));
  const plan = planDay({ events, tasks, today, nowMin });
  const dueOpen = tasks.filter((task) => task.status === "open" && (task.dueDate == null || task.dueDate <= today));
  const doneToday = tasks.filter((task) => task.status === "done" && localDay(task.updatedAt) === today);
  const scope = dueOpen.length + doneToday.length;
  const progress = scope === 0 ? 0 : Math.round((doneToday.length / scope) * 100);
  const upcoming = events.filter((event) => event.date > today || (event.date === today && event.endMin > nowMin));
  const range = partRange(part);
  const blocks = plan.blocks.filter((block) => block.startMin < range.end && block.endMin > range.start);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="my-day-heading">
      <h2 id="my-day-heading" className="text-base font-semibold tracking-tight text-fg">
        My day
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-subtle p-1" role="tablist" aria-label="Part of day">
        {PARTS.map((item) => {
          const selected = part === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setPart(item.id)}
              className={cn(
                "h-11 rounded-full text-sm font-medium",
                selected ? "bg-elevated text-fg shadow-sm" : "text-muted",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            Pace · <span className="font-medium text-fg">{paceLabel(progress, dueOpen.length)}</span>
          </p>
          <p className="mt-1 text-sm text-fg">
            {dueOpen.length === 0 ? "Nothing left on today's list." : `${dueOpen.length} more to complete`}
          </p>
        </div>
        <Ring value={progress} label={`${progress} percent of today's list`} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Tile value={String(doneToday.length)} label="Finished today" />
        <Tile value={String(dueOpen.length)} label="Still open" />
        <Tile value={String(upcoming.length)} label="Commitments" />
        <Tile value={plan.freeMin === 0 ? "0m" : formatDuration(plan.freeMin)} label="Free before 10 PM" />
      </div>
      <div className="mt-4 border-t border-line pt-3">
        {blocks.length === 0 ? (
          <p className="text-sm text-muted">Nothing placed in the {part}.</p>
        ) : (
          <ul>
            {blocks.slice(0, 4).map((block) => {
              const task = block.kind === "task" ? tasks.find((item) => item.id === block.id) : null;
              const event = block.kind === "event" ? events.find((item) => item.id === block.id) : null;
              return (
                <li key={`${block.kind}-${block.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (task) onEditTask(task);
                      if (event) onEditEvent(event);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl py-2 text-left hover:bg-subtle"
                  >
                    <span className="w-16 shrink-0 text-xs tabular-nums text-muted">{formatClock(block.startMin)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg">{block.title}</span>
                      <span className="block truncate text-xs text-faint">
                        {domainLabel(block.domain)}
                        {task?.sample || event?.sample ? " · Sample" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-subtle px-3 py-3">
      <p className="truncate text-xl font-semibold tabular-nums text-fg">{value}</p>
      <p className="truncate text-xs text-muted">{label}</p>
    </div>
  );
}
