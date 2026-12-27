import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { domainLabel } from "@/lib/data/domains";
import { buildMonth, formatClock, formatLongDate, formatMonthYear, minutesNow, shiftMonth, todayISO, weekLabels } from "@/lib/data/time";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

export function CalendarPreview() {
  const events = useWorkspace((state) => state.events);
  const tasks = useWorkspace((state) => state.tasks);
  const weekStartsOn = useWorkspace((state) => state.settings.weekStartsOn);
  const today = todayISO();
  const nowMin = minutesNow();
  const [cursor, setCursor] = useState(() => {
    const date = new Date();
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const [selected, setSelected] = useState(today);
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
  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
  const monthTasks = tasks.filter((task) => task.dueDate?.startsWith(monthKey));
  const monthDone = monthTasks.filter((task) => task.status === "done").length;
  const monthPct = monthTasks.length === 0 ? 0 : Math.round((monthDone / monthTasks.length) * 100);
  const selectedEvents = events
    .filter((event) => event.date === selected)
    .sort((a, b) => a.startMin - b.startMin);
  const todayEvents = events.filter((event) => event.date === today).sort((a, b) => a.startMin - b.startMin);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="month-heading">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-faint">Schedule</p>
          <h2 id="month-heading" className="text-2xl font-semibold tracking-tight text-fg">
            {formatMonthYear(cursor.year, cursor.month).slice(0, 3).toUpperCase()}
          </h2>
        </div>
        <div className="text-right">
          <p className="text-xs text-faint">Done this month</p>
          <p className="text-lg font-semibold tabular-nums text-fg">{monthTasks.length === 0 ? "—" : `${monthPct}%`}</p>
        </div>
      </div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm text-muted">{formatMonthYear(cursor.year, cursor.month)}</p>
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setCursor((value) => shiftMonth(value.year, value.month, -1))}
            className="flex size-11 items-center justify-center rounded-xl text-muted hover:bg-subtle"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setCursor((value) => shiftMonth(value.year, value.month, 1))}
            className="flex size-11 items-center justify-center rounded-xl text-muted hover:bg-subtle"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>
      <div className="-mx-2 grid grid-cols-7 gap-0 sm:gap-px">
        {labels.map((label) => (
          <div key={label} className="py-1 text-center text-xs text-faint">
            {label.slice(0, 1)}
          </div>
        ))}
        {cells.map((cell) => {
          const count = counts.get(cell.iso) ?? 0;
          const isToday = cell.iso === today;
          const isSelected = cell.iso === selected;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => setSelected(cell.iso)}
              aria-pressed={isSelected}
              aria-label={`${cell.iso}${count ? `, ${count} events` : ""}`}
              className={cn(
                "flex h-11 flex-col items-center justify-center rounded-lg text-sm tabular-nums",
                cell.inMonth ? "text-fg" : "text-faint",
                isSelected ? "bg-accent text-accent-fg" : "hover:bg-subtle",
                isToday && !isSelected ? "ring-1 ring-focus" : "",
              )}
            >
              {cell.day}
              <span className={cn("mt-0.5 size-1 rounded-full", count ? (isSelected ? "bg-accent-fg" : "bg-focus") : "bg-transparent")} />
            </button>
          );
        })}
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-fg">{selected === today ? "Today" : formatLongDate(selected)}</h3>
          <Link to="/calendar" className="-my-3 inline-flex h-11 items-center text-sm font-medium text-fg underline decoration-line underline-offset-4">
            Full calendar
          </Link>
        </div>
        {selectedEvents.length === 0 ? (
          <p className="text-sm text-muted">Nothing committed this day.</p>
        ) : (
          <ul>
            {selectedEvents.map((event) => (
              <li key={event.id} className="border-t border-line py-2 first:border-t-0">
                <p className="text-xs tabular-nums text-muted">{formatClock(event.startMin)}</p>
                <p className="truncate text-sm text-fg">
                  {event.title}
                  {event.sample ? <span className="ml-2 text-xs text-faint">Sample</span> : null}
                </p>
                <p className="truncate text-xs text-faint">{domainLabel(event.domain)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 border-t border-line pt-3">
        <h3 className="text-sm font-medium text-fg">Today’s commitments</h3>
        {todayEvents.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Nothing on today’s calendar.</p>
        ) : (
          <ul className="mt-1">
            {todayEvents.map((event) => {
              const passed = event.endMin <= nowMin;
              return (
                <li key={event.id} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className={cn("min-w-0 truncate text-sm", passed ? "text-muted" : "text-fg")}>{event.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{formatClock(event.startMin)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="mt-3 text-xs text-faint">
        {monthTasks.length === 0
          ? "No tasks are due in this month, so there is no completion rate."
          : `${monthDone} of ${monthTasks.length} tasks due this month are done.`}
      </p>
    </section>
  );
}
