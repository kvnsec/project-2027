import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyText } from "@/components/ui/panel";
import { domainLabel } from "@/lib/data/domains";
import { formatDue, sortTasks, todayISO } from "@/lib/data/time";
import type { Priority, Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

export function UpcomingTasks({ onEdit }: { onEdit: (task: Task) => void }) {
  const tasks = useWorkspace((state) => state.tasks);
  const addTask = useWorkspace((state) => state.addTask);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const today = todayISO();
  const open = sortTasks(
    tasks.filter((task) => task.status === "open" && (task.dueDate == null || task.dueDate <= today)),
  ).slice(0, 6);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="upcoming-heading">
      <h2 id="upcoming-heading" className="text-base font-semibold tracking-tight text-fg">
        Upcoming tasks
      </h2>
      {open.length === 0 ? (
        <EmptyText>No open tasks for today. Add one below.</EmptyText>
      ) : (
        <ul className="mt-2">
          {open.map((task) => (
            <li key={task.id} className="flex min-w-0 items-center gap-1 border-t border-line first:border-t-0">
              <button
                type="button"
                aria-label={`Mark ${task.title} done`}
                onClick={() => void setTaskStatus(task.id, "done")}
                className="flex size-11 shrink-0 items-center justify-center"
              >
                <span className="size-5 rounded-md border border-line bg-bg" />
              </button>
              <div className="min-w-0 flex-1 py-2">
                <p className="truncate text-sm text-fg">{task.title}</p>
                <p className="truncate text-xs text-faint">
                  {domainLabel(task.domain)}
                  {task.dueDate ? ` · ${formatDue(task.dueDate, today)}` : " · No date"}
                  {task.sample ? " · Sample" : ""}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Edit ${task.title}`}
                onClick={() => onEdit(task)}
                className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle"
              >
                <Pencil className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-auto grid gap-2 pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          setError(null);
          void addTask({
            title,
            notes: "",
            label: "",
            domain: "personal",
            priority,
            durationMin: "",
            dueDate: today,
          }).then((next) => {
            setPending(false);
            if (next) {
              setError(next);
              return;
            }
            setTitle("");
          });
        }}
      >
        <input
          aria-label="Quick task title"
          value={title}
          maxLength={140}
          placeholder="Quick task, due today"
          onChange={(event) => setTitle(event.target.value)}
          className="h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg placeholder:text-faint"
        />
        <div className="flex gap-2">
          <select
            aria-label="Priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value as Priority)}
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm text-fg"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <Button type="submit" disabled={pending} className={cn(pending && "opacity-70")}>
            {pending ? "Adding…" : "Add task"}
          </Button>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </form>
    </section>
  );
}
