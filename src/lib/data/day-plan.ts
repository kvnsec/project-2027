import type { CalendarEvent, Priority, Task } from "./types";

export const DAY_START = 7 * 60;
export const DAY_END = 22 * 60;

export type DayBlock = {
  kind: "event" | "task";
  id: string;
  title: string;
  domain: Task["domain"];
  startMin: number;
  endMin: number;
  location: string;
  priority: Priority | null;
};

export type UnplacedTask = {
  id: string;
  title: string;
  durationMin: number;
  priority: Priority;
};

export type DayPlan = {
  blocks: DayBlock[];
  unplaced: UnplacedTask[];
  freeMin: number;
};

type Gap = { start: number; end: number };

function gapsBetween(start: number, end: number, busy: Gap[]): Gap[] {
  if (end - start < 5) return [];
  let gaps: Gap[] = [{ start, end }];
  const sorted = [...busy].sort((a, b) => a.start - b.start || a.end - b.end);
  for (const block of sorted) {
    const next: Gap[] = [];
    for (const gap of gaps) {
      if (block.end <= gap.start || block.start >= gap.end) {
        next.push(gap);
        continue;
      }
      if (block.start > gap.start) next.push({ start: gap.start, end: Math.min(block.start, gap.end) });
      if (block.end < gap.end) next.push({ start: Math.max(block.end, gap.start), end: gap.end });
    }
    gaps = next.filter((gap) => gap.end - gap.start >= 5);
  }
  return gaps;
}

function dueRank(task: Task, today: string): number {
  if (!task.dueDate) return 2;
  if (task.dueDate < today) return 0;
  if (task.dueDate === today) return 1;
  return 3;
}

/**
 * Fixed events stay put. Open tasks with a duration fill the earliest gap that
 * fits, after now, inside 7:00–22:00. High and overdue work is placed first.
 * This is a clock rule, not a language model.
 */
export function planDay(input: { events: CalendarEvent[]; tasks: Task[]; today: string; nowMin: number }): DayPlan {
  const todaysEvents = input.events.filter((event) => event.date === input.today);
  const windowStart = Math.min(DAY_END, Math.max(DAY_START, input.nowMin));
  const eventGaps = gapsBetween(
    windowStart,
    DAY_END,
    todaysEvents.map((event) => ({ start: event.startMin, end: event.endMin })),
  );
  const freeMin = input.nowMin >= DAY_END ? 0 : eventGaps.reduce((sum, gap) => sum + (gap.end - gap.start), 0);

  const candidates = input.tasks
    .filter((task) => task.status === "open" && task.durationMin != null && dueRank(task, input.today) < 3)
    .sort((a, b) => {
      const due = dueRank(a, input.today) - dueRank(b, input.today);
      if (due !== 0) return due;
      const priority = { high: 0, medium: 1, low: 2 }[a.priority] - { high: 0, medium: 1, low: 2 }[b.priority];
      if (priority !== 0) return priority;
      return (b.durationMin ?? 0) - (a.durationMin ?? 0);
    });

  let gaps = eventGaps.map((gap) => ({ ...gap }));
  const placed: DayBlock[] = [];
  const unplaced: UnplacedTask[] = [];

  for (const task of candidates) {
    const duration = task.durationMin ?? 0;
    const index = gaps.findIndex((gap) => gap.end - gap.start >= duration);
    if (index < 0) {
      unplaced.push({ id: task.id, title: task.title, durationMin: duration, priority: task.priority });
      continue;
    }
    const gap = gaps[index];
    const startMin = gap.start;
    const endMin = gap.start + duration;
    placed.push({
      kind: "task",
      id: task.id,
      title: task.title,
      domain: task.domain,
      startMin,
      endMin,
      location: "",
      priority: task.priority,
    });
    const rest: Gap[] = [];
    if (endMin < gap.end) rest.push({ start: endMin, end: gap.end });
    gaps = [...gaps.slice(0, index), ...rest, ...gaps.slice(index + 1)].filter((item) => item.end - item.start >= 5);
  }

  const blocks: DayBlock[] = [
    ...todaysEvents.map((event) => ({
      kind: "event" as const,
      id: event.id,
      title: event.title,
      domain: event.domain,
      startMin: event.startMin,
      endMin: event.endMin,
      location: event.location,
      priority: null,
    })),
    ...placed,
  ].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  return { blocks, unplaced, freeMin };
}
