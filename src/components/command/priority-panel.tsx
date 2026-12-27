import { useState } from "react";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { todayISO } from "@/lib/data/time";
import type { Priority, Task } from "@/lib/data/types";
import { sortTasks } from "@/lib/data/time";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

const FILTERS: { id: "all" | Priority; label: string }[] = [
  { id: "all", label: "All" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

export function PriorityPanel({ onEdit }: { onEdit: (task: Task) => void }) {
  const tasks = useWorkspace((state) => state.tasks);
  const addTask = useWorkspace((state) => state.addTask);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const deleteTask = useWorkspace((state) => state.deleteTask);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [view, setView] = useState<"open" | "done">("open");
  const [personal, setPersonal] = useState(false);
  const today = todayISO();

  const matches = tasks.filter(
    (task) =>
      task.status === view && (filter === "all" || task.priority === filter) && (!personal || task.domain === "personal"),
  );
  const shown = view === "done" ? [...matches].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : sortTasks(matches);
  const chip = (on: boolean) =>
    cn("h-11 min-w-11 rounded-lg border px-3 text-sm", on ? "border-accent bg-accent text-accent-fg" : "border-line bg-bg text-muted");

  return (
    <Panel title="Priority tasks">
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Task view">
        <button type="button" aria-pressed={view === "open"} onClick={() => setView("open")} className={chip(view === "open")}>
          Open
        </button>
        <button type="button" aria-pressed={view === "done"} onClick={() => setView("done")} className={chip(view === "done")}>
          Completed ({tasks.filter((task) => task.status === "done").length})
        </button>
        <button type="button" aria-pressed={personal} onClick={() => setPersonal(!personal)} className={chip(personal)}>
          Personal only
        </button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2" role="toolbar" aria-label="Priority filter">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={chip(filter === item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <form
        className="mb-3 flex flex-col gap-2 sm:flex-row"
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
          }).then((nextError) => {
            setPending(false);
            if (nextError) {
              setError(nextError);
              return;
            }
            setTitle("");
          });
        }}
      >
        <input
          aria-label="New task title"
          value={title}
          maxLength={140}
          placeholder="Quick task, due today"
          onChange={(event) => setTitle(event.target.value)}
          className="h-11 min-w-0 shrink-0 rounded-lg border border-line bg-bg px-3 text-sm text-fg placeholder:text-faint sm:flex-1 sm:shrink"
        />
        <select
          aria-label="Priority"
          value={priority}
          onChange={(event) => setPriority(event.target.value as Priority)}
          className="h-11 rounded-lg border border-line bg-bg px-3 text-sm text-fg sm:w-28"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </form>
      {error ? <p className="mb-2 text-sm text-danger">{error}</p> : null}
      <p className="mb-2 text-xs text-faint">Due today, filed under Personal. Edit a task to change the area or the date.</p>
      <TaskList
        tasks={shown}
        showDomain
        empty={view === "done" ? "No completed tasks match." : "No open tasks match."}
        onToggle={(task) => void setTaskStatus(task.id, task.status === "done" ? "open" : "done")}
        onEdit={onEdit}
        onDelete={setDeleting}
      />
      <ConfirmDialog
        open={deleting != null}
        title={deleting ? `Delete “${deleting.title}”?` : "Delete?"}
        body="This removes it from this device."
        confirmLabel="Delete"
        danger
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() => {
          if (deleting) void deleteTask(deleting.id);
        }}
      />
    </Panel>
  );
}
