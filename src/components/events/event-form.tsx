import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { AREA_OPTIONS } from "@/lib/data/domains";
import type { DomainId } from "@/lib/data/types";
import { parseEventDraft, type EventDraft } from "@/lib/data/validate";
import { useWorkspace } from "@/lib/data/workspace";

export function EventForm({
  initial,
  eventId,
  lockedDomain,
  submitLabel,
  onDone,
}: {
  initial: EventDraft;
  eventId?: string;
  lockedDomain?: DomainId;
  submitLabel: string;
  onDone: () => void;
}) {
  const addEvent = useWorkspace((state) => state.addEvent);
  const updateEvent = useWorkspace((state) => state.updateEvent);
  const [draft, setDraft] = useState<EventDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const id = eventId ?? "new-event";

  function set<K extends keyof EventDraft>(key: K, value: EventDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseEventDraft(draft);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setPending(true);
        setError(null);
        const save = eventId ? updateEvent(eventId, draft) : addEvent(draft);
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
      <Field label="Title" htmlFor={`${id}-title`}>
        <Input id={`${id}-title`} value={draft.title} maxLength={140} autoComplete="off" onChange={(event) => set("title", event.target.value)} />
      </Field>
      {lockedDomain ? null : (
        <Field label="Area" htmlFor={`${id}-domain`}>
          <Select id={`${id}-domain`} value={draft.domain} onChange={(event) => set("domain", event.target.value as DomainId)}>
            <option value="">Choose an area</option>
            {AREA_OPTIONS.map((area) => (
              <option key={area.id} value={area.id}>
                {area.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Date" htmlFor={`${id}-date`}>
        <Input id={`${id}-date`} type="date" value={draft.date} onChange={(event) => set("date", event.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start" htmlFor={`${id}-start`}>
          <Input id={`${id}-start`} type="time" value={draft.start} onChange={(event) => set("start", event.target.value)} />
        </Field>
        <Field label="End" htmlFor={`${id}-end`}>
          <Input id={`${id}-end`} type="time" value={draft.end} onChange={(event) => set("end", event.target.value)} />
        </Field>
      </div>
      <Field label="Location" htmlFor={`${id}-location`}>
        <Input id={`${id}-location`} value={draft.location} maxLength={80} onChange={(event) => set("location", event.target.value)} />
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
