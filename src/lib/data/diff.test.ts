import assert from "node:assert/strict";
import test from "node:test";
import { mergeList } from "./diff.ts";

const a = { id: "a", n: 1 };
const b = { id: "b", n: 1 };

test("keeps unreadable entries and unknown fields", () => {
  const out = mergeList([{ ...a, extra: true }, { broken: 1 }, null], [a], [{ id: "a", n: 2 }]);
  assert.deepEqual(out, [{ id: "a", n: 2, extra: true }, { broken: 1 }, null]);
});
test("a stale tab keeps records it never saw", () => {
  assert.deepEqual(mergeList([a, b], [a], [{ id: "a", n: 2 }]), [{ id: "a", n: 2 }, b]);
});
test("removes only what this tab removed, and does not revive deletions", () => {
  assert.deepEqual(mergeList([a, b], [a, b], [a]), [a]);
  assert.deepEqual(mergeList([], [a], [{ id: "a", n: 2 }]), []);
});
