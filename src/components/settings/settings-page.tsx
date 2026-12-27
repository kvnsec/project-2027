import { DataSafety } from "@/components/settings/data-safety";
import { useEffect, useRef, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { todayISO } from "@/lib/data/time";
import type { ThemePref } from "@/lib/data/types";
import { useWorkspace } from "@/lib/data/workspace";
import { backupSummaryText, eraseText, importText, removeSampleText, restoreSampleText } from "@/lib/data/confirm-text";
import { previewBackup, type BackupCounts, type BackupPreview } from "@/lib/data/backup";
import type { ImportMode } from "@/lib/data/import-flow";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function SettingsPage() {
  const settings = useWorkspace((state) => state.settings);
  const tasks = useWorkspace((state) => state.tasks);
  const events = useWorkspace((state) => state.events);
  const goals = useWorkspace((state) => state.goals);
  const saveSettings = useWorkspace((state) => state.saveSettings);
  const removeSample = useWorkspace((state) => state.removeSample);
  const eraseRecords = useWorkspace((state) => state.eraseRecords);
  const restoreSample = useWorkspace((state) => state.restoreSample);
  const applyBackup = useWorkspace((state) => state.applyBackup);
  const currentCounts = useWorkspace((state) => state.currentCounts);
  const exportJson = useWorkspace((state) => state.exportJson);

  const [name, setName] = useState(settings.displayName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<BackupPreview | null>(null);
  const [pendingCounts, setPendingCounts] = useState<BackupCounts | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>("replace");
  const [confirm, setConfirm] = useState<"sample" | "erase" | "restore" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sampleCount = [...tasks, ...events, ...goals].filter((record) => record.sample).length;
  const records = { tasks, events, goals };

  useEffect(() => {
    setName(settings.displayName);
  }, [settings.displayName]);

  return (
    <div className="fade-in">
      <p className="text-sm text-muted">Settings</p>
      <h1 className="mt-1 font-display text-3xl text-fg md:text-4xl">This device</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Preferences, tasks, and events stay in this browser. Cloud sync is not connected. A JSON backup is the copy you
        can keep.
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel title="Preferences">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void saveSettings({ displayName: name }).then((error) => setNameError(error));
            }}
          >
            <Field label="Name" htmlFor="display-name" hint="Optional. Used only in the greeting." error={nameError}>
              <Input
                id="display-name"
                value={name}
                maxLength={40}
                autoComplete="nickname"
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit">Save name</Button>
            </div>
          </form>
          <div className="mt-2">
            <p className="mb-2 text-sm font-medium text-fg">Theme</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
              {THEMES.map((theme) => {
                const Icon = theme.icon;
                const selected = settings.theme === theme.value;
                return (
                  <button
                    key={theme.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void saveSettings({ theme: theme.value })}
                    className={cn(
                      "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm",
                      selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-bg text-muted",
                    )}
                  >
                    <Icon className="size-4" />
                    {theme.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium text-fg">Week starts</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Week starts">
              {[
                { value: 1 as const, label: "Monday" },
                { value: 0 as const, label: "Sunday" },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.weekStartsOn === option.value}
                  onClick={() => void saveSettings({ weekStartsOn: option.value })}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-lg border text-sm",
                    settings.weekStartsOn === option.value
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-line bg-bg text-muted",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium text-fg">Sidebar</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Sidebar">
              {[
                { value: false, label: "Expanded" },
                { value: true, label: "Collapsed" },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={settings.sidebarCollapsed === option.value}
                  onClick={() => void saveSettings({ sidebarCollapsed: option.value })}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-lg border text-sm",
                    settings.sidebarCollapsed === option.value
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-line bg-bg text-muted",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </Panel>

        <Panel title="Backup">
          <p className="text-sm text-muted">
            {tasks.length} tasks, {events.length} events and {goals.length} goals are on this device.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                void exportJson().then((text) => {
                  const blob = new Blob([text], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `project-2027-${todayISO()}.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                });
              }}
            >
              Export backup
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              Import backup
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void file.text().then(async (text) => {
                  const parsed = previewBackup(text);
                  if (!parsed.ok) {
                    setFileError(parsed.error);
                    setPendingImport(null);
                    return;
                  }
                  const counts = await currentCounts().catch(() => null);
                  setFileError(null);
                  setImportMode("replace");
                  setPendingCounts(counts);
                  setPendingImport(parsed.preview);
                });
              }}
            />
          </div>
          {fileError ? <p className="mt-3 text-sm text-danger">{fileError}</p> : null}
        </Panel>

        <DataSafety />

        <Panel title="Sample data">
          <p className="text-sm text-muted">
            The first open creates a sample day: school until 3 PM, swimming at 5 PM, and a few tasks. Editing a sample
            record keeps the sample mark, so removing samples still deletes it.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={sampleCount === 0} onClick={() => setConfirm("sample")}>
              Remove sample data
            </Button>
            <Button variant="secondary" onClick={() => setConfirm("restore")}>
              Restore sample workspace
            </Button>
          </div>
        </Panel>

        <Panel title="Erase tasks and events">
          <p className="text-sm text-muted">Deletes every task and event. Goals and preferences stay. Export first if you need a copy.</p>
          <Button className="mt-4" variant="danger" onClick={() => setConfirm("erase")}>
            Delete all tasks and events
          </Button>
        </Panel>
      </div>

      <Modal
        open={pendingImport != null}
        title="Import this backup?"
        description={pendingImport ? backupSummaryText(pendingImport) : undefined}
        onOpenChange={(open) => !open && setPendingImport(null)}
      >
        {pendingImport ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Import mode">
              {(
                [
                  { value: "replace" as const, label: "Replace" },
                  { value: "merge" as const, label: "Merge" },
                ]
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={importMode === option.value}
                  onClick={() => setImportMode(option.value)}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-lg border text-sm",
                    importMode === option.value ? "border-accent bg-accent text-accent-fg" : "border-line bg-bg text-muted",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-muted">
              {importText(pendingImport, pendingCounts ?? { tasks: records.tasks.length, events: records.events.length, goals: records.goals.length, moduleRecords: 0, links: 0, invalid: 0 }, importMode)}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setPendingImport(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                className="border border-line"
                onClick={() => {
                  const preview = pendingImport;
                  const mode = importMode;
                  setPendingImport(null);
                  if (!preview) return;
                  void applyBackup(preview.parsed, mode).then((error) => {
                    if (error) setFileError(error);
                  });
                }}
              >
                Import
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
      <ConfirmDialog
        open={confirm === "sample"}
        title="Remove sample data?"
        body={removeSampleText(records)}
        confirmLabel="Remove sample data"
        danger
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void removeSample()}
      />
      <ConfirmDialog
        open={confirm === "restore"}
        title="Restore the sample workspace?"
        body={restoreSampleText(records)}
        confirmLabel="Restore sample"
        danger
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void restoreSample()}
      />
      <ConfirmDialog
        open={confirm === "erase"}
        title="Delete all tasks and events?"
        body={eraseText(records)}
        confirmLabel="Delete all tasks and events"
        danger
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void eraseRecords()}
      />
    </div>
  );
}
