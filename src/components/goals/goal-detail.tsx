import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Link2,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { CategoryChip, PriorityChip, ProgressBar, StatusChip } from "@/components/goals/goal-badges";
import { formatGoalDate } from "@/components/goals/goal-format";
import type { ModuleLink } from "@/lib/data/record-schema";
import {
  GOAL_STATUSES,
  GOAL_STATUS_LABEL,
  effectiveGoalProgress,
  isGoalOverdue,
  milestoneCounts,
  type GoalStatus,
} from "@/lib/data/goals-schema";
import type { GoalRecord } from "@/lib/data/goals-repository";
import { useGoals } from "@/lib/data/goals-store";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

function linkTouchesGoal(link: ModuleLink, goalId: string): boolean {
  return (
    (link.fromDatabase === "modules" && link.fromStore === "records" && link.fromId === goalId) ||
    (link.toDatabase === "modules" && link.toStore === "records" && link.toId === goalId)
  );
}

export function GoalDetail({
  goal,
  links,
  today,
  onBack,
  onEdit,
}: {
  goal: GoalRecord;
  links: ModuleLink[];
  today: string;
  onBack: () => void;
  onEdit: () => void;
}) {
  const setStatus = useGoals((state) => state.setStatus);
  const setProgress = useGoals((state) => state.setProgress);
  const archiveGoal = useGoals((state) => state.archiveGoal);
  const restoreGoal = useGoals((state) => state.restoreGoal);
  const deleteGoal = useGoals((state) => state.deleteGoal);
  const addMilestone = useGoals((state) => state.addMilestone);
  const toggleMilestone = useGoals((state) => state.toggleMilestone);
  const removeMilestone = useGoals((state) => state.removeMilestone);
  const addNote = useGoals((state) => state.addNote);
  const updateNote = useGoals((state) => state.updateNote);
  const removeNote = useGoals((state) => state.removeNote);
  const linkGoal = useGoals((state) => state.linkGoal);
  const unlinkGoal = useGoals((state) => state.unlinkGoal);
  const allGoals = useGoals((state) => state.goals);
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);

  const [error, setError] = useState<string | null>(null);
  const [progressDraft, setProgressDraft] = useState(String(goal.data.progress));
  const [milestoneDraft, setMilestoneDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");
  const [taskChoice, setTaskChoice] = useState("");
  const [eventChoice, setEventChoice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setProgressDraft(String(goal.data.progress));
    setError(null);
    setMilestoneDraft("");
    setNoteDraft("");
    setEditingNoteId(null);
    setTaskChoice("");
    setEventChoice("");
    setConfirmDelete(false);
  }, [goal.id, goal.data.progress]);

  const progress = effectiveGoalProgress(goal.data);
  const milestones = milestoneCounts(goal.data);
  const overdue = isGoalOverdue(goal, today);
  const archived = goal.archivedAt != null;
  const completed = goal.data.status === "completed";

  const goalLinks = useMemo(
    () => links.filter((link) => linkTouchesGoal(link, goal.id)),
    [links, goal.id],
  );
  const linkedTaskIds = new Set(
    goalLinks.filter((link) => link.toDatabase === "core" && link.toStore === "tasks").map((link) => link.toId),
  );
  const linkedEventIds = new Set(
    goalLinks.filter((link) => link.toDatabase === "core" && link.toStore === "events").map((link) => link.toId),
  );
  const taskOptions = [...tasks].sort((a, b) => a.title.localeCompare(b.title));
  const eventOptions = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  const sortedNotes = [...goal.data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function run(promise: Promise<{ ok: true } | { ok: false; error: string }>) {
    const result = await promise;
    if (!result.ok) setError(result.error);
    else setError(null);
    return result;
  }

  function linkLabel(link: ModuleLink): { title: string; detail: string } {
    const other =
      link.fromDatabase === "modules" && link.fromStore === "records" && link.fromId === goal.id
        ? { database: link.toDatabase, store: link.toStore, id: link.toId }
        : { database: link.fromDatabase, store: link.fromStore, id: link.fromId };
    if (other.database === "core" && other.store === "tasks") {
      const task = tasks.find((item) => item.id === other.id);
      return { title: task?.title ?? "Task not found", detail: "Task" };
    }
    if (other.database === "core" && other.store === "events") {
      const event = events.find((item) => item.id === other.id);
      return {
        title: event ? `${event.title} · ${formatGoalDate(event.date)}` : "Event not found",
        detail: "Event",
      };
    }
    const otherGoal = allGoals.find((item) => item.id === other.id);
    return { title: otherGoal?.title ?? "Record not found", detail: "Goal" };
  }

  return (
    <section className="surface min-w-0 p-4 sm:p-6" aria-labelledby="goal-detail-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onBack} className="px-2">
          <ArrowLeft className="size-4" />
          All goals
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={onEdit}>
            <Pencil className="size-4" />
            Edit
          </Button>
          {archived ? (
            <Button variant="secondary" onClick={() => void run(restoreGoal(goal.id))}>
              <ArchiveRestore className="size-4" />
              Restore
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => void run(archiveGoal(goal.id))}>
              <Archive className="size-4" />
              Archive
            </Button>
          )}
          <Button variant="danger" className="border border-line" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" />
            Delete
          </Button>
        </div>
      </div>

      {archived ? (
        <p className="mt-4 rounded-2xl border border-line bg-bg px-3 py-2 text-sm text-muted" role="status">
          This goal is archived. Restore it to bring it back into your active goals.
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-2xl border border-line bg-bg px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <header className="mt-5 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <CategoryChip category={goal.data.category} />
          <PriorityChip priority={goal.data.priority} />
          <StatusChip status={goal.data.status} />
          {overdue ? (
            <span className="inline-flex items-center rounded-full border border-danger/30 bg-danger/8 px-2.5 py-0.5 text-xs font-medium text-danger">
              Overdue
            </span>
          ) : null}
          {goal.data.legacy ? (
            <span className="inline-flex items-center rounded-full border border-line bg-bg px-2.5 py-0.5 text-xs text-faint">
              Copied from old goals
            </span>
          ) : null}
        </div>
        <h2 id="goal-detail-title" className="mt-2 font-display text-3xl leading-tight text-fg md:text-4xl">
          {goal.title}
        </h2>
        {goal.data.description ? (
          <p className="mt-2 max-w-2xl whitespace-pre-line text-sm text-muted">{goal.data.description}</p>
        ) : (
          <p className="mt-2 text-sm text-faint">No description yet.</p>
        )}
      </header>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-4">
          <div className="rounded-2xl border border-line bg-bg p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold text-fg">Progress</h3>
              <span className="text-2xl font-semibold tabular-nums text-fg">{progress}%</span>
            </div>
            <ProgressBar value={progress} tone={completed ? "ok" : "focus"} className="mt-2" />
            {milestones.total > 0 ? (
              <p className="mt-2 text-xs text-muted">
                Follows milestones: {milestones.done} of {milestones.total} done.
              </p>
            ) : (
              <form
                className="mt-3 flex flex-wrap items-end gap-2"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = Number(progressDraft);
                  if (!/^\d{1,3}$/.test(progressDraft.trim()) || !Number.isInteger(value) || value < 0 || value > 100) {
                    setError("Progress must be a whole number from 0 to 100.");
                    return;
                  }
                  void run(setProgress(goal.id, value));
                }}
              >
                <div className="w-24">
                  <label htmlFor="goal-progress-input" className="mb-1 block text-xs text-muted">
                    Set progress (%)
                  </label>
                  <Input
                    id="goal-progress-input"
                    inputMode="numeric"
                    value={progressDraft}
                    onChange={(event) => setProgressDraft(event.target.value)}
                  />
                </div>
                <Button type="submit" variant="secondary">
                  Save progress
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void run(setProgress(goal.id, Math.min(100, progress + 10)))}
                >
                  +10%
                </Button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-bg p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-fg">Status</h3>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Select
                aria-label="Goal status"
                value={goal.data.status}
                onChange={(event) => void run(setStatus(goal.id, event.target.value as GoalStatus))}
              >
                {GOAL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {GOAL_STATUS_LABEL[status]}
                  </option>
                ))}
              </Select>
              <div className="flex items-center gap-2 text-xs text-muted">
                {completed ? (
                  <span className="inline-flex items-center gap-1 text-ok">
                    <Check className="size-4" /> Completed
                  </span>
                ) : (
                  <span>Change the status as the goal moves.</span>
                )}
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-bg p-4 text-sm">
            <div>
              <dt className="text-xs text-faint">Start date</dt>
              <dd className="mt-0.5 text-fg">{goal.data.startDate ? formatGoalDate(goal.data.startDate) : "Not set"}</dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Target date</dt>
              <dd className={cn("mt-0.5", overdue ? "font-medium text-danger" : "text-fg")}>
                {goal.data.targetDate ? formatGoalDate(goal.data.targetDate) : "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Created</dt>
              <dd className="mt-0.5 text-fg">{formatGoalDate(goal.createdAt.slice(0, 10))}</dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Updated</dt>
              <dd className="mt-0.5 text-fg">{formatGoalDate(goal.updatedAt.slice(0, 10))}</dd>
            </div>
            {goal.data.legacy ? (
              <div className="col-span-2">
                <dt className="text-xs text-faint">Original old goal</dt>
                <dd className="mt-0.5 text-fg">
                  {goal.data.legacy.current} / {goal.data.legacy.target} {goal.data.legacy.unit} · kept unchanged in the
                  old goal list
                </dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div className="grid content-start gap-4">
          <section className="rounded-2xl border border-line bg-bg p-4" aria-labelledby="goal-milestones-heading">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="goal-milestones-heading" className="text-sm font-semibold text-fg">
                Milestones
              </h3>
              <span className="text-xs tabular-nums text-muted">
                {milestones.done} / {milestones.total}
              </span>
            </div>
            {goal.data.milestones.length === 0 ? (
              <p className="mt-2 text-sm text-faint">No milestones yet. Add steps to track progress here.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {goal.data.milestones.map((milestone) => (
                  <li
                    key={milestone.id}
                    className="flex items-start gap-2 rounded-xl border border-line bg-elevated px-2 py-1.5"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={milestone.done}
                      aria-label={`Mark ${milestone.title} ${milestone.done ? "not done" : "done"}`}
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border",
                        milestone.done ? "border-ok bg-ok/15 text-ok" : "border-line text-transparent hover:border-faint",
                      )}
                      onClick={() => void run(toggleMilestone(goal.id, milestone.id))}
                    >
                      <Check className="size-4" />
                    </button>
                    <div className="min-w-0 flex-1 py-1">
                      <p className={cn("break-words text-sm", milestone.done ? "text-faint line-through" : "text-fg")}>
                        {milestone.title}
                      </p>
                      {milestone.done && milestone.completedAt ? (
                        <p className="text-xs text-faint">Done {formatGoalDate(milestone.completedAt.slice(0, 10))}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove milestone ${milestone.title}`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-faint hover:bg-subtle hover:text-danger"
                      onClick={() => void run(removeMilestone(goal.id, milestone.id))}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="mt-3 flex items-end gap-2"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!milestoneDraft.trim()) {
                  setError("Add a milestone title.");
                  return;
                }
                void run(addMilestone(goal.id, milestoneDraft)).then((result) => {
                  if (result.ok) setMilestoneDraft("");
                });
              }}
            >
              <div className="min-w-0 flex-1">
                <Field label="New milestone" htmlFor="goal-milestone-input">
                  <Input
                    id="goal-milestone-input"
                    value={milestoneDraft}
                    maxLength={140}
                    placeholder="e.g. Finish chapter 3"
                    onChange={(event) => setMilestoneDraft(event.target.value)}
                  />
                </Field>
              </div>
              <Button type="submit" variant="secondary" aria-label="Add milestone">
                <Plus className="size-4" />
                Add
              </Button>
            </form>
          </section>

          <section className="rounded-2xl border border-line bg-bg p-4" aria-labelledby="goal-notes-heading">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="goal-notes-heading" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                <StickyNote className="size-4" />
                Notes
              </h3>
              <span className="text-xs tabular-nums text-muted">{goal.data.notes.length}</span>
            </div>
            {sortedNotes.length === 0 ? (
              <p className="mt-2 text-sm text-faint">No notes yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {sortedNotes.map((note) => (
                  <li key={note.id} className="rounded-xl border border-line bg-elevated p-3">
                    {editingNoteId === note.id ? (
                      <form
                        className="grid gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void run(updateNote(goal.id, note.id, editingNoteText)).then((result) => {
                            if (result.ok) setEditingNoteId(null);
                          });
                        }}
                      >
                        <Textarea
                          aria-label="Edit note"
                          value={editingNoteText}
                          maxLength={4000}
                          onChange={(event) => setEditingNoteText(event.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" onClick={() => setEditingNoteId(null)}>
                            Cancel
                          </Button>
                          <Button type="submit" variant="secondary">
                            Save note
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="break-words whitespace-pre-line text-sm text-fg">{note.text}</p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-xs text-faint">{formatGoalDate(note.updatedAt.slice(0, 10))}</span>
                          <div className="flex">
                            <button
                              type="button"
                              aria-label="Edit note"
                              className="flex size-8 items-center justify-center rounded-lg text-faint hover:bg-subtle hover:text-fg"
                              onClick={() => {
                                setEditingNoteId(note.id);
                                setEditingNoteText(note.text);
                              }}
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete note"
                              className="flex size-8 items-center justify-center rounded-lg text-faint hover:bg-subtle hover:text-danger"
                              onClick={() => void run(removeNote(goal.id, note.id))}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form
              className="mt-3 grid gap-2"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!noteDraft.trim()) {
                  setError("Write something first.");
                  return;
                }
                void run(addNote(goal.id, noteDraft)).then((result) => {
                  if (result.ok) setNoteDraft("");
                });
              }}
            >
              <Field label="Add a note" htmlFor="goal-note-input">
                <Textarea
                  id="goal-note-input"
                  value={noteDraft}
                  maxLength={4000}
                  placeholder="What happened, what you learned, what comes next…"
                  onChange={(event) => setNoteDraft(event.target.value)}
                />
              </Field>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary">
                  Add note
                </Button>
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-line bg-bg p-4" aria-labelledby="goal-links-heading">
            <h3 id="goal-links-heading" className="flex items-center gap-1.5 text-sm font-semibold text-fg">
              <Link2 className="size-4" />
              Linked tasks and events
            </h3>
            {goalLinks.length === 0 ? (
              <p className="mt-2 text-sm text-faint">Nothing linked yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {goalLinks.map((link) => {
                  const label = linkLabel(link);
                  return (
                    <li
                      key={link.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-elevated px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-fg">{label.title}</p>
                        <p className="text-xs text-faint">{label.detail}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Unlink ${label.title}`}
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg text-faint hover:bg-subtle hover:text-danger"
                        onClick={() => void run(unlinkGoal(link.id))}
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3 grid gap-2">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor="goal-link-task" className="mb-1 block text-xs text-muted">
                    Link a task
                  </label>
                  <Select id="goal-link-task" value={taskChoice} onChange={(event) => setTaskChoice(event.target.value)}>
                    <option value="">Choose a task</option>
                    {taskOptions
                      .filter((task) => !linkedTaskIds.has(task.id))
                      .map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                  </Select>
                </div>
                <Button
                  variant="secondary"
                  aria-label="Link task"
                  disabled={!taskChoice}
                  onClick={() => {
                    if (!taskChoice) return;
                    void run(linkGoal(goal.id, { kind: "task", id: taskChoice })).then((result) => {
                      if (result.ok) setTaskChoice("");
                    });
                  }}
                >
                  Link
                </Button>
              </div>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor="goal-link-event" className="mb-1 block text-xs text-muted">
                    Link an event
                  </label>
                  <Select id="goal-link-event" value={eventChoice} onChange={(event) => setEventChoice(event.target.value)}>
                    <option value="">Choose an event</option>
                    {eventOptions
                      .filter((event) => !linkedEventIds.has(event.id))
                      .map((event) => (
                        <option key={event.id} value={event.id}>
                          {event.title} · {formatGoalDate(event.date)}
                        </option>
                      ))}
                  </Select>
                </div>
                <Button
                  variant="secondary"
                  aria-label="Link event"
                  disabled={!eventChoice}
                  onClick={() => {
                    if (!eventChoice) return;
                    void run(linkGoal(goal.id, { kind: "event", id: eventChoice })).then((result) => {
                      if (result.ok) setEventChoice("");
                    });
                  }}
                >
                  Link
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete “${goal.title}”?`}
        body="This removes the goal from your goal list on this device. The original old goal list, when this came from it, stays unchanged; backups taken earlier still hold it."
        confirmLabel="Delete goal"
        danger
        onOpenChange={setConfirmDelete}
        onConfirm={() => {
          void run(deleteGoal(goal.id)).then((result) => {
            if (result.ok) onBack();
          });
        }}
      />
    </section>
  );
}
