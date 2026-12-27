import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { Panel, EmptyText } from "@/components/ui/panel";
import { domainLabel } from "@/lib/data/domains";
import { planDay } from "@/lib/data/day-plan";
import { formatClock, formatDuration, minutesNow, todayISO } from "@/lib/data/time";
import type { CalendarEvent, Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

export function SchedulePanel({
  onAddTask,
  onEditTask,
  onAddEvent,
  onEditEvent,
}: {
  onAddTask: () => void;
  onEditTask: (task: Task) => void;
  onAddEvent: () => void;
  onEditEvent: (event: CalendarEvent) => void;
}) {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const deleteTask = useWorkspace((state) => state.deleteTask);
  const deleteEvent = useWorkspace((state) => state.deleteEvent);
  const today = todayISO();
  const nowMin = minutesNow();
  const plan = planDay({ events, tasks, today, nowMin });
  const [deleting, setDeleting] = useState<{ kind: "task" | "event"; id: string; title: string } | null>(null);

  return (
    <Panel
      title="Today's schedule"
      action={
        <div className="flex gap-1">
          <Button variant="ghost" className="px-2" onClick={onAddTask}>
            <Plus className="size-4" />
            Task
          </Button>
          <Button variant="ghost" className="px-2" onClick={onAddEvent}>
            <Plus className="size-4" />
            Event
          </Button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Fixed commitments stay where you put them. Open work due today fills the earliest gap between 7:00 AM and 10:00 PM.
        {plan.freeMin > 0 ? ` ${formatDuration(plan.freeMin)} still open.` : " The window is full."}
      </p>
      {plan.blocks.length === 0 ? (
        <EmptyText>Nothing on the clock yet. Add a commitment, or a task with a duration that is due today.</EmptyText>
      ) : (
        <ol>
          {plan.blocks.map((block) => {
            const task = block.kind === "task" ? tasks.find((item) => item.id === block.id) : null;
            const event = block.kind === "event" ? events.find((item) => item.id === block.id) : null;
            const passed = block.endMin <= nowMin;
            const current = block.startMin <= nowMin && nowMin < block.endMin;
            const sample = task?.sample || event?.sample;
            return (
              <li key={`${block.kind}-${block.id}`} className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[5rem_minmax(0,1fr)]">
                <p className={cn("hidden pt-3 text-xs sm:block tabular-nums", passed ? "text-faint" : "text-muted")}>{formatClock(block.startMin)}</p>
                <div className={cn("min-w-0 border-t border-line py-2 sm:border-t-0 sm:border-l sm:py-3 sm:pl-3", passed ? "text-muted" : "text-fg")}>
                  <div className="flex items-start gap-1">
                    {task ? (
                      <button
                        type="button"
                        aria-label={`Mark ${task.title} done`}
                        onClick={() => void setTaskStatus(task.id, "done")}
                        className="mt-0.5 flex size-11 shrink-0 items-center justify-center"
                      >
                        <span className="flex size-5 items-center justify-center rounded border border-line bg-bg" />
                      </button>
                    ) : (
                      <span className="mt-1.5 ml-4 size-2 shrink-0 rounded-full bg-fg" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="pt-1 text-sm font-medium break-words">{block.title}</p>
                      <p className="text-xs text-faint">
                        {formatClock(block.startMin)} – {formatClock(block.endMin)}
                        {" · "}
                        {domainLabel(block.domain)}
                        {block.priority ? ` · ${block.priority[0].toUpperCase()}${block.priority.slice(1)}` : ""}
                        {current ? " · Now" : passed ? " · Passed" : block.kind === "task" ? " · Planned" : " · Commitment"}
                        {sample ? " · Sample" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Edit ${block.title}`}
                      className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle"
                      onClick={() => {
                        if (task) onEditTask(task);
                        if (event) onEditEvent(event);
                      }}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${block.title}`}
                      className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle"
                      onClick={() => setDeleting({ kind: block.kind, id: block.id, title: block.title })}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {plan.unplaced.length > 0 ? (
        <div className="mt-2 border-t border-line pt-3">
          <h3 className="text-sm font-medium text-fg">Does not fit today</h3>
          <ul className="mt-1">
            {plan.unplaced.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate text-sm text-muted">{item.title}</span>
                <span className="shrink-0 text-xs tabular-nums text-faint">{formatDuration(item.durationMin)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-faint">Tasks without a duration stay in Priority, not on this clock.</p>
      <ConfirmDialog
        open={deleting != null}
        title={deleting ? `Delete “${deleting.title}”?` : "Delete?"}
        body="This removes it from this device."
        confirmLabel="Delete"
        danger
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          if (deleting.kind === "task") void deleteTask(deleting.id);
          else void deleteEvent(deleting.id);
        }}
      />
    </Panel>
  );
}
