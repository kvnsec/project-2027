import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/lib/data/workspace";

export function LoadingState() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-live="polite">
      <div className="h-4 w-40 rounded-lg bg-subtle" />
      <div className="h-10 w-64 max-w-full rounded-lg bg-subtle" />
      <div className="grid grid-cols-3 gap-2">
        <div className="h-20 rounded-3xl bg-subtle" />
        <div className="h-20 rounded-3xl bg-subtle" />
        <div className="h-20 rounded-3xl bg-subtle" />
      </div>
      <div className="h-56 rounded-3xl bg-subtle" />
      <p className="text-sm text-muted">Opening the workspace on this device…</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-3xl border border-line bg-elevated p-4">
      <h1 className="font-display text-3xl text-fg">The workspace did not open</h1>
      <p className="mt-2 max-w-lg text-sm text-muted">{message}</p>
      <Button className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function WorkspaceGate({ children }: { children: ReactNode }) {
  const status = useWorkspace((state) => state.status);
  const loadError = useWorkspace((state) => state.loadError);
  const saveError = useWorkspace((state) => state.saveError);
  const hydrate = useWorkspace((state) => state.hydrate);
  const dismiss = useWorkspace((state) => state.dismissSaveError);
  const snapshotsAvailable = useWorkspace((state) => state.snapshotsAvailable);

  if (status === "loading") return <LoadingState />;
  if (status === "error") {
    return <ErrorState message={loadError ?? "Could not open the workspace."} onRetry={() => void hydrate()} />;
  }

  return (
    <>
      {!snapshotsAvailable ? (
        <p className="mb-4 rounded-3xl border border-line bg-elevated p-4 text-sm text-danger" role="status">
          Safety snapshots are unavailable. You can keep working, but bulk actions (import, restore, remove sample,
          delete all) are blocked. Download a raw backup from Settings.
        </p>
      ) : null}
      {saveError ? (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-3xl border border-line bg-elevated p-4">
          <p className="text-sm text-danger">{saveError}</p>
          <Button variant="ghost" onClick={dismiss}>
            Dismiss
          </Button>
        </div>
      ) : null}
      {children}
    </>
  );
}
