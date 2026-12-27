import { addDaysISO, atLocalISO, todayISO } from "@/lib/data/time";
import {
  DEFAULT_SETTINGS,
  type CalendarEvent,
  type Goal,
  type Settings,
  type Task,
  type WorkspaceSnapshot,
} from "@/lib/data/types";

function task(
  partial: Omit<Task, "notes" | "label" | "sample" | "createdAt" | "updatedAt"> & {
    notes?: string;
    label?: string;
    createdAt: string;
    updatedAt: string;
  },
): Task {
  return {
    notes: "",
    label: "",
    sample: true,
    ...partial,
  };
}

function goal(
  partial: Omit<Goal, "sample" | "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string },
): Goal {
  return { sample: true, ...partial };
}

export function buildSeed(settings: Settings = DEFAULT_SETTINGS): WorkspaceSnapshot {
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const yesterday = addDaysISO(today, -1);
  const created = atLocalISO(yesterday, 9, 0);
  const doneAt = atLocalISO(yesterday, 18, 30);

  const tasks: Task[] = [
    task({
      id: crypto.randomUUID(),
      title: "Study chemistry",
      notes: "Two focused hours on the current chapter.",
      label: "Chemistry",
      domain: "academics",
      priority: "high",
      status: "open",
      durationMin: 120,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Revise physics",
      notes: "Work the problems from the last lesson.",
      label: "Physics",
      domain: "academics",
      priority: "high",
      status: "open",
      durationMin: 75,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Cybersecurity notes",
      notes: "One module of the current course.",
      label: "Security",
      domain: "career",
      priority: "high",
      status: "open",
      durationMin: 45,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Finish the Python course module",
      label: "Python",
      domain: "career",
      priority: "medium",
      status: "open",
      durationMin: 90,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Arabic vocabulary",
      label: "Arabic",
      domain: "languages",
      priority: "medium",
      status: "open",
      durationMin: 25,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Bible study",
      notes: "Read the next chapter and note one line.",
      label: "Bible",
      domain: "faith",
      priority: "low",
      status: "open",
      durationMin: 20,
      dueDate: today,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Sketch the next project milestone",
      domain: "projects",
      priority: "medium",
      status: "open",
      durationMin: 40,
      dueDate: tomorrow,
      createdAt: created,
      updatedAt: created,
    }),
    task({
      id: crypto.randomUUID(),
      title: "Review yesterday's notes",
      notes: "A short look back before school.",
      label: "School",
      domain: "academics",
      priority: "low",
      status: "done",
      durationMin: 15,
      dueDate: today,
      createdAt: created,
      updatedAt: atLocalISO(today, 7, 20),
    }),
    task({
      id: crypto.randomUUID(),
      title: "Log the swim set",
      domain: "swimming",
      priority: "low",
      status: "done",
      durationMin: 10,
      dueDate: yesterday,
      createdAt: created,
      updatedAt: doneAt,
    }),
  ];

  const events: CalendarEvent[] = [
    {
      id: crypto.randomUUID(),
      title: "School",
      notes: "",
      location: "Campus",
      domain: "academics",
      date: today,
      startMin: 8 * 60,
      endMin: 15 * 60,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
    {
      id: crypto.randomUUID(),
      title: "Chemistry study",
      notes: "Sample session. Work the current chapter, then close the book.",
      location: "Library",
      domain: "academics",
      date: today,
      startMin: 15 * 60 + 30,
      endMin: 16 * 60 + 45,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
    {
      id: crypto.randomUUID(),
      title: "Swimming practice",
      notes: "",
      location: "Pool",
      domain: "swimming",
      date: today,
      startMin: 17 * 60,
      endMin: 18 * 60 + 15,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
    {
      id: crypto.randomUUID(),
      title: "Physics revision",
      notes: "Sample block for the problems from the last lesson.",
      location: "Desk",
      domain: "academics",
      date: tomorrow,
      startMin: 16 * 60,
      endMin: 17 * 60 + 15,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
    {
      id: crypto.randomUUID(),
      title: "Gym",
      notes: "",
      location: "Gym",
      domain: "fitness",
      date: tomorrow,
      startMin: 18 * 60,
      endMin: 19 * 60 + 15,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
    {
      id: crypto.randomUUID(),
      title: "Bible study",
      notes: "Sample reading. One chapter, one line noted.",
      location: "Home",
      domain: "faith",
      date: tomorrow,
      startMin: 6 * 60 + 30,
      endMin: 7 * 60,
      sample: true,
      createdAt: created,
      updatedAt: created,
    },
  ];

  const goals: Goal[] = [
    goal({ id: crypto.randomUUID(), title: "Chemistry chapters", area: "academics", current: 2, target: 6, unit: "chapters", createdAt: created, updatedAt: created }),
    goal({ id: crypto.randomUUID(), title: "Security course", area: "career", current: 1, target: 4, unit: "modules", createdAt: created, updatedAt: created }),
    goal({ id: crypto.randomUUID(), title: "Pool sessions", area: "swimming", current: 3, target: 12, unit: "sessions", createdAt: created, updatedAt: created }),
    goal({ id: crypto.randomUUID(), title: "Gym sessions", area: "fitness", current: 2, target: 8, unit: "sessions", createdAt: created, updatedAt: created }),
    goal({ id: crypto.randomUUID(), title: "Bible readings", area: "faith", current: 4, target: 7, unit: "readings", createdAt: created, updatedAt: created }),
    goal({ id: crypto.randomUUID(), title: "Project milestones", area: "personal", current: 1, target: 3, unit: "milestones", createdAt: created, updatedAt: created }),
  ];

  return { tasks, events, goals, settings };
}
