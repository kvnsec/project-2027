import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_GOAL_FILTERS,
  GoalDataSchema,
  effectiveGoalProgress,
  emptyGoalDraft,
  filterAndSortGoals,
  legacyGoalRecordId,
  legacyGoalStatus,
  legacyGoalToData,
  parseGoalDraft,
  summarizeGoals,
  type GoalData,
  type GoalListItem,
} from "./goals-schema.ts";
import type { Goal } from "./types.ts";

const stamp = "2026-12-27T10:00:00.000Z";

function data(partial: Partial<GoalData> = {}): GoalData {
  return {
    description: "",
    category: "academics",
    priority: "medium",
    status: "in_progress",
    startDate: null,
    targetDate: null,
    progress: 25,
    milestones: [],
    notes: [],
    legacy: null,
    ...partial,
  };
}

function item(id: string, partial: { title?: string; data?: Partial<GoalData>; archivedAt?: string | null; deletedAt?: string | null; updatedAt?: string } = {}): GoalListItem {
  return {
    id,
    title: partial.title ?? id,
    createdAt: stamp,
    updatedAt: partial.updatedAt ?? stamp,
    archivedAt: partial.archivedAt ?? null,
    deletedAt: partial.deletedAt ?? null,
    data: data(partial.data),
  };
}

const draft = () => ({ ...emptyGoalDraft(), title: "Read six books", description: "One a month", category: "personal" as const });

describe("goal draft validation", () => {
  it("accepts a valid draft and trims fields", () => {
    const parsed = parseGoalDraft({ ...draft(), title: "  Read six books  ", progress: "40" });
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    assert.equal(parsed.value.title, "Read six books");
    assert.equal(parsed.value.progress, 40);
    assert.equal(parsed.value.status, "not_started");
  });
  it("rejects an empty title, missing category or priority", () => {
    assert.match((parseGoalDraft({ ...draft(), title: "   " }) as { error: string }).error, /Add a title/);
    assert.match((parseGoalDraft({ ...draft(), category: "" }) as { error: string }).error, /category/i);
    assert.match((parseGoalDraft({ ...draft(), priority: "" }) as { error: string }).error, /priority/i);
  });
  it("rejects dates that do not exist and a target before the start", () => {
    assert.match((parseGoalDraft({ ...draft(), startDate: "2026-02-30" }) as { error: string }).error, /valid start date/);
    assert.match((parseGoalDraft({ ...draft(), targetDate: "2026-13-01" }) as { error: string }).error, /valid target date/);
    assert.match(
      (parseGoalDraft({ ...draft(), startDate: "2026-12-10", targetDate: "2026-12-09" }) as { error: string }).error,
      /before the start date/,
    );
    assert.ok(parseGoalDraft({ ...draft(), startDate: "2026-12-10", targetDate: "2026-12-10" }).ok);
  });
  it("rejects progress that is not a whole number from 0 to 100", () => {
    for (const bad of ["-1", "101", "50.5", "abc", ""]) {
      const parsed = parseGoalDraft({ ...draft(), progress: bad });
      assert.equal(parsed.ok, false, `expected ${JSON.stringify(bad)} to fail`);
    }
    assert.ok(parseGoalDraft({ ...draft(), progress: "0" }).ok);
    assert.ok(parseGoalDraft({ ...draft(), progress: "100" }).ok);
  });
});

describe("goal data schema", () => {
  it("rejects out-of-range progress and duplicate milestone or note ids", () => {
    assert.equal(GoalDataSchema.safeParse(data({ progress: 101 })).success, false);
    assert.equal(GoalDataSchema.safeParse(data({ progress: -1 })).success, false);
    assert.equal(GoalDataSchema.safeParse(data({ progress: 10.5 })).success, false);
    const milestone = { id: "ms-1", title: "One", done: false, completedAt: null, createdAt: stamp };
    assert.equal(GoalDataSchema.safeParse(data({ milestones: [milestone, milestone] })).success, false);
    const note = { id: "note-1", text: "Hi", createdAt: stamp, updatedAt: stamp };
    assert.equal(GoalDataSchema.safeParse(data({ notes: [note, note] })).success, false);
  });
  it("rejects a target date before the start date inside stored data", () => {
    const bad = data({ startDate: "2026-12-10", targetDate: "2026-12-01" });
    assert.equal(GoalDataSchema.safeParse(bad).success, false);
  });
});

describe("progress", () => {
  it("uses the manual value when there are no milestones", () => {
    assert.equal(effectiveGoalProgress(data({ progress: 37 })), 37);
  });
  it("uses completed milestones when the goal has any", () => {
    const milestones = [
      { id: "a", title: "A", done: true, completedAt: stamp, createdAt: stamp },
      { id: "b", title: "B", done: false, completedAt: null, createdAt: stamp },
      { id: "c", title: "C", done: false, completedAt: null, createdAt: stamp },
    ];
    assert.equal(effectiveGoalProgress(data({ progress: 90, milestones })), 33);
  });
  it("clamps and rounds", () => {
    assert.equal(effectiveGoalProgress(data({ progress: 0 })), 0);
    assert.equal(effectiveGoalProgress(data({ progress: 100 })), 100);
  });
});

