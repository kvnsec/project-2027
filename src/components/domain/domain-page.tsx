import { eventDraftFor, taskDraftFor } from "@/lib/data/drafts";
import { useState } from "react";
import { Agenda } from "@/components/events/agenda";
import { EventForm } from "@/components/events/event-form";
import { TaskForm } from "@/components/tasks/task-form";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { GoalsBoard } from "@/components/goals/goals-board";
import { domainPage, LANGUAGE_NAMES } from "@/lib/data/domains";
import { sortTasks } from "@/lib/data/time";
import type { CalendarEvent, DomainId, Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

export function DomainPage({ domain }: { domain: Exclude<DomainId, "personal"> }) {
  const meta = domainPage(domain);
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const deleteTask = useWorkspace((state) => state.deleteTask);
  const deleteEvent = useWorkspace((state) => state.deleteEvent);
  const [language, setLanguage] = useState<(typeof LANGUAGE_NAMES)[number] | "All">("All");
  const [creatingTask, setCreatingTask] = useState(false);
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState<{ kind: "task" | "event"; id: string; title: string } | null>(null);

  if (!meta) return null;
  const label = domain === "languages" && language !== "All" ? language : "";
  const mine = sortTasks(
    tasks.filter((task) => task.domain === domain && (label === "" || task.label === label)),
  );
  const upcoming = events
    .filter((event) => event.domain === domain)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);

  return (
    <div className="fade-in">
      <p className="text-sm text-muted">{meta.label}</p>
      <h1 className="mt-1 font-display text-3xl text-fg md:text-4xl">{meta.label}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{meta.blurb}</p>

      {domain === "languages" ? (
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Language">
          {(["All", ...LANGUAGE_NAMES] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={language === name}
              onClick={() => setLanguage(name)}
              className={cn(
                "h-11 rounded-lg border px-3 text-sm",
                language === name ? "border-accent bg-accent text-accent-fg" : "border-line bg-elevated text-muted",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}

      {domain === "goals" ? (
        <div className="mt-6">
          <GoalsBoard />
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel
          title="Tasks"
          action={
            <Button variant="secondary" onClick={() => setCreatingTask(true)}>
              Add task
            </Button>
          }
        >
          <TaskList
            tasks={mine}
            empty={label ? `Nothing logged for ${label} yet.` : "Nothing in this area yet."}
            onToggle={(task) => void setTaskStatus(task.id, task.status === "done" ? "open" : "done")}
            onEdit={setEditingTask}
            onDelete={(task) => setDeleting({ kind: "task", id: task.id, title: task.title })}
          />
        </Panel>
        <Panel
          title="Commitments"
          action={
            <Button variant="secondary" onClick={() => setCreatingEvent(true)}>
              Add event
            </Button>
          }
        >
          <Agenda
            events={upcoming}
            showDate
            empty="No commitments in this area."
            onEdit={setEditingEvent}
            onDelete={(event) => setDeleting({ kind: "event", id: event.id, title: event.title })}
          />
        </Panel>
      </div>

      <Modal open={creatingTask} onOpenChange={setCreatingTask} title="Add task">
        <TaskForm
          key={`${domain}-${label}-task`}
          lockedDomain={domain}
          initial={taskDraftFor(null, domain, label)}
          submitLabel="Add task"
          onDone={() => setCreatingTask(false)}
        />
      </Modal>
      <Modal open={creatingEvent} onOpenChange={setCreatingEvent} title="Add event">
        <EventForm
          key={`${domain}-event`}
          lockedDomain={domain}
          initial={eventDraftFor(null, domain)}
          submitLabel="Add event"
          onDone={() => setCreatingEvent(false)}
        />
      </Modal>
      <Modal open={editingTask != null} onOpenChange={(open) => !open && setEditingTask(null)} title="Edit task">
        {editingTask ? (
          <TaskForm
            key={editingTask.id}
            taskId={editingTask.id}
            lockedDomain={domain}
            initial={taskDraftFor(editingTask)}
            submitLabel="Save changes"
            onDone={() => setEditingTask(null)}
          />
        ) : null}
      </Modal>
      <Modal open={editingEvent != null} onOpenChange={(open) => !open && setEditingEvent(null)} title="Edit event">
        {editingEvent ? (
          <EventForm
            key={editingEvent.id}
            eventId={editingEvent.id}
            lockedDomain={domain}
            initial={eventDraftFor(editingEvent)}
            submitLabel="Save changes"
            onDone={() => setEditingEvent(null)}
          />
        ) : null}
      </Modal>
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
    </div>
  );
}
