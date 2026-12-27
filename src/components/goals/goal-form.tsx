import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import {
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABEL,
  GOAL_PRIORITIES,
  GOAL_PRIORITY_LABEL,
  GOAL_STATUSES,
  GOAL_STATUS_LABEL,
  parseGoalDraft,
  type GoalCategory,
  type GoalDraft,
  type GoalPriority,
  type GoalStatus,
} from "@/lib/data/goals-schema";
import { useGoals } from "@/lib/data/goals-store";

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
  const createGoal = useGoals((state) => state.createGoal);
  const updateGoal = useGoals((state) => state.updateGoal);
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
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parseGoalDraft(draft);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        setPending(true);
        setError(null);
        const save = goalId ? updateGoal(goalId, draft) : createGoal(draft);
        void save.then((result) => {
          setPending(false);
          if (!result.ok) {
            setError(result.error);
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
      <Field label="Description" htmlFor={`${id}-description`} hint="What finishing this goal means.">
        <Textarea
          id={`${id}-description`}
          value={draft.description}
          maxLength={4000}
          onChange={(event) => set("description", event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" htmlFor={`${id}-category`}>
          <Select
            id={`${id}-category`}
            value={draft.category}
            onChange={(event) => set("category", event.target.value as GoalCategory)}
          >
            <option value="">Choose a category</option>
            {GOAL_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {GOAL_CATEGORY_LABEL[category]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Priority" htmlFor={`${id}-priority`}>
          <Select
            id={`${id}-priority`}
            value={draft.priority}
            onChange={(event) => set("priority", event.target.value as GoalPriority)}
          >
            <option value="">Choose a priority</option>
            {GOAL_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {GOAL_PRIORITY_LABEL[priority]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status" htmlFor={`${id}-status`}>
          <Select
            id={`${id}-status`}
            value={draft.status}
            onChange={(event) => set("status", event.target.value as GoalStatus)}
          >
            {GOAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {GOAL_STATUS_LABEL[status]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Progress (%)" htmlFor={`${id}-progress`} hint="Used when there are no milestones.">
          <Input
            id={`${id}-progress`}
            inputMode="numeric"
            value={draft.progress}
            onChange={(event) => set("progress", event.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Start date" htmlFor={`${id}-start`}>
          <Input
            id={`${id}-start`}
            type="date"
            value={draft.startDate}
            onChange={(event) => set("startDate", event.target.value)}
          />
        </Field>
        <Field label="Target date" htmlFor={`${id}-target`}>
          <Input
            id={`${id}-target`}
            type="date"
            value={draft.targetDate}
            onChange={(event) => set("targetDate", event.target.value)}
          />
        </Field>
      </div>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
