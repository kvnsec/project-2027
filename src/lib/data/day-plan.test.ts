import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planDay } from "./day-plan.ts";
import type { CalendarEvent, Task } from "./types.ts";

const today = "2026-12-27";

function task(partial: Pick<Task, "id" | "title" | "priority" | "durationMin" | "dueDate">): Task {
  return {
    notes: "",
    label: "",
    domain: "academics",
    status: "open",
    sample: false,
    createdAt: "2026-12-26T09:00:00.000Z",
    updatedAt: "2026-12-26T09:00:00.000Z",
    ...partial,
  };
}

function event(partial: Pick<CalendarEvent, "id" | "title" | "startMin" | "endMin">): CalendarEvent {
  return {
    notes: "",
    location: "",
    domain: "academics",
    date: today,
    sample: false,
    createdAt: "2026-12-26T09:00:00.000Z",
    updatedAt: "2026-12-26T09:00:00.000Z",
    ...partial,
  };
}

describe("planDay", () => {
  it("keeps events fixed and fills the earliest gap that fits", () => {
    const plan = planDay({
      today,
      nowMin: 16 * 60,
      events: [
        event({ id: "school", title: "School", startMin: 8 * 60, endMin: 15 * 60 }),
        event({ id: "swim", title: "Swimming", startMin: 17 * 60, endMin: 18 * 60 + 15 }),
      ],
      tasks: [
        task({ id: "chem", title: "Chemistry", priority: "high", durationMin: 120, dueDate: today }),
        task({ id: "cyber", title: "Security", priority: "high", durationMin: 45, dueDate: today }),
        task({ id: "later", title: "Tomorrow", priority: "high", durationMin: 30, dueDate: "2026-12-28" }),
      ],
    });

    const chem = plan.blocks.find((block) => block.id === "chem");
    const cyber = plan.blocks.find((block) => block.id === "cyber");
    assert.equal(chem?.startMin, 18 * 60 + 15);
    assert.equal(cyber?.startMin, 16 * 60);
    assert.equal(plan.blocks.some((block) => block.id === "school"), true);
    assert.equal(plan.blocks.some((block) => block.id === "later"), false);
    assert.equal(plan.unplaced.some((item) => item.id === "later"), false);
    assert.equal(plan.freeMin, 60 + (22 * 60 - (18 * 60 + 15)));
  });

  it("reports work that does not fit", () => {
    const plan = planDay({
      today,
      nowMin: 21 * 60,
      events: [],
      tasks: [task({ id: "long", title: "Long", priority: "medium", durationMin: 90, dueDate: today })],
    });
    assert.equal(plan.blocks.length, 0);
    assert.equal(plan.unplaced[0]?.id, "long");
    assert.equal(plan.freeMin, 60);
  });

  it("has no free time after the day window", () => {
    const plan = planDay({ today, nowMin: 22 * 60, events: [], tasks: [] });
    assert.equal(plan.freeMin, 0);
  });
});
