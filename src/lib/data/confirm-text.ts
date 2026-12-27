// Wording for bulk-action dialogs, shared so every screen describes them the same way.
import type { WorkspaceSnapshot } from "@/lib/data/types";
import type { BackupCounts, BackupPreview } from "@/lib/data/backup";
import type { ImportMode } from "@/lib/data/import-flow";

type Records = Pick<WorkspaceSnapshot, "tasks" | "events" | "goals">;

const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const KEPT = "Stored items the app cannot read are kept.";

export function removeSampleText({ tasks, events, goals }: Records): string {
  const sample = (rows: { sample: boolean }[]) => rows.filter((row) => row.sample).length;
  return `Deletes ${n(sample(tasks), "sample task")}, ${n(sample(events), "sample event")} and ${n(sample(goals), "sample goal")}, even ones you edited. Records you added yourself stay.`;
}

export function eraseText({ tasks, events, goals }: Records): string {
  return `Deletes ${n(tasks.length, "task")} and ${n(events.length, "event")}. Your ${n(goals.length, "goal")} and your preferences stay. ${KEPT}`;
}

export function restoreSampleText({ tasks, events, goals }: Records): string {
  const goalLine = goals.length
    ? `Your ${n(goals.length, "goal")} and preferences are not changed.`
    : "You have no goals, so sample goals are added. Preferences are not changed.";
  return `Replaces ${n(tasks.length, "task")} and ${n(events.length, "event")} with sample ones. ${goalLine} ${KEPT}`;
}

/** Description of what a backup import will do, for either mode. */
export function importText(preview: BackupPreview, current: BackupCounts, mode: ImportMode = "replace"): string {
  const file = preview.counts;
  const has = `${n(file.tasks, "task")} and ${n(file.events, "event")}`;
  const now = `${n(current.tasks, "task")} and ${n(current.events, "event")}`;

  if (preview.version === 1 || preview.version === 2) {
    if (preview.version === 1) {
      const kept = `Your ${n(current.goals, "goal")} will be kept.`;
      if (mode === "merge") {
        return `The file has ${has} and no goal list. Merge adds new records and updates matching ones; your ${now}, ${n(current.goals, "goal")} and preferences stay. ${KEPT}`;
      }
      return `The file has ${has} and no goal list. It replaces your ${now} and preferences. ${kept} ${KEPT}`;
    }
    const goalsPhrase = `${n(current.goals, "goal")} and preferences`;
    if (mode === "merge") {
      return `The file has ${has} and ${n(file.goals, "goal")}. Merge adds new records and updates matching ones; your ${now}, ${goalsPhrase} stay. ${KEPT}`;
    }
    return `The file has ${has} and ${n(file.goals, "goal")}. It replaces your ${now}, ${goalsPhrase}. ${KEPT}`;
  }

  const modulesPart = `${n(file.moduleRecords, "module record")} and ${n(file.links, "link")}`;
  const invalidPart = file.invalid ? ` ${n(file.invalid, "record")} in the file cannot be read and will be kept exactly as stored.` : "";
  const currentPart = `${n(current.tasks, "task")}, ${n(current.events, "event")}, ${n(current.goals, "goal")}, ${n(current.moduleRecords, "module record")} and ${n(current.links, "link")}`;
  if (mode === "merge") {
    return `The file has ${has}, ${n(file.goals, "goal")}, ${modulesPart}. Merge adds records that are new and updates matching ones the file has newer; your ${currentPart} that are not in the file stay, and your preferences stay. ${KEPT}${invalidPart}`;
  }
  return `The file has ${has}, ${n(file.goals, "goal")}, ${modulesPart}. Replace puts the file's records in place of your ${currentPart}, and your preferences and theme come from the file. ${KEPT}${invalidPart}`;
}

/** The one-line summary used under the mode switch for version 3 backups. */
export function backupSummaryText(preview: BackupPreview): string {
  const file = preview.counts;
  const parts = [
    `${n(file.tasks, "task")}`,
    `${n(file.events, "event")}`,
    `${n(file.goals, "goal")}`,
    `${n(file.moduleRecords, "module record")}`,
    `${n(file.links, "link")}`,
  ];
  if (file.invalid) parts.push(`${n(file.invalid, "unreadable record")}`);
  return `Backup version ${preview.version}: ${parts.join(", ")}.`;
}
