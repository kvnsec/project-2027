import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { GOAL_AREA_LABEL, GOAL_AREAS, type GoalArea } from "@/lib/data/types";
import { parseGoalDraft, type GoalDraft } from "@/lib/data/validate";
import { useWorkspace } from "@/lib/data/workspace";

export function GoalForm({
  initial,
  goalId,
  submitLabel,
  onDone,
}: {
  initial: GoalDraft;
  goalId?: string;
  submitLabel: string;
  onDone: () => void;
}) {
  const addGoal = useWorkspace((state) => state.addGoal);
  const updateGoal = useWorkspace((state) => state.updateGoal);
  const [draft, setDraft] = useState<GoalDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const id = goalId ?? "new-goal";

  function set<K extends keyof GoalDraft>(key: K, value: GoalDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseGoalDraft(draft);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setPending(true);
        setError(null);
        const save = goalId ? updateGoal(goalId, draft) : addGoal(draft);
        void save.then((nextError) => {
          setPending(false);
          if (nextError) {
            setError(nextError);
            return;
          }
          onDone();
        });
      }}
    >
      <Field label="Title" htmlFor={`${id}-title`}>
        <Input
          id={`${id}-title`}
          value={draft.title}
          maxLength={140}
          autoComplete="off"
          onChange={(event) => set("title", event.target.value)}
        />
      </Field>
      <Field label="Area" htmlFor={`${id}-area`}>
        <Select id={`${id}-area`} value={draft.area} onChange={(event) => set("area", event.target.value as GoalArea)}>
          <option value="">Choose an area</option>
          {GOAL_AREAS.map((area) => (
            <option key={area} value={area}>
              {GOAL_AREA_LABEL[area]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Progress" htmlFor={`${id}-current`}>
          <Input
            id={`${id}-current`}
            inputMode="numeric"
            value={draft.current}
            onChange={(event) => set("current", event.target.value)}
          />
        </Field>
        <Field label="Target" htmlFor={`${id}-target`}>
          <Input
            id={`${id}-target`}
            inputMode="numeric"
            value={draft.target}
            onChange={(event) => set("target", event.target.value)}
          />
        </Field>
        <Field label="Unit" htmlFor={`${id}-unit`} hint="Chapters, sessions…">
          <Input id={`${id}-unit`} value={draft.unit} maxLength={24} onChange={(event) => set("unit", event.target.value)} />
        </Field>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