describe("views, filtering and sorting", () => {
  const goals = [
    item("a", { title: "Learn Arabic", data: { category: "personal", priority: "high", status: "in_progress", progress: 20, targetDate: "2027-03-01" }, updatedAt: "2026-12-20T00:00:00.000Z" }),
    item("b", { title: "Finish chemistry", data: { category: "academics", priority: "low", status: "not_started", progress: 0 }, updatedAt: "2026-12-26T00:00:00.000Z" }),
    item("c", { title: "Done goal", data: { category: "academics", priority: "medium", status: "completed", progress: 100 }, updatedAt: "2026-12-25T00:00:00.000Z" }),
    item("d", { title: "Old goal", archivedAt: "2026-12-01T00:00:00.000Z", data: { status: "completed" } }),
    item("e", { title: "Deleted goal", deletedAt: "2026-12-01T00:00:00.000Z" }),
  ];
  it("separates active, completed and archived views", () => {
    const active = filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, view: "active" });
    assert.deepEqual(active.map((goal) => goal.id).sort(), ["a", "b"]);
    const completed = filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, view: "completed" });
    assert.deepEqual(completed.map((goal) => goal.id), ["c"]);
    const archived = filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, view: "archived" });
    assert.deepEqual(archived.map((goal) => goal.id), ["d"]);
  });
  it("filters by search, category, priority and status", () => {
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, search: "chemistry" }).map((goal) => goal.id),
      ["b"],
    );
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, priority: "high" }).map((goal) => goal.id),
      ["a"],
    );
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, status: "not_started" }).map((goal) => goal.id),
      ["b"],
    );
    assert.equal(filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, search: "nothing matches" }).length, 0);
  });
  it("sorts by title, progress, priority and target date", () => {
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, sort: "title" }).map((goal) => goal.id),
      ["b", "a"],
    );
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, sort: "progress" }).map((goal) => goal.id),
      ["a", "b"],
    );
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, sort: "priority" }).map((goal) => goal.id),
      ["a", "b"],
    );
    assert.deepEqual(
      filterAndSortGoals(goals, { ...DEFAULT_GOAL_FILTERS, sort: "target-date" }).map((goal) => goal.id),
      ["a", "b"],
    );
  });
});

describe("summary statistics", () => {
  it("counts active, completed, archived, averages progress and finds overdue goals", () => {
    const goals = [
      item("a", { data: { status: "in_progress", progress: 40, targetDate: "2026-12-01" } }),
      item("b", { data: { status: "not_started", progress: 20, targetDate: "2027-01-01" } }),
      item("c", { data: { status: "completed", progress: 100 } }),
      item("d", { archivedAt: stamp, data: { status: "completed" } }),
      item("e", { deletedAt: stamp }),
    ];
    const summary = summarizeGoals(goals, "2026-12-27");
    assert.equal(summary.active, 2);
    assert.equal(summary.completed, 1);
    assert.equal(summary.archived, 1);
    assert.equal(summary.averageProgress, 30);
    assert.equal(summary.overdue, 1);
    assert.equal(summary.byStatus.in_progress, 1);
  });
});

describe("legacy goal copies", () => {
  const legacy: Goal = {
    id: "g-1",
    title: "Chemistry chapters",
    area: "academics",
    current: 2,
    target: 6,
    unit: "chapters",
    sample: false,
    createdAt: stamp,
    updatedAt: stamp,
  };
  it("derives a stable record id from the legacy id", () => {
    assert.equal(legacyGoalRecordId("g-1"), "goal-legacy-g-1");
    assert.equal(legacyGoalRecordId("g-1"), legacyGoalRecordId("g-1"));
  });
  it("maps count, area and timestamps into goal data and keeps the legacy copy", () => {
    const mapped = legacyGoalToData(legacy);
    assert.equal(mapped.category, "academics");
    assert.equal(mapped.progress, 33);
    assert.equal(mapped.status, "in_progress");
    assert.deepEqual(mapped.legacy, legacy);
    assert.deepEqual(mapped.milestones, []);
    assert.deepEqual(mapped.notes, []);
  });
  it("derives not started / in progress / completed from the count", () => {
    assert.equal(legacyGoalStatus({ current: 0, target: 5 }), "not_started");
    assert.equal(legacyGoalStatus({ current: 1, target: 5 }), "in_progress");
    assert.equal(legacyGoalStatus({ current: 5, target: 5 }), "completed");
  });
});
