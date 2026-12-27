import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { rawBackup } from "@/lib/data/idb";
import { listSnapshots, sameData, unreadable, type RawBackup, type SnapshotName } from "@/lib/data/safety";
import { todayISO } from "@/lib/data/time";
import { useWorkspace } from "@/lib/data/workspace";

function download(raw: RawBackup, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(raw, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `project-2027-raw-${name}-${todayISO()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function snapshotLabel(name: string): string {
  if (name === "first-run") return "First run";
  if (name.startsWith("before-import")) return "Before an import";
  return "Before a bulk change";
}

export function DataSafety() {
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const goals = useWorkspace((state) => state.goals);
  const settings = useWorkspace((state) => state.settings);
  const available = useWorkspace((state) => state.snapshotsAvailable);
  const recoveryNotice = useWorkspace((state) => state.recoveryNotice);
  const dismissRecoveryNotice = useWorkspace((state) => state.dismissRecoveryNotice);
  const restoreSnapshot = useWorkspace((state) => state.restoreSnapshot);
  const restoreRaw = useWorkspace((state) => state.restoreRaw);
  const [bad, setBad] = useState<string[]>([]);
  const [copies, setCopies] = useState<Awaited<ReturnType<typeof listSnapshots>>>([]);
  const [message, setMessage] = useState("");
  const [confirmCopy, setConfirmCopy] = useState<SnapshotName | null>(null);
  const [pendingRaw, setPendingRaw] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    function check() {
      void rawBackup()
        .then((raw) => current && setBad(unreadable(raw)))
        .catch(() => current && setMessage("Stored items could not be checked."));
      void listSnapshots()
        .then((list) => current && setCopies(list))
        .catch(() => current && setCopies([]));
    }
    check();
    window.addEventListener("focus", check);
    void navigator.storage?.persist?.();
    return () => {
      current = false;
      window.removeEventListener("focus", check);
    };
  }, [tasks, events, goals, settings]);

  async function verify(file: File) {
    try {
      const saved = JSON.parse(await file.text()) as RawBackup;
      setMessage(
        sameData(saved, await rawBackup())
          ? "Verified: the file matches what is stored now."
          : "The file does not match what is stored now. Download a new one.",
      );
    } catch {
      setMessage("That file could not be read.");
    }
  }

  const chosen = copies.find((copy) => copy.name === confirmCopy) ?? null;

  return (
    <Panel title="Data safety">
      {recoveryNotice ? (
        <p className="mb-3 text-sm text-danger" role="alert">
          {recoveryNotice}{" "}
          <Button variant="ghost" className="h-8 px-2" onClick={dismissRecoveryNotice}>
            Dismiss
          </Button>
        </p>
      ) : null}
      <p className="text-sm text-muted">A raw backup copies everything stored, including records the app cannot read.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => void rawBackup().then((raw) => download(raw, "backup"))}>Download raw backup</Button>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-line bg-elevated px-3 text-sm font-medium text-fg focus-within:outline-2">
          Verify a backup file
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void verify(file);
            }}
          />
        </label>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-line bg-elevated px-3 text-sm font-medium text-fg focus-within:outline-2">
          Restore a raw backup
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void file.text().then((text) => setPendingRaw(text));
            }}
          />
        </label>
      </div>
      {!available ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          Safety snapshots are unavailable.
        </p>
      ) : null}
      {copies.length ? (
        <div className="mt-3">
          <p className="text-sm font-medium text-fg">Safety snapshots</p>
          <ul className="mt-1 max-h-48 overflow-y-auto">
            {copies.map(({ name, raw }) => (
              <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm text-muted">
                <span>
                  {snapshotLabel(name)}, {new Date(raw.exportedAt).toLocaleString()} ({raw.stores.tasks.length} tasks,{" "}
                  {raw.stores.events.length} events
                  {raw.modules ? `, ${raw.modules.stores.records.length} module records` : ""})
                </span>
                <span className="flex gap-2">
                  <Button variant="secondary" onClick={() => download(raw, name === "first-run" ? name : "before-replace")}>
                    Download
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirmCopy(name)}>
                    Restore
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-2 text-sm text-fg" role="status">
        {message}
      </p>
      {bad.length ? (
        <p className="mt-2 text-sm text-danger">
          {bad.length} stored item(s) cannot be read. They are kept unchanged: {bad.join(", ")}.
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmCopy != null && chosen != null}
        title="Restore this safety snapshot?"
        body={
          chosen
            ? `Replaces what is stored with this copy: ${chosen.raw.stores.tasks.length} tasks, ${chosen.raw.stores.events.length} events${chosen.raw.modules ? ` and ${chosen.raw.modules.stores.records.length} module records` : ""}. A copy of the current state is saved first. Stored items the app cannot read are not overwritten.`
            : ""
        }
        confirmLabel="Restore"
        danger
        onOpenChange={(open) => !open && setConfirmCopy(null)}
        onConfirm={() => {
          const name = confirmCopy;
          if (!name) return;
          void restoreSnapshot(name).then((error) => {
            if (error) setMessage(error);
          });
        }}
      />
      <ConfirmDialog
        open={pendingRaw != null}
        title="Restore this raw backup?"
        body="Replaces the stored records with this raw copy, including records the app cannot read. A copy of the current state is saved first."
        confirmLabel="Restore raw backup"
        danger
        onOpenChange={(open) => !open && setPendingRaw(null)}
        onConfirm={() => {
          const text = pendingRaw;
          if (!text) return;
          void restoreRaw(text).then((error) => {
            if (error) setMessage(error);
          });
        }}
      />
    </Panel>
  );
}
