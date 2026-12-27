import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { EmptyText } from "@/components/ui/panel";
import { addDaysISO, formatDue, sortTasks, todayISO } from "@/lib/data/time";
import type { Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

export function WeekList({ onEdit }: { onEdit: (task: Task) => void }) {
  const tasks = useWorkspace((state) => state.tasks);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const today = todayISO();
  const end = addDaysISO(today, 6);
  const items = sortTasks(
    tasks.filter((task) => task.dueDate != null && task.dueDate >= today && task.dueDate <= end),
  );
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, 6);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="week-heading">
      <h2 id="week-heading" className="text-base font-semibold tracking-tight text-fg">
        This week
      </h2>
      {items.length === 0 ? (
        <EmptyText>No tasks due in the next seven days.</EmptyText>
      ) : (
        <ul className="mt-1">
          {shown.map((task) => {
            const done = task.status === "done";
            return (
              <li key={task.id} className="flex min-w-0 items-center gap-1 border-t border-line first:border-t-0">
                <button
                  type="button"
                  aria-pressed={done}
                  aria-label={done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
                  onClick={() => void setTaskStatus(task.id, done ? "open" : "done")}
                  className="flex size-11 shrink-0 items-center justify-center"
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-md border",
                      done ? "border-accent bg-accent text-accent-fg" : "border-line bg-bg",
                    )}
                  >
                    {done ? <Check className="size-3.5" strokeWidth={2} /> : null}
                  </span>
                </button>
                <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 py-2 text-left">
                  <span className={cn("block break-words text-sm", done ? "text-muted line-through" : "text-fg")}>
                    {task.title}
                  </span>
                  <span className="block truncate text-xs text-faint">
                    {task.dueDate ? formatDue(task.dueDate, today) : ""}
                    {task.sample ? " · Sample" : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 6 ? (
        <Button variant="ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </Button>
      ) : null}
    </section>
  );
}
