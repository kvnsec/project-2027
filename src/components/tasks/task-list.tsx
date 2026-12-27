import { Check, Pencil, Trash2 } from "lucide-react";
import { EmptyText } from "@/components/ui/panel";
import { domainLabel } from "@/lib/data/domains";
import { formatDue, formatDuration } from "@/lib/data/time";
import type { Task } from "@/lib/data/types";
import { cn } from "@/lib/utils";

export function TaskList({
  tasks,
  showDomain,
  empty,
  onToggle,
  onEdit,
  onDelete,
}: {
  tasks: Task[];
  showDomain?: boolean;
  empty: string;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}) {
  if (tasks.length === 0) return <EmptyText>{empty}</EmptyText>;
  return (
    <ul>
      {tasks.map((task) => {
        const done = task.status === "done";
        const meta = [
          showDomain ? domainLabel(task.domain) : null,
          task.label || null,
          task.durationMin ? formatDuration(task.durationMin) : null,
          task.dueDate ? formatDue(task.dueDate) : null,
          task.priority === "high" ? "High" : task.priority === "medium" ? "Medium" : "Low",
          task.sample ? "Sample" : null,
        ].filter(Boolean);
        return (
          <li key={task.id} className="flex min-w-0 items-center gap-1 border-t border-line py-1 first:border-t-0">
            <button
              type="button"
              aria-pressed={done}
              aria-label={done ? `Mark ${task.title} not done` : `Mark ${task.title} done`}
              onClick={() => onToggle(task)}
              className="flex size-11 shrink-0 items-center justify-center"
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded border",
                  done ? "border-accent bg-accent text-accent-fg" : "border-line bg-bg",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={2} /> : null}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <p className={cn("break-words text-sm", done ? "text-muted line-through" : "text-fg")}>{task.title}</p>
              {meta.length > 0 ? <p className="text-xs text-faint">{meta.join(" · ")}</p> : null}
            </div>
            <button type="button" aria-label={`Edit ${task.title}`} onClick={() => onEdit(task)} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle">
              <Pencil className="size-4" />
            </button>
            <button type="button" aria-label={`Delete ${task.title}`} onClick={() => onDelete(task)} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle">
              <Trash2 className="size-4" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
