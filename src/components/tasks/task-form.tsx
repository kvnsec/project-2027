import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { AREA_OPTIONS } from "@/lib/data/domains";
import type { DomainId, Priority } from "@/lib/data/types";
import { parseTaskDraft, type TaskDraft } from "@/lib/data/validate";
import { useWorkspace } from "@/lib/data/workspace";

export function TaskForm({
  initial,
  taskId,
  lockedDomain,
  submitLabel,
  onDone,
}: {
  initial: TaskDraft;
  taskId?: string;
  lockedDomain?: DomainId;
  submitLabel: string;
  onDone: () => void;
}) {
  const addTask = useWorkspace((state) => state.addTask);
  const updateTask = useWorkspace((state) => state.updateTask);
  const [draft, setDraft] = useState<TaskDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const id = taskId ?? "new-task";

  function set<K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseTaskDraft(draft);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setPending(true);
        setError(null);
        const save = taskId ? updateTask(taskId, draft) : addTask(draft);
        void save.then((nextError) => {
          setPending(false);
          if (nextError) {
            setError(nextError);
            return;
          }
          onDone();
        });
      }}
    >
      <Field label="Title" htmlFor={`${id}-title`} error={null}>
        <Input
          id={`${id}-title`}
          value={draft.title}
          maxLength={140}
          autoComplete="off"
          onChange={(event) => set("title", event.target.value)}
        />
      </Field>
      {lockedDomain ? null : (
        <Field label="Area" htmlFor={`${id}-domain`}>
          <Select
            id={`${id}-domain`}
            value={draft.domain}
            onChange={(event) => set("domain", event.target.value as DomainId)}
          >
            <option value="">Choose an area</option>
            {AREA_OPTIONS.map((area) => (
              <option key={area.id} value={area.id}>
                {area.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Priority" htmlFor={`${id}-priority`}>
          <Select
            id={`${id}-priority`}
            value={draft.priority}
            onChange={(event) => set("priority", event.target.value as Priority)}
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </Field>
        <Field label="Minutes" htmlFor={`${id}-duration`} hint="Optional, 5–480">
          <Input
            id={`${id}-duration`}
            inputMode="numeric"
            value={draft.durationMin}
            onChange={(event) => set("durationMin", event.target.value)}
          />
        </Field>
        <Field label="Due" htmlFor={`${id}-due`}>
          <Input id={`${id}-due`} type="date" value={draft.dueDate} onChange={(event) => set("dueDate", event.target.value)} />
        </Field>
      </div>
      <Field label="Label" htmlFor={`${id}-label`} hint="Optional. A subject or language.">
        <Input id={`${id}-label`} value={draft.label} maxLength={40} onChange={(event) => set("label", event.target.value)} />
      </Field>
      <Field label="Notes" htmlFor={`${id}-notes`}>
        <Textarea id={`${id}-notes`} value={draft.notes} maxLength={2000} onChange={(event) => set("notes", event.target.value)} />
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
