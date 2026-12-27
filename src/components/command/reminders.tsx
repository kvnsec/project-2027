import { Link } from "@tanstack/react-router";
import { domainLabel } from "@/lib/data/domains";
import { formatClock, formatDue, minutesNow, todayISO } from "@/lib/data/time";
import type { CalendarEvent } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";

export function Reminders({ onEdit }: { onEdit: (event: CalendarEvent) => void }) {
  const events = useWorkspace((state) => state.events);
  const today = todayISO();
  const nowMin = minutesNow();
  const upcoming = events
    .filter((event) => event.date > today || (event.date === today && event.endMin > nowMin))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin)
    .slice(0, 3);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="reminders-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="reminders-heading" className="text-base font-semibold tracking-tight text-fg">
          Reminders
          <span className="ml-1 font-medium text-muted">({upcoming.length})</span>
        </h2>
        <Link to="/calendar" className="-my-3 inline-flex h-11 items-center text-sm font-medium text-fg underline decoration-line underline-offset-4">
          Calendar
        </Link>
      </div>
      {upcoming.length === 0 ? (
        <p className="py-6 text-sm text-muted">No upcoming commitments. Add an event from the quick actions.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-3">
          {upcoming.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onEdit(event)}
                className="flex h-full w-full flex-col rounded-2xl bg-subtle p-3 text-left hover:bg-line"
              >
                <span className="text-sm font-medium text-fg">{event.title}</span>
                <span className="mt-1 text-xs text-muted">
                  {event.date === today ? formatClock(event.startMin) : formatDue(event.date, today)}
                  {" · "}
                  {domainLabel(event.domain)}
                </span>
                {event.sample ? <span className="mt-2 text-xs text-faint">Sample</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
