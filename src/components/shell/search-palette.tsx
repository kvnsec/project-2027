import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { domainLabel } from "@/lib/data/domains";
import { formatDue, todayISO } from "@/lib/data/time";
import { useWorkspace } from "@/lib/data/workspace";
import { cn } from "@/lib/utils";

type Hit = {
  kind: "task" | "event";
  id: string;
  title: string;
  meta: string;
};

export function SearchPalette() {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const ready = useWorkspace((state) => state.status) === "ready";
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const today = todayISO();
  const q = query.trim().toLowerCase();

  const results = useMemo<Hit[]>(() => {
    if (!q) return [];
    const taskHits: Hit[] = tasks
      .filter((task) => `${task.title} ${task.notes} ${task.label} ${domainLabel(task.domain)}`.toLowerCase().includes(q))
      .slice(0, 6)
      .map((task) => ({
        kind: "task",
        id: task.id,
        title: task.title,
        meta: [domainLabel(task.domain), task.dueDate ? formatDue(task.dueDate, today) : "No date", task.sample ? "Sample" : ""]
          .filter(Boolean)
          .join(" · "),
      }));
    const eventHits: Hit[] = events
      .filter((event) => `${event.title} ${event.notes} ${event.location} ${domainLabel(event.domain)}`.toLowerCase().includes(q))
      .slice(0, 6)
      .map((event) => ({
        kind: "event",
        id: event.id,
        title: event.title,
        meta: [domainLabel(event.domain), formatDue(event.date, today), event.sample ? "Sample" : ""].filter(Boolean).join(" · "),
      }));
    return [...taskHits, ...eventHits].slice(0, 8);
  }, [events, q, tasks, today]);

  useEffect(() => {
    setActive(0);
  }, [q]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  function choose(hit: Hit) {
    setOpen(false);
    setQuery("");
    void navigate({ to: "/", search: { edit: `${hit.kind}:${hit.id}` } });
  }

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <label className="sr-only" htmlFor="command-search">
        Search tasks and events
      </label>
      <div className="flex h-11 items-center gap-2 rounded-full border border-line bg-elevated px-3">
        <Search className="size-4 shrink-0 text-faint" strokeWidth={1.75} />
        <input
          id="command-search"
          disabled={!ready}
          value={query}
          placeholder="Search tasks and events"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && q.length > 0}
          aria-controls="command-search-list"
          aria-activedescendant={results[active] ? `search-hit-${results[active].kind}-${results[active].id}` : undefined}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(results.length - 1, index + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(0, index - 1));
            } else if (event.key === "Enter" && results[active]) {
              event.preventDefault();
              choose(results[active]);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-faint disabled:opacity-50"
        />
      </div>
      {open && q ? (
        <div
          id="command-search-list"
          role="listbox"
          className="absolute z-40 mt-2 max-h-80 w-full overflow-auto rounded-2xl border border-line bg-elevated p-1 shadow-lg"
        >
          {results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">No matches on this device.</p>
          ) : (
            results.map((hit, index) => (
              <button
                key={`${hit.kind}-${hit.id}`}
                id={`search-hit-${hit.kind}-${hit.id}`}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(hit)}
                className={cn(
                  "flex w-full flex-col items-start rounded-xl px-3 py-2 text-left",
                  index === active ? "bg-subtle" : "hover:bg-subtle",
                )}
              >
                <span className="w-full truncate text-sm font-medium text-fg">{hit.title}</span>
                <span className="w-full truncate text-xs text-faint">
                  {hit.kind === "task" ? "Task" : "Event"} · {hit.meta}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
