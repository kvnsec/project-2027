import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Panel } from "@/components/ui/panel";
import { DOMAIN_PAGES } from "@/lib/data/domains";
import { lastDays, localDay, parseISODate } from "@/lib/data/time";
import { useWorkspace } from "@/lib/data/workspace";

export function AnalyticsPage() {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const [Chart, setChart] = useState<typeof import("./week-chart").WeekChart | null>(null);

  useEffect(() => {
    let live = true;
    void import("./week-chart").then((mod) => {
      if (live) setChart(() => mod.WeekChart);
    });
    return () => {
      live = false;
    };
  }, []);

  const days = lastDays(7);
  const data = days.map((iso) => ({
    label: format(parseISODate(iso), "EEE"),
    done: tasks.filter((task) => task.status === "done" && localDay(task.updatedAt) === iso).length,
  }));
  const doneWeek = data.reduce((sum, day) => sum + day.done, 0);
  const open = tasks.filter((task) => task.status === "open");
  const max = Math.max(1, ...DOMAIN_PAGES.map((page) => open.filter((task) => task.domain === page.id).length));

  return (
    <div className="fade-in">
      <p className="text-sm text-muted">Analytics</p>
      <h1 className="mt-1 font-display text-3xl text-fg md:text-4xl">What actually moved</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Counts come from tasks and events on this device. Nothing is estimated.
      </p>

      <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Open" value={String(open.length)} />
        <Stat label="Done, 7 days" value={String(doneWeek)} />
        <Stat label="Events" value={String(events.length)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Completed by day">
          {Chart ? <Chart data={data} /> : <div className="h-56" />}
          {doneWeek === 0 ? (
            <p className="text-sm text-muted">Mark a task done and it will count on the day you finished it.</p>
          ) : null}
        </Panel>
        <Panel title="Open by area">
          <ul className="grid gap-3">
            {DOMAIN_PAGES.map((page) => {
              const count = open.filter((task) => task.domain === page.id).length;
              return (
                <li key={page.id}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-fg">{page.label}</span>
                    <span className="tabular-nums text-muted">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-subtle">
                    <div
                      className="h-1.5 rounded-full bg-accent"
                      style={{ width: `${count === 0 ? 0 : Math.max(8, (count / max) * 100)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-3xl border border-line bg-elevated p-3 sm:p-4">
      <p className="text-xs text-muted sm:text-sm">{label}</p>
      <p className="mt-1 text-xl font-medium tabular-nums text-fg">{value}</p>
    </div>
  );
}
