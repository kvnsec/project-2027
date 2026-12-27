import { eventDraftFor, taskDraftFor } from "@/lib/data/drafts";
import { useEffect, useMemo, useRef, useState } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { CalendarClock, CalendarPlus, Plus, Target, Timer } from "lucide-react";
import { CalendarPreview } from "@/components/command/calendar-preview";
import { FocusTimer } from "@/components/command/focus-timer";
import { GoalsOverview } from "@/components/command/goals-overview";
import { MyDay } from "@/components/command/my-day";
import { NoteCard } from "@/components/command/note-card";
import { PriorityPanel } from "@/components/command/priority-panel";
import { Reminders } from "@/components/command/reminders";
import { SchedulePanel } from "@/components/command/schedule-panel";
import { UpcomingTasks } from "@/components/command/upcoming-tasks";
import { WeekList } from "@/components/command/week-list";
import { EventForm } from "@/components/events/event-form";
import { TaskForm } from "@/components/tasks/task-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { formatLongDate, greeting, localDay, todayISO } from "@/lib/data/time";
import type { CalendarEvent, Task } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";

const commandRoute = getRouteApi("/");

export function CommandPage() {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const goals = useWorkspace((state) => state.goals);
  const settings = useWorkspace((state) => state.settings);
  const removeSample = useWorkspace((state) => state.removeSample);
  const search = commandRoute.useSearch();
  const navigate = useNavigate();
  const today = todayISO();
  const doneToday = tasks.filter((task) => task.status === "done" && localDay(task.updatedAt) === today);
  const hasSample =
    tasks.some((task) => task.sample) || events.some((event) => event.sample) || goals.some((goal) => goal.sample);
  const name = settings.displayName.trim();

  const line = useMemo(() => {
    if (doneToday.length === 0) return "The day is still open. Finish one real thing before you add another.";
    if (doneToday.length === 1) return "One thing is already finished. Keep the next block small.";
    return `${doneToday.length} things finished today. The rest can stay in order.`;
  }, [doneToday.length]);

  const [taskOpen, setTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [eventOpen, setEventOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [goalSignal, setGoalSignal] = useState(0);
  const [focusKick, setFocusKick] = useState(0);
  const [confirmSample, setConfirmSample] = useState(false);
  const seenEdit = useRef<string | null>(null);

  function openCreateTask() {
    setEditingTask(null);
    setTaskOpen(true);
  }

  function openEditTask(task: Task) {
    setEditingTask(task);
    setTaskOpen(true);
  }

  function openCreateEvent() {
    setEditingEvent(null);
    setEventOpen(true);
  }

  function openEditEvent(event: CalendarEvent) {
    setEditingEvent(event);
    setEventOpen(true);
  }

  useEffect(() => {
    const edit = search.edit;
    if (!edit) {
      seenEdit.current = null;
      return;
    }
    if (seenEdit.current === edit) return;
    seenEdit.current = edit;
    const [kind, id] = edit.split(":");
    const state = useWorkspace.getState();
    if (kind === "task") {
      const task = state.tasks.find((item) => item.id === id);
      if (task) {
        setEditingTask(task);
        setTaskOpen(true);
      }
    } else if (kind === "event") {
      const event = state.events.find((item) => item.id === id);
      if (event) {
        setEditingEvent(event);
        setEventOpen(true);
      }
    }
    void navigate({ to: "/", search: {}, replace: true });
  }, [navigate, search.edit]);

  return (
    <div className="fade-in grid gap-4">
      <header>
        <div className="min-w-0">
          <p className="text-sm text-muted">{formatLongDate(today)}</p>
          <h1 className="mt-1 font-display text-4xl text-fg md:text-5xl">
            {greeting()}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">{line}</p>
        </div>
      </header>

      <div className="flex flex-wrap gap-2" aria-label="Quick actions">
        <Button onClick={openCreateTask}>
          <Plus className="size-4" />
          Add task
        </Button>
        <Button variant="secondary" onClick={openCreateEvent}>
          <CalendarPlus className="size-4" />
          Add event
        </Button>
        <Button variant="secondary" onClick={() => setGoalSignal((value) => value + 1)}>
          <Target className="size-4" />
          Create goal
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setFocusKick((value) => value + 1);
            document.getElementById("focus-session")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        >
          <Timer className="size-4" />
          Start focus
        </Button>
        <Link
          to="/planner"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm font-medium text-fg hover:bg-subtle"
        >
          <CalendarClock className="size-4" />
          Open planner
        </Link>
        {hasSample ? (
          <Button variant="ghost" onClick={() => setConfirmSample(true)}>
            Remove sample
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2 xl:grid-cols-12">
        <div className="min-w-0 order-4 order-4 lg:order-5 xl:order-1 xl:col-span-4">
          <CalendarPreview />
        </div>
        <div className="min-w-0 order-1 order-1 lg:order-1 xl:order-2 xl:col-span-4">
          <MyDay onEditTask={openEditTask} onEditEvent={openEditEvent} />
        </div>
        <div className="min-w-0 order-6 order-6 lg:order-2 xl:order-3 xl:col-span-4">
          <UpcomingTasks onEdit={openEditTask} />
        </div>
        <div className="min-w-0 order-5 order-5 lg:order-6 xl:order-4 xl:col-span-4">
          <GoalsOverview createSignal={goalSignal} />
        </div>
        <div className="min-w-0 order-7 order-7 lg:order-7 xl:order-5 xl:col-span-5">
          <Reminders onEdit={openEditEvent} />
        </div>
        <div className="min-w-0 order-8 order-8 lg:order-8 xl:order-6 xl:col-span-3">
          <WeekList onEdit={openEditTask} />
        </div>
        <div className="min-w-0 order-9 order-9 lg:order-9 xl:order-7 xl:col-span-3">
          <WellDone count={doneToday.length} />
        </div>
        <div className="min-w-0 order-10 order-10 lg:order-3 xl:order-8 xl:col-span-5">
          <FocusTimer kick={focusKick} />
        </div>
        <div className="min-w-0 order-11 order-11 lg:order-10 xl:order-9 xl:col-span-4">
          <NoteCard />
        </div>
        <div className="min-w-0 order-3 lg:order-4 lg:col-span-2 xl:order-10 xl:col-span-12">
          <SchedulePanel
            onAddTask={openCreateTask}
            onEditTask={openEditTask}
            onAddEvent={openCreateEvent}
            onEditEvent={openEditEvent}
          />
        </div>
        <div className="min-w-0 order-2 lg:order-11 lg:col-span-2 xl:order-11 xl:col-span-12">
          <PriorityPanel onEdit={openEditTask} />
        </div>
      </div>

      <Modal
        open={taskOpen}
        onOpenChange={setTaskOpen}
        title={editingTask ? "Edit task" : "Add task"}
        description="Stored only on this device."
      >
        {taskOpen ? (
          <TaskForm
            key={editingTask?.id ?? "create-task"}
            taskId={editingTask?.id}
            initial={editingTask ? taskDraftFor(editingTask) : { ...taskDraftFor(null), dueDate: today }}
            submitLabel={editingTask ? "Save changes" : "Add task"}
            onDone={() => setTaskOpen(false)}
          />
        ) : null}
      </Modal>
      <Modal
        open={eventOpen}
        onOpenChange={setEventOpen}
        title={editingEvent ? "Edit event" : "Add event"}
        description="Stored only on this device."
      >
        {eventOpen ? (
          <EventForm
            key={editingEvent?.id ?? "create-event"}
            eventId={editingEvent?.id}
            initial={editingEvent ? eventDraftFor(editingEvent) : eventDraftFor(null, undefined, today)}
            submitLabel={editingEvent ? "Save changes" : "Add event"}
            onDone={() => setEventOpen(false)}
          />
        ) : null}
      </Modal>
      <ConfirmDialog
        open={confirmSample}
        title="Remove sample data?"
        body="Sample tasks, events, and goals are deleted. Anything you added stays."
        confirmLabel="Remove sample"
        danger
        onOpenChange={setConfirmSample}
        onConfirm={() => void removeSample()}
      />
    </div>
  );
}

function WellDone({ count }: { count: number }) {
  return (
    <section className="surface flex h-full min-w-0 flex-col justify-between p-4 sm:p-5" aria-labelledby="done-heading">
      <div>
        <h2 id="done-heading" className="text-base font-semibold tracking-tight text-fg">
          {count > 0 ? "Well done" : "Still early"}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {count > 0
            ? `You finished ${count} ${count === 1 ? "task" : "tasks"} today.`
            : "Nothing is marked done yet today. The count updates when you check a task."}
        </p>
      </div>
      <p className="mt-6 font-display text-5xl text-fg">{count}</p>
    </section>
  );
}
