import type { CalendarEvent, DomainId, Goal, Task } from "@/lib/data/types";
import {
  emptyEventDraft,
  emptyGoalDraft,
  emptyTaskDraft,
  eventToDraft,
  goalToDraft,
  taskToDraft,
  type EventDraft,
  type GoalDraft,
  type TaskDraft,
} from "@/lib/data/validate";

export function taskDraftFor(task?: Task | null, domain?: DomainId, label = ""): TaskDraft {
  if (task) return taskToDraft(task);
  return emptyTaskDraft(domain ?? "", label);
}

export function eventDraftFor(event?: CalendarEvent | null, domain?: DomainId, date = ""): EventDraft {
  if (event) return eventToDraft(event);
  return emptyEventDraft(domain ?? "", date);
}

export function goalDraftFor(goal?: Goal | null): GoalDraft {
  if (goal) return goalToDraft(goal);
  return emptyGoalDraft();
}
