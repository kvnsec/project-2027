import { Pencil, Trash2 } from "lucide-react";
import { EmptyText } from "@/components/ui/panel";
import { domainLabel } from "@/lib/data/domains";
import { formatDue, formatRange, overlappingIds } from "@/lib/data/time";
import type { CalendarEvent } from "@/lib/data/types";

export function Agenda({
  events,
  showDomain,
  showDate,
  empty,
  onEdit,
  onDelete,
}: {
  events: CalendarEvent[];
  showDomain?: boolean;
  showDate?: boolean;
  empty: string;
  onEdit: (event: CalendarEvent) => void;
  onDelete: (event: CalendarEvent) => void;
}) {
  if (events.length === 0) return <EmptyText>{empty}</EmptyText>;
  const overlaps = overlappingIds(events);
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
  return (
    <ul>
      {sorted.map((event) => (
        <li key={event.id} className="flex min-w-0 items-center gap-1 border-t border-line py-2 first:border-t-0">
          <div className="min-w-0 flex-1 pl-2">
            <p className="text-sm tabular-nums text-muted">
              {showDate ? `${formatDue(event.date)} · ` : ""}
              {formatRange(event.startMin, event.endMin)}
            </p>
            <p className="truncate text-sm font-medium text-fg">{event.title}</p>
            <p className="truncate text-xs text-faint">
              {[showDomain ? domainLabel(event.domain) : null, event.location || null, event.sample ? "Sample" : null].filter(Boolean).join(" · ")}
              {overlaps.has(event.id) ? <span className="text-warn"> · Overlaps</span> : null}
            </p>
          </div>
          <button type="button" aria-label={`Edit ${event.title}`} onClick={() => onEdit(event)} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle">
            <Pencil className="size-4" />
          </button>
          <button type="button" aria-label={`Delete ${event.title}`} onClick={() => onDelete(event)} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-subtle">
            <Trash2 className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
