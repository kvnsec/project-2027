import { Monitor, Moon, Sun } from "lucide-react";
import { useWorkspace } from "@/lib/data/workspace";
import type { ThemePref } from "@/lib/data/types";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeToggle({ collapsed = false }: { collapsed?: boolean }) {
  const theme = useWorkspace((state) => state.settings.theme);
  const ready = useWorkspace((state) => state.status) === "ready";
  const saveSettings = useWorkspace((state) => state.saveSettings);
  const current = OPTIONS.find((option) => option.value === theme) ?? OPTIONS[2];

  if (collapsed) {
    const Icon = current.icon;
    const next = OPTIONS[(OPTIONS.findIndex((option) => option.value === theme) + 1) % OPTIONS.length];
    return (
      <button
        type="button"
        disabled={!ready}
        aria-label={`Theme is ${current.label}. Switch to ${next.label}.`}
        title={`Theme: ${current.label}`}
        onClick={() => void saveSettings({ theme: next.value })}
        className="flex size-11 items-center justify-center rounded-xl text-muted hover:bg-subtle hover:text-fg disabled:opacity-50"
      >
        <Icon className="size-5" strokeWidth={1.75} />
      </button>
    );
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl bg-subtle p-1">
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const selected = theme === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!ready}
            aria-label={option.label}
            title={option.label}
            onClick={() => void saveSettings({ theme: option.value })}
            className={cn(
              "flex h-11 items-center justify-center rounded-lg disabled:opacity-50",
              selected ? "bg-elevated text-fg shadow-sm" : "text-muted hover:text-fg",
            )}
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}
