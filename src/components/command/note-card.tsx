import { useEffect, useState } from "react";
import { useWorkspace } from "@/lib/data/workspace";

export function NoteCard() {
  const note = useWorkspace((state) => state.settings.note);
  const saveSettings = useWorkspace((state) => state.saveSettings);
  const [value, setValue] = useState(note);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(note);
  }, [note]);

  return (
    <section className="surface flex h-full min-w-0 flex-col p-4 sm:p-5" aria-labelledby="note-heading">
      <h2 id="note-heading" className="text-base font-semibold tracking-tight text-fg">
        Note
      </h2>
      <p className="mt-1 text-sm text-muted">A line you keep on this device. It is not generated.</p>
      <textarea
        aria-label="Personal note"
        value={value}
        maxLength={160}
        rows={3}
        placeholder="Write a line for today"
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() === note) return;
          void saveSettings({ note: value }).then((next) => setError(next));
        }}
        className="mt-3 w-full flex-1 resize-none rounded-2xl border border-line bg-bg px-3 py-3 text-sm text-fg placeholder:text-faint"
      />
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </section>
  );
}
