import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useWorkspace } from "@/lib/data/workspace";
import type { FocusState } from "@/lib/data/types";
import { cn } from "@/lib/utils";

const DURATIONS = [15, 25, 50] as const;

function formatRemain(total: number): string {
  const safe = Math.max(0, total);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function secondsToRun(focus: FocusState): number {
  if (focus.finished || focus.remainingSec <= 0) return focus.durationMin * 60;
  return focus.remainingSec;
}

export function FocusTimer({ kick = 0 }: { kick?: number }) {
  const focus = useWorkspace((state) => state.settings.focus);
  const tasks = useWorkspace((state) => state.tasks);
  const saveSettings = useWorkspace((state) => state.saveSettings);
  const setTaskStatus = useWorkspace((state) => state.setTaskStatus);
  const [now, setNow] = useState(() => Date.now());
  const finishedLock = useRef(false);
  const seenKick = useRef(kick);

  useEffect(() => {
    if (!focus.running || focus.endsAt == null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [focus.running, focus.endsAt]);

  const remaining =
    focus.running && focus.endsAt != null ? Math.max(0, Math.ceil((focus.endsAt - now) / 1000)) : focus.remainingSec;

  useEffect(() => {
    const elapsed = focus.running && focus.endsAt != null && remaining === 0;
    if (!elapsed) {
      finishedLock.current = false;
      return;
    }
    if (finishedLock.current) return;
    finishedLock.current = true;
    void saveSettings({
      focus: { ...focus, running: false, remainingSec: 0, endsAt: null, finished: true },
    });
  }, [remaining, focus, saveSettings]);

  useEffect(() => {
    if (kick === seenKick.current) return;
    seenKick.current = kick;
    if (focus.running) return;
    const seconds = secondsToRun(focus);
    void saveSettings({
      focus: {
        ...focus,
        remainingSec: seconds,
        running: true,
        endsAt: Date.now() + seconds * 1000,
        finished: false,
      },
    });
  }, [kick, focus, saveSettings]);

  const openTasks = tasks.filter((task) => task.status === "open");
  const linked = tasks.find((task) => task.id === focus.taskId) ?? null;
  const missing = focus.taskId != null && linked == null;
  const choices = linked && !openTasks.some((task) => task.id === linked.id) ? [linked, ...openTasks] : openTasks;

  function patch(next: FocusState) {
    void saveSettings({ focus: next });
  }

  function start() {
    const seconds = secondsToRun(focus);
    patch({
      ...focus,
      remainingSec: seconds,
      running: true,
      endsAt: Date.now() + seconds * 1000,
      finished: false,
    });
  }

  function pause() {
    const left = focus.endsAt != null ? Math.max(0, Math.round((focus.endsAt - Date.now()) / 1000)) : focus.remainingSec;
    patch({ ...focus, running: false, remainingSec: left, endsAt: null, finished: false });
  }

  function reset() {
    patch({
      ...focus,
      running: false,
      remainingSec: focus.durationMin * 60,
      endsAt: null,
      finished: false,
    });
  }

  const status = focus.running ? "Running" : focus.finished ? "Session complete" : "Ready";

  return (
    <section
      id="focus-session"
      className="flex h-full min-w-0 flex-col rounded-[1.75rem] bg-focus p-4 text-focus-fg sm:p-5"
      aria-labelledby="focus-heading"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="focus-heading" className="text-base font-semibold tracking-tight">
          Focus
        </h2>
        <p className="text-xs">{status}</p>
      </div>

      <p className="mt-6 font-mono text-6xl leading-none tabular-nums" aria-hidden>
        {formatRemain(remaining)}
      </p>
      <p className="sr-only">
        {status}. {formatRemain(remaining)} remaining.
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Focus length">
        {DURATIONS.map((minutes) => {
          const selected = focus.durationMin === minutes;
          return (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={focus.running}
              onClick={() =>
                patch({
                  ...focus,
                  durationMin: minutes,
                  remainingSec: minutes * 60,
                  endsAt: null,
                  finished: false,
                  running: false,
                })
              }
              className={cn(
                "h-11 rounded-full border text-sm disabled:opacity-50",
                selected ? "border-focus-fg bg-focus-fg text-focus" : "border-focus-fg/40 bg-transparent text-focus-fg",
              )}
            >
              {minutes} min
            </button>
          );
        })}
      </div>

      <label className="mt-4 block text-sm" htmlFor="focus-task">
        Current task
      </label>
      <select
        id="focus-task"
        className="mt-1.5 h-11 w-full rounded-xl border border-focus-fg/40 bg-transparent px-3 text-sm text-focus-fg"
        value={linked ? linked.id : ""}
        onChange={(event) => patch({ ...focus, taskId: event.target.value || null })}
      >
        <option value="">No task</option>
        {choices.map((task) => (
          <option key={task.id} value={task.id}>
            {task.title}
            {task.status === "done" ? " (done)" : ""}
          </option>
        ))}
      </select>
      {missing ? <p className="mt-1 text-xs">The linked task was removed.</p> : null}
      {focus.finished ? <p className="mt-2 text-sm">Session complete.</p> : null}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {focus.running ? (
          <button
            type="button"
            onClick={pause}
            className="flex size-14 items-center justify-center rounded-full bg-focus-fg text-focus"
            aria-label="Pause"
          >
            <Pause className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            className="flex size-14 items-center justify-center rounded-full bg-focus-fg text-focus"
            aria-label={secondsToRun(focus) === focus.durationMin * 60 ? "Start" : "Resume"}
          >
            <Play className="size-5" />
          </button>
        )}
        <button
          type="button"
          onClick={reset}
          className="flex h-11 items-center gap-2 rounded-full border border-focus-fg/40 px-4 text-sm"
        >
          <RotateCcw className="size-4" />
          Reset
        </button>
        {linked && linked.status === "open" ? (
          <button
            type="button"
            onClick={() => void setTaskStatus(linked.id, "done")}
            className="flex h-11 items-center rounded-full border border-focus-fg/40 px-4 text-sm"
          >
            Mark done
          </button>
        ) : null}
      </div>
    </section>
  );
}
