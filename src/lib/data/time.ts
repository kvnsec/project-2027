import { format } from "date-fns";
import type { CalendarEvent, Priority, Task } from "@/lib/data/types";

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function atLocalISO(day: string, hours: number, minutes: number): string {
  const date = parseISODate(day);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

export function localDay(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return "";
  return toISODate(date);
}

export function formatLongDate(iso: string): string {
  return format(parseISODate(iso), "EEEE d MMMM");
}

export function formatMonthYear(year: number, month: number): string {
  return format(new Date(year, month, 1), "MMMM yyyy");
}

export function formatDue(iso: string, today = todayISO()): string {
  if (iso === today) return "Today";
  if (iso === addDaysISO(today, 1)) return "Tomorrow";
  if (iso === addDaysISO(today, -1)) return "Yesterday";
  return format(parseISODate(iso), "d MMM");
}

export function formatClock(min: number): string {
  const clamped = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatRange(startMin: number, endMin: number): string {
  return `${formatClock(startMin)} – ${formatClock(endMin)}`;
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function minToTime(min: number): string {
  const clamped = Math.min(1439, Math.max(0, min));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function timeToMin(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

export function minutesNow(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export type DayPart = "morning" | "afternoon" | "evening";

export function currentDayPart(min = minutesNow()): DayPart {
  if (min < 12 * 60) return "morning";
  if (min < 17 * 60) return "afternoon";
  return "evening";
}

export function partRange(part: DayPart): { start: number; end: number } {
  if (part === "morning") return { start: 0, end: 12 * 60 };
  if (part === "afternoon") return { start: 12 * 60, end: 17 * 60 };
  return { start: 17 * 60, end: 24 * 60 };
}

export function paceLabel(progress: number, openCount: number): string {
  if (openCount === 0 && progress === 0) return "Open";
  if (openCount === 0) return "Clear";
  if (progress >= 60) return "Steady";
  return "Full";
}

export function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(year, month + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

export type MonthCell = { iso: string; day: number; inMonth: boolean };

export function buildMonth(year: number, month: number, weekStartsOn: 0 | 1): MonthCell[] {
  const firstDow = new Date(year, month, 1).getDay();
  const offset = (firstDow - weekStartsOn + 7) % 7;
  const start = new Date(year, month, 1 - offset);
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({
      iso: toISODate(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month,
    });
  }
  return cells;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function weekLabels(weekStartsOn: 0 | 1): string[] {
  return weekStartsOn === 1 ? [...WEEKDAYS.slice(1), WEEKDAYS[0]] : [...WEEKDAYS];
}

export function lastDays(count: number, from = todayISO()): string[] {
  return Array.from({ length: count }, (_, index) => addDaysISO(from, index - (count - 1)));
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === "open" ? -1 : 1;
    const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (byPriority !== 0) return byPriority;
    return (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99");
  });
}

export function overlappingIds(events: CalendarEvent[]): Set<string> {
  const ids = new Set<string>();
  const byDate = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = byDate.get(event.date) ?? [];
    list.push(event);
    byDate.set(event.date, list);
  }
  for (const list of byDate.values()) {
    const sorted = [...list].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        if (sorted[j].startMin >= sorted[i].endMin) break;
        ids.add(sorted[i].id);
        ids.add(sorted[j].id);
      }
    }
  }
  return ids;
}
