/**
 * Import journal: a small record kept in its own database
 * (`project-2027-recovery`) while an import (or a snapshot restore) spans the
 * core database, the modules database and the theme key.
 *
 * IndexedDB cannot make one transaction span three databases, so the journal
 * is written before the first write and cleared only after the last one. A
 * pending entry left behind by a closed tab is picked up on the next start.
 */
import { openIndexedDatabase, done, runTransaction, RECOVERY_DB_NAME, RECOVERY_DB_VERSION } from "@/lib/data/database";

export type JournalPhase = "prepared" | "core" | "modules" | "theme" | "done";
export type JournalStatus = "pending" | "complete" | "rolled-back" | "recovered" | "failed";

export type ImportJournal = {
  id: string;
  status: JournalStatus;
  phase: JournalPhase;
  startedAt: string;
  updatedAt: string;
  /** What the operation was, for the recovery notice: "import", "restore" … */
  kind: string;
  mode: string;
  backupVersion: number;
  /** Safety snapshot holding the state from before the operation. */
  snapshotName: string;
  error?: string | null;
};

function upgradeRecovery(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains("journal")) {
    db.createObjectStore("journal", { keyPath: "id" });
  }
}

export function openRecoveryDatabase(): Promise<IDBDatabase> {
  return openIndexedDatabase(RECOVERY_DB_NAME, RECOVERY_DB_VERSION, upgradeRecovery);
}

export function newJournal(options: {
  kind: string;
  mode: string;
  backupVersion: number;
  snapshotName: string;
}): ImportJournal {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    status: "pending",
    phase: "prepared",
    startedAt: now,
    updatedAt: now,
    kind: options.kind,
    mode: options.mode,
    backupVersion: options.backupVersion,
    snapshotName: options.snapshotName,
    error: null,
  };
}

export async function putJournal(entry: ImportJournal): Promise<void> {
  const db = await openRecoveryDatabase();
  await runTransaction(db, ["journal"], "readwrite", (tx) => {
    tx.objectStore("journal").put(entry);
  });
}

export async function readJournal(id: string): Promise<ImportJournal | undefined> {
  const db = await openRecoveryDatabase();
  return runTransaction(db, ["journal"], "readonly", async (tx) => (await done(tx.objectStore("journal").get(id))) as ImportJournal | undefined);
}

export async function listJournals(): Promise<ImportJournal[]> {
  const db = await openRecoveryDatabase();
  return runTransaction(db, ["journal"], "readonly", async (tx) => (await done(tx.objectStore("journal").getAll())) as ImportJournal[]);
}

export async function listPendingJournals(): Promise<ImportJournal[]> {
  const entries = await listJournals();
  return entries.filter((entry) => entry.status === "pending");
}

export async function clearJournal(id: string): Promise<void> {
  const db = await openRecoveryDatabase();
  await runTransaction(db, ["journal"], "readwrite", (tx) => {
    tx.objectStore("journal").delete(id);
  });
}
