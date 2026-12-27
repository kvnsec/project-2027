import { eventDraftFor } from "@/lib/data/drafts";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Agenda } from "@/components/events/agenda";
import { EventForm } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { useWorkspace } from "@/lib/data/workspace";
import { buildMonth, formatLongDate, formatMonthYear, shiftMonth, todayISO, weekLabels } from "@/lib/data/time";
import type { CalendarEvent } from "@/lib/data/types";
import { cn } from "@/lib/utils";

export function CalendarPage() {
  const events = useWorkspace((state) => state.events);
  const weekStartsOn = useWorkspace((state) => state.settings.weekStartsOn);
  const deleteEvent = useWorkspace((state) => state.deleteEvent);
  const today = todayISO();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(today);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState<CalendarEvent | null>(null);

  const cells = useMemo(
    () => buildMonth(cursor.year, cursor.month, weekStartsOn),
    [cursor.year, cursor.month, weekStartsOn],
  );
  const labels = weekLabels(weekStartsOn);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const event of events) map.set(event.date, (map.get(event.date) ?? 0) + 1);
    return map;
  }, [events]);
  const selectedEvents = events.filter((event) => event.date === selected);

  return (
    <div className="fade-in">
      <p className="text-sm text-muted">Calendar</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl text-fg md:text-4xl">Commitments</h1>
        <Button onClick={() => setCreating(true)}>Add event</Button>
      </div>
      <p className="mt-2 max-w-xl text-sm text-muted">
        School, swimming, training, and anything else that already has a time. Tasks without a clock stay on Command.
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Panel
          title={formatMonthYear(cursor.year, cursor.month)}
          action={
            <div className="flex items-center gap-1">
              <Button variant="ghost" className="size-11 px-0" aria-label="Previous month" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, -1))}>
                <ChevronLeft className="size-5" />
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const date = new Date();
                  setCursor({ year: date.getFullYear(), month: date.getMonth() });
                  setSelected(todayISO());
                }}
              >
                Today
              </Button>
              <Button variant="ghost" className="size-11 px-0" aria-label="Next month" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, 1))}>
                <ChevronRight className="size-5" />
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-7 gap-1">
            {labels.map((label) => (
              <div key={label} className="py-1 text-center text-xs text-faint">
                {label}
              </div>
            ))}
            {cells.map((cell) => {
              const count = counts.get(cell.iso) ?? 0;
              const isSelected = cell.iso === selected;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${formatLongDate(cell.iso)}, ${count} ${count === 1 ? "event" : "events"}`}
                  onClick={() => setSelected(cell.iso)}
                  className={cn(
                    "flex h-11 min-w-0 flex-col items-center justify-center rounded-lg px-0 text-sm tabular-nums",
                    cell.inMonth ? "text-fg" : "text-faint",
                    cell.iso === today && !isSelected && "font-medium",
                    isSelected && "bg-accent text-accent-fg",
                  )}
                >
                  <span>{cell.day}</span>
                  {count > 0 ? (
                    <span className={cn("mt-0.5 size-1 rounded-full", isSelected ? "bg-accent-fg" : "bg-fg")} />
                  ) : (
                    <span className="mt-0.5 size-1" />
                  )}
                </button>
              );
            })}
          </div>
        </Panel>
        <Panel title={formatLongDate(selected)}>
          <Agenda
            events={selectedEvents}
            showDomain
            empty="Nothing scheduled."
            onEdit={setEditing}
            onDelete={setDeleting}
          />
        </Panel>
      </div>

      <Modal open={creating} onOpenChange={setCreating} title="Add event" description="Stored only on this device.">
        <EventForm key={`${selected}-create`} initial={eventDraftFor(null, undefined, selected)} submitLabel="Add event" onDone={() => setCreating(false)} />
      </Modal>
      <Modal open={editing != null} onOpenChange={(open) => !open && setEditing(null)} title="Edit event">
        {editing ? (
          <EventForm key={editing.id} eventId={editing.id} initial={eventDraftFor(editing)} submitLabel="Save changes" onDone={() => setEditing(null)} />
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
          if (deleting) void deleteEvent(deleting.id);
        }}
      />
    </div>
  );
}
