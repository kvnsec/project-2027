// Stage 3.2 tests: the Goals module (project-2027-modules goals records),
// legacy goal copy migration, links, backup v3 round trip and the Goals UI,
// in real Chromium with invented data and isolated profiles.
// Run with `npm run test:stage32`.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";

let server, browser, base;
const contexts = [];

before(async () => {
  server = await createServer({ server: { port: 8210, strictPort: false, host: "127.0.0.1" }, logLevel: "error" });
  await server.listen();
  base = `http://localhost:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const warm = await browser.newPage();
  await warm.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await warm.waitForTimeout(3000);
  await warm.close();
});
after(async () => {
  await Promise.all(contexts.map((c) => c.close()));
  await browser?.close();
  await server?.close();
});

async function profile(options) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(20_000);
  contexts.push(context);
  return context;
}

const ready = (page) =>
  page.waitForFunction(async () => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    return useWorkspace.getState().status === "ready";
  });

const goalsReady = (page) =>
  page.waitForFunction(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    return useGoals.getState().status === "ready";
  });

async function open(context, path = "/settings") {
  const page = await (context ?? (await profile())).newPage();
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  await ready(page);
  return page;
}

async function openGoals(context) {
  const page = await open(context, "/goals");
  await goalsReady(page);
  return page;
}

const act = (page, name, ...args) =>
  page.evaluate(
    async ([name, args]) => {
      const { useWorkspace } = await import("/src/lib/data/workspace.ts");
      return useWorkspace.getState()[name](...args);
    },
    [name, args],
  );

const goalAct = (page, name, ...args) =>
  page.evaluate(
    async ([name, args]) => {
      const { useGoals } = await import("/src/lib/data/goals-store.ts");
      return useGoals.getState()[name](...args);
    },
    [name, args],
  );

const goalsState = (page) =>
  page.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const s = useGoals.getState();
    return {
      status: s.status,
      goals: s.goals,
      links: s.links,
      invalidCount: s.invalidCount,
      migration: s.migration,
      loadError: s.loadError,
    };
  });

const raw = (page) =>
  page.evaluate(async () => {
    const { rawBackup } = await import("/src/lib/data/idb.ts");
    return rawBackup();
  });

const exportText = (page) =>
  page.evaluate(async () => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    return useWorkspace.getState().exportJson();
  });

const importText = (page, text, mode = "replace") =>
  page.evaluate(
    async ([text, mode]) => {
      const { previewBackup } = await import("/src/lib/data/backup.ts");
      const { useWorkspace } = await import("/src/lib/data/workspace.ts");
      const preview = previewBackup(text);
      if (!preview.ok) return { error: preview.error };
      const error = await useWorkspace.getState().applyBackup(preview.preview.parsed, mode);
      return { error };
    },
    [text, mode],
  );

const readLegacyRow = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("project-2027");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("meta", "readonly");
          const get = tx.objectStore("meta").get("goals");
          get.onsuccess = () => {
            db.close();
            resolve(get.result);
          };
          get.onerror = () => {
            db.close();
            reject(get.error);
          };
        };
        req.onerror = () => reject(req.error);
      }),
  );

const writeLegacyRow = (page, value) =>
  page.evaluate(
    (value) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("project-2027");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("meta", "readwrite");
          tx.objectStore("meta").put({ key: "goals", value });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
        req.onerror = () => reject(req.error);
      }),
    value,
  );

const corrupt = (page, database, store, value) =>
  page.evaluate(
    ([database, store, value]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(database);
        req.onsuccess = () => {
          const tx = req.result.transaction(store, "readwrite");
          tx.objectStore(store).put(value);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [database, store, value],
  );

const sorted = (entries) => [...entries].sort((a, b) => String(a.key).localeCompare(String(b.key)));

const fields = (over = {}) => ({
  title: "Invented goal",
  description: "",
  category: "career",
  priority: "medium",
  status: "not_started",
  startDate: null,
  targetDate: null,
  progress: 0,
  ...over,
});

const stamp = "2026-12-20T09:00:00.000Z";

const settingsDoc = {
  displayName: "Stage 3.2",
  note: "",
  theme: "light",
  weekStartsOn: 1,
  sidebarCollapsed: false,
  focus: { taskId: null, durationMin: 25, remainingSec: 1500, running: false, endsAt: null, finished: false },
};

// ---------------------------------------------------------------------------

test("goal records live in the modules database with validation, ids and versions", async () => {
  const page = await open();
  const result = await page.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const db = await import("/src/lib/data/modules-db.ts");
    const readCoreGoals = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("project-2027");
        req.onsuccess = () => {
          const tx = req.result.transaction("meta", "readonly");
          const get = tx.objectStore("meta").get("goals");
          get.onsuccess = () => {
            req.result.close();
            resolve(get.result);
          };
        };
        req.onerror = () => reject(req.error);
      });
    const coreBefore = await readCoreGoals();
    const goal = await repo.createGoal(input.fields);
    const stored = await db.getModuleRecord(goal.id);
    const duplicate = await repo
      .createGoal({ ...input.fields, id: goal.id })
      .then(() => "created")
      .catch((error) => error.name);
    const badDate = await repo
      .createGoal({ ...input.fields, title: "Bad date", startDate: "2026-02-30" })
      .then(() => "created")
      .catch((error) => `${error.name}:${error.message}`);
    const badRange = await repo
      .createGoal({ ...input.fields, title: "Bad range", startDate: "2026-12-10", targetDate: "2026-12-01" })
      .then(() => "created")
      .catch((error) => `${error.name}:${error.message}`);
    const badProgress = await repo
      .createGoal({ ...input.fields, title: "Bad progress", progress: 150 })
      .then(() => "created")
      .catch((error) => error.name);
    const updated = await repo.updateGoal(
      goal.id,
      {
        title: "Edited goal",
        description: "Now described",
        priority: "high",
        status: "in_progress",
        progress: 40,
        startDate: "2026-12-01",
        targetDate: "2027-01-31",
      },
      goal,
    );
    const stale = await repo
      .updateGoal(goal.id, { title: "Stale edit" }, goal)
      .then(() => "updated")
      .catch((error) => error.name);
    const fresh = await repo.getGoal(goal.id);
    const coreAfter = await readCoreGoals();
    const names = (await indexedDB.databases()).map((entry) => entry.name).sort();
    return {
      goal,
      storedModule: stored?.module,
      storedKind: stored?.kind,
      duplicate,
      badDate,
      badRange,
      badProgress,
      updatedVersion: updated.version,
      updatedCreatedAt: updated.createdAt,
      originalCreatedAt: goal.createdAt,
      updatedAt: updated.updatedAt,
      originalUpdatedAt: goal.updatedAt,
      stale,
      freshTitle: fresh?.title,
      freshProgress: fresh?.data.progress,
      coreSame: JSON.stringify(coreBefore) === JSON.stringify(coreAfter),
      names,
    };
  }, { fields: fields({ title: "Invented goal", category: "career" }) });

  assert.ok(result.goal.id.startsWith("goal-"));
  assert.equal(result.goal.module, "goals");
  assert.equal(result.goal.kind, "goal");
  assert.equal(result.goal.version, 1);
  assert.equal(result.goal.data.status, "not_started");
  assert.equal(result.storedModule, "goals");
  assert.equal(result.storedKind, "goal");
  assert.equal(result.duplicate, "ConflictError");
  assert.match(result.badDate, /^ValidationError:/);
  assert.match(result.badRange, /before the start date/);
  assert.equal(result.badProgress, "ValidationError");
  assert.equal(result.updatedVersion, 2);
  assert.equal(result.updatedCreatedAt, result.originalCreatedAt);
  assert.notEqual(result.updatedAt, result.originalUpdatedAt);
  assert.equal(result.stale, "ConflictError");
  assert.equal(result.freshTitle, "Edited goal");
  assert.equal(result.freshProgress, 40);
  assert.equal(result.coreSame, true, "the core database goals row is never touched by goal records");
  assert.ok(result.names.includes("project-2027-modules"));
  for (const name of result.names) {
    assert.ok(
      ["project-2027", "project-2027-modules", "project-2027-recovery", "project-2027-safety"].includes(name),
      `unexpected database ${name}`,
    );
  }
});

test("milestones drive progress and notes can be managed", async () => {
  const page = await open();
  const result = await page.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const schema = await import("/src/lib/data/goals-schema.ts");
    const goal = await repo.createGoal(input.fields);

    let current = await repo.addMilestone(goal.id, "First step", goal);
    const oneUndone = schema.effectiveGoalProgress(current.data);
    current = await repo.addMilestone(goal.id, "Second step", current);
    const twoUndone = schema.effectiveGoalProgress(current.data);
    const firstId = current.data.milestones[0].id;
    const secondId = current.data.milestones[1].id;
    current = await repo.setMilestoneDone(goal.id, firstId, true, current);
    const halfDone = schema.effectiveGoalProgress(current.data);
    const completedAt = current.data.milestones[0].completedAt;
    current = await repo.renameMilestone(goal.id, firstId, "Renamed step", current);
    const renamed = current.data.milestones[0].title;
    const missing = await repo
      .setMilestoneDone(goal.id, "ms-missing", true, current)
      .then(() => "ok")
      .catch((error) => error.name);
    const emptyTitle = await repo
      .addMilestone(goal.id, "   ", current)
      .then(() => "ok")
      .catch((error) => error.name);
    current = await repo.removeMilestone(goal.id, firstId, current);
    const afterRemove = current.data.milestones.map((milestone) => milestone.title);
    const afterRemoveProgress = schema.effectiveGoalProgress(current.data);
    const badProgress = await repo
      .setGoalProgress(goal.id, 101, current)
      .then(() => "ok")
      .catch((error) => error.name);
    current = await repo.setGoalProgress(goal.id, 70, current);
    const manualStored = current.data.progress;
    const milestoneProgressStill = schema.effectiveGoalProgress(current.data);

    current = await repo.addNote(goal.id, "First note", current);
    current = await repo.addNote(goal.id, "Second note", current);
    const noteCount = current.data.notes.length;
    const firstNoteId = current.data.notes[0].id;
    current = await repo.updateNote(goal.id, firstNoteId, "Edited note", current);
    const editedNote = current.data.notes[0].text;
    const emptyNote = await repo
      .addNote(goal.id, "   ", current)
      .then(() => "ok")
      .catch((error) => error.name);
    current = await repo.removeNote(goal.id, firstNoteId, current);
    const remainingNotes = current.data.notes.map((note) => note.text);
    return {
      oneUndone,
      twoUndone,
      halfDone,
      completedAt,
      renamed,
      missing,
      emptyTitle,
      afterRemove,
      afterRemoveProgress,
      badProgress,
      manualStored,
      milestoneProgressStill,
      noteCount,
      editedNote,
      emptyNote,
      remainingNotes,
      secondId,
    };
  }, { fields: fields({ progress: 10 }) });

  assert.equal(result.oneUndone, 0);
  assert.equal(result.twoUndone, 0);
  assert.equal(result.halfDone, 50);
  assert.equal(typeof result.completedAt, "string");
  assert.equal(result.renamed, "Renamed step");
  assert.equal(result.missing, "NotFoundError");
  assert.equal(result.emptyTitle, "ValidationError");
  assert.deepEqual(result.afterRemove, ["Second step"]);
  assert.equal(result.afterRemoveProgress, 0);
  assert.equal(result.badProgress, "ValidationError");
  assert.equal(result.manualStored, 70);
  assert.equal(result.milestoneProgressStill, 0);
  assert.equal(result.noteCount, 2);
  assert.equal(result.editedNote, "Edited note");
  assert.equal(result.emptyNote, "ValidationError");
  assert.deepEqual(result.remainingNotes, ["Second note"]);
});

test("archive, restore and soft delete keep goals recoverable", async () => {
  const page = await open();
  const result = await page.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const db = await import("/src/lib/data/modules-db.ts");
    const goal = await repo.createGoal(input.fields);
    const archived = await repo.archiveGoal(goal.id, goal);
    const withoutArchived = (await repo.listGoals()).some((item) => item.id === goal.id);
    const withArchived = (await repo.listGoals({ includeArchived: true })).some((item) => item.id === goal.id);
    const restored = await repo.restoreGoal(goal.id, archived);
    const deleted = await repo.softDeleteGoal(goal.id, restored);
    const afterDeleteDefault = (await repo.listGoals({ includeArchived: true })).some((item) => item.id === goal.id);
    const afterDeleteAll = (await repo.listGoals({ includeArchived: true, includeDeleted: true })).some(
      (item) => item.id === goal.id,
    );
    const stored = await db.getModuleRecord(goal.id);
    return {
      archivedAt: archived.archivedAt,
      archivedVersion: archived.version,
      withoutArchived,
      withArchived,
      restoredArchivedAt: restored.archivedAt,
      deletedAt: deleted.deletedAt,
      afterDeleteDefault,
      afterDeleteAll,
      storedDeletedAt: stored?.deletedAt,
    };
  }, { fields: fields({ title: "Archivable goal" }) });

  assert.equal(typeof result.archivedAt, "string");
  assert.equal(result.archivedVersion, 2);
  assert.equal(result.withoutArchived, false);
  assert.equal(result.withArchived, true);
  assert.equal(result.restoredArchivedAt, null);
  assert.equal(typeof result.deletedAt, "string");
  assert.equal(result.afterDeleteDefault, false);
  assert.equal(result.afterDeleteAll, true);
  assert.equal(typeof result.storedDeletedAt, "string");
});

test("legacy goals are copied, not moved: every goal is preserved exactly once", async () => {
  const page = await open();
  await act(page, "addGoal", { title: "Invented legacy goal", area: "career", current: "3", target: "4", unit: "steps" });
  const legacyBefore = await readLegacyRow(page);
  assert.equal(legacyBefore.value.length, 7);

  const result = await page.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const migrate = await import("/src/lib/data/goals-migrate.ts");
    await useGoals.getState().hydrate();
    const first = useGoals.getState();
    const firstGoals = first.goals.map((goal) => ({
      id: goal.id,
      title: goal.title,
      data: goal.data,
    }));
    const secondRun = await migrate.migrateLegacyGoals();
    await useGoals.getState().refresh({ migrate: false });
    const afterSecond = useGoals.getState().goals.length;
    const repo = await import("/src/lib/data/goals-repository.ts");
    const all = await repo.listGoals({ includeArchived: true, includeDeleted: true });
    return {
      migration: first.migration,
      firstGoals,
      secondRun,
      afterSecond,
      totalRecords: all.length,
    };
  });

  const legacyGoals = legacyBefore.value;
  assert.equal(result.migration.legacyReadable, true);
  assert.equal(result.migration.legacyCount, 7);
  assert.equal(result.migration.validLegacy, 7);
  assert.equal(result.migration.invalidLegacy, 0);
  assert.equal(result.migration.created, 7);
  assert.equal(result.firstGoals.length, 7);
  for (const legacy of legacyGoals) {
    const copy = result.firstGoals.find((goal) => goal.id === `goal-legacy-${legacy.id}`);
    assert.ok(copy, `copy for legacy goal ${legacy.id}`);
    assert.equal(copy.title, legacy.title);
    assert.equal(copy.data.category, legacy.area);
    assert.deepEqual(copy.data.legacy, legacy);
  }
  const inventedCopy = result.firstGoals.find((goal) => goal.title === "Invented legacy goal");
  assert.equal(inventedCopy.data.progress, 75);
  assert.equal(inventedCopy.data.status, "in_progress");
  assert.equal(inventedCopy.data.priority, "medium");

  assert.equal(result.secondRun.created, 0);
  assert.equal(result.secondRun.alreadyCopied, 7);
  assert.equal(result.afterSecond, 7);
  assert.equal(result.totalRecords, 7);

  const legacyAfter = await readLegacyRow(page);
  assert.deepEqual(legacyAfter, legacyBefore, "the legacy goals row is byte-for-byte unchanged");
});

test("re-running the migration never duplicates, resurrects or overwrites copies", async () => {
  const page = await open();
  await act(page, "addGoal", { title: "Invented legacy goal", area: "career", current: "3", target: "4", unit: "steps" });
  const legacyBefore = await readLegacyRow(page);
  const setup = await page.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const repo = await import("/src/lib/data/goals-repository.ts");
    await useGoals.getState().hydrate();
    const goals = useGoals.getState().goals;
    const invented = goals.find((goal) => goal.title === "Invented legacy goal");
    const others = goals.filter((goal) => goal.id !== invented.id);
    const edited = await repo.updateGoal(invented.id, { title: "Edited copy", status: "on_hold" }, invented);
    const archived = await repo.archiveGoal(others[0].id, others[0]);
    const deleted = await repo.softDeleteGoal(others[1].id, others[1]);
    return {
      editedId: edited.id,
      archivedId: archived.id,
      archivedAt: archived.archivedAt,
      deletedId: deleted.id,
      deletedAt: deleted.deletedAt,
      legacyId: invented.data.legacy.id,
    };
  });

  // Add one unreadable legacy entry without touching the readable ones.
  const withDamaged = [...legacyBefore.value, { id: "legacy-damaged", junk: 1 }];
  await writeLegacyRow(page, withDamaged);

  const check = await page.evaluate(async (input) => {
    const migrate = await import("/src/lib/data/goals-migrate.ts");
    const repo = await import("/src/lib/data/goals-repository.ts");
    const summary = await migrate.migrateLegacyGoals();
    const edited = await repo.getGoal(input.editedId);
    const archived = await repo.getGoal(input.archivedId);
    const deleted = await repo.getGoal(input.deletedId);
    const all = await repo.listGoals({ includeArchived: true, includeDeleted: true });
    const meta = await migrate.readLegacyMigrationState();
    return {
      summary,
      editedTitle: edited?.title,
      editedStatus: edited?.data.status,
      archivedAt: archived?.archivedAt,
      deletedAt: deleted?.deletedAt,
      totalRecords: all.length,
      entryCount: meta?.entries.length ?? 0,
    };
  }, setup);

  assert.equal(check.summary.created, 0);
  assert.equal(check.summary.alreadyCopied, 7);
  assert.equal(check.summary.invalidLegacy, 1);
  assert.equal(check.editedTitle, "Edited copy");
  assert.equal(check.editedStatus, "on_hold");
  assert.equal(check.archivedAt, setup.archivedAt);
  assert.equal(check.deletedAt, setup.deletedAt);
  assert.equal(check.totalRecords, 7);
  assert.equal(check.entryCount, 7, "the unreadable entry is skipped and never copied");
  const legacyNow = await readLegacyRow(page);
  assert.deepEqual(legacyNow, { key: "goals", value: withDamaged });

  // Remove one legacy entry (as a legacy delete or a v2 replace would): its copy is soft-deleted, never hard-removed.
  const remaining = withDamaged.filter((entry) => entry?.id !== setup.legacyId);
  await writeLegacyRow(page, remaining);
  const removed = await page.evaluate(async (input) => {
    const migrate = await import("/src/lib/data/goals-migrate.ts");
    const repo = await import("/src/lib/data/goals-repository.ts");
    const summary = await migrate.migrateLegacyGoals();
    const copy = await repo.getGoal(input.editedId);
    const meta = await migrate.readLegacyMigrationState();
    return {
      summary,
      deletedAt: copy?.deletedAt,
      title: copy?.title,
      metaLegacyIds: (meta?.entries ?? []).map((entry) => entry.legacyId),
    };
  }, setup);
  assert.equal(removed.summary.removed, 1);
  assert.equal(typeof removed.deletedAt, "string");
  assert.equal(removed.title, "Edited copy");
  assert.ok(!removed.metaLegacyIds.includes(setup.legacyId));
  assert.deepEqual(await readLegacyRow(page), { key: "goals", value: remaining });
});

test("v2 replace and v1 import stay compatible with copied legacy goals", async () => {
  const page = await open();
  await goalAct(page, "hydrate");
  assert.equal((await goalsState(page)).goals.length, 6, "six sample legacy goals are copied");

  const v2 = {
    app: "project-2027",
    version: 2,
    tasks: [],
    events: [],
    goals: [
      {
        id: "g-v2",
        title: "Version two goal",
        area: "faith",
        current: 1,
        target: 2,
        unit: "days",
        sample: false,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    settings: settingsDoc,
  };
  const replaced = await importText(page, JSON.stringify(v2), "replace");
  assert.equal(replaced.error, null);
  await page.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().refresh({ migrate: true });
  });
  const legacyAfterV2 = await readLegacyRow(page);
  assert.deepEqual(legacyAfterV2.value.map((goal) => goal.id), ["g-v2"]);
  const afterV2 = await goalsState(page);
  assert.deepEqual(afterV2.goals.map((goal) => goal.title), ["Version two goal"]);
  assert.equal(afterV2.goals[0].id, "goal-legacy-g-v2");
  const storedV2 = await page.evaluate(async () => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const all = await repo.listGoals({ includeArchived: true, includeDeleted: true });
    return {
      total: all.length,
      deleted: all.filter((goal) => goal.deletedAt != null).length,
      active: all.filter((goal) => goal.deletedAt == null && goal.archivedAt == null).length,
    };
  });
  assert.equal(storedV2.total, 7, "the six old copies are kept, not hard-deleted");
  assert.equal(storedV2.deleted, 6);
  assert.equal(storedV2.active, 1);

  const v1 = { app: "project-2027", version: 1, tasks: [], events: [], settings: settingsDoc };
  const importedV1 = await importText(page, JSON.stringify(v1), "replace");
  assert.equal(importedV1.error, null);
  await page.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().refresh({ migrate: true });
  });
  const afterV1 = await goalsState(page);
  assert.deepEqual(afterV1.goals.map((goal) => goal.title), ["Version two goal"]);
  assert.deepEqual((await readLegacyRow(page)).value.map((goal) => goal.id), ["g-v2"]);
});

test("goals link to tasks, events and other goals through the shared link store", async () => {
  const page = await open();
  await act(page, "addTask", {
    title: "Invented linked task",
    notes: "",
    label: "",
    domain: "career",
    priority: "medium",
    durationMin: "",
    dueDate: "",
  });
  await act(page, "addEvent", {
    title: "Invented linked event",
    notes: "",
    location: "",
    domain: "career",
    date: "2026-12-30",
    start: "09:00",
    end: "10:00",
  });
  const result = await page.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const modules = await import("/src/lib/data/modules-db.ts");
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const state = useWorkspace.getState();
    const task = state.tasks.find((item) => item.title === "Invented linked task");
    const event = state.events.find((item) => item.title === "Invented linked event");
    const goal = await repo.createGoal({ ...input.fields });
    const other = await repo.createGoal({ ...input.fields, title: "Other goal" });
    const taskLink = await repo.linkGoal(goal.id, { kind: "task", id: task.id });
    const eventLink = await repo.linkGoal(goal.id, { kind: "event", id: event.id });
    const goalLink = await repo.linkGoal(goal.id, { kind: "goal", id: other.id });
    const links = await repo.listGoalLinks(goal.id);
    const duplicate = await repo
      .linkGoal(goal.id, { kind: "task", id: task.id })
      .then(() => "linked")
      .catch((error) => error.name);
    const missing = await repo
      .linkGoal(goal.id, { kind: "task", id: "task-missing" })
      .then(() => "linked")
      .catch((error) => error.message);
    const self = await repo
      .linkGoal(goal.id, { kind: "goal", id: goal.id })
      .then(() => "linked")
      .catch((error) => error.message);
    await repo.unlinkGoal(taskLink.id);
    const afterUnlink = await repo.listGoalLinks(goal.id);
    const rawLinks = await modules.moduleLinkRepository.list({ includeDeleted: true });
    const unlinkedRow = rawLinks.find((link) => link.id === taskLink.id);

    await useGoals.getState().hydrate();
    const storeGoal = await useGoals.getState().createGoal(input.draft);
    const storeLink = await useGoals.getState().linkGoal(storeGoal.goal.id, { kind: "event", id: event.id });
    const storeLinksAfter = useGoals.getState().links.filter(
      (link) => link.fromId === storeGoal.goal.id || link.toId === storeGoal.goal.id,
    ).length;
    const storeUnlink = await useGoals.getState().unlinkGoal(storeLink.link.id);
    const storeLinksAfterUnlink = useGoals.getState().links.filter(
      (link) => link.fromId === storeGoal.goal.id || link.toId === storeGoal.goal.id,
    ).length;

    return {
      taskRelation: taskLink.relation,
      taskFrom: { d: taskLink.fromDatabase, s: taskLink.fromStore, id: taskLink.fromId },
      taskTo: { d: taskLink.toDatabase, s: taskLink.toStore, id: taskLink.toId },
      eventRelation: eventLink.relation,
      goalRelation: goalLink.relation,
      linkCount: links.length,
      duplicate,
      missing,
      self,
      afterUnlink: afterUnlink.map((link) => link.id),
      unlinkedDeletedAt: unlinkedRow?.deletedAt ?? null,
      storeLinkOk: storeLink.ok,
      storeLinksAfter,
      storeUnlinkOk: storeUnlink.ok,
      storeLinksAfterUnlink,
      goalId: goal.id,
      taskId: task.id,
    };
  }, {
    fields: fields({ title: "Linked goal" }),
    draft: {
      title: "Store linked goal",
      description: "",
      category: "career",
      priority: "medium",
      status: "not_started",
      startDate: "",
      targetDate: "",
      progress: "0",
    },
  });

  assert.equal(result.taskRelation, "tracks");
  assert.deepEqual(result.taskFrom, { d: "modules", s: "records", id: result.goalId });
  assert.deepEqual(result.taskTo, { d: "core", s: "tasks", id: result.taskId });
  assert.equal(result.eventRelation, "scheduled");
  assert.equal(result.goalRelation, "supports");
  assert.equal(result.linkCount, 3);
  assert.equal(result.duplicate, "ConflictError");
  assert.match(result.missing, /does not exist/);
  assert.match(result.self, /cannot be linked to itself/);
  assert.equal(result.afterUnlink.length, 2);
  assert.equal(typeof result.unlinkedDeletedAt, "string", "unlinked rows are soft-deleted, not dropped");
  assert.equal(result.storeLinkOk, true);
  assert.equal(result.storeLinksAfter, 1);
  assert.equal(result.storeUnlinkOk, true);
  assert.equal(result.storeLinksAfterUnlink, 0);
});

test("two tabs: stale goal writes report a conflict and keep the newer edit", async () => {
  const context = await profile();
  const one = await open(context);
  const two = await open(context);

  const created = await one.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.createGoal(input.fields);
  }, { fields: fields({ title: "Shared goal" }) });

  const stale = await two.evaluate(async (id) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.getGoal(id);
  }, created.id);

  const newer = await one.evaluate(async ([id, record]) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.updateGoal(id, { title: "Edited in tab one" }, record);
  }, [created.id, created]);

  const conflict = await two.evaluate(async ([id, record]) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    try {
      await repo.updateGoal(id, { title: "Stale edit from tab two" }, record);
      return "updated";
    } catch (error) {
      return error.name;
    }
  }, [created.id, stale]);

  const final = await one.evaluate(async (id) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.getGoal(id);
  }, created.id);

  assert.equal(newer.version, 2);
  assert.equal(conflict, "ConflictError");
  assert.equal(final.title, "Edited in tab one");
  assert.equal(final.version, 2);

  // Store-level: a write from a tab whose goal list is stale surfaces the conflict and reloads.
  await two.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().hydrate();
    await useGoals.getState().refresh({ migrate: true });
  });
  const hidden = await one.evaluate(async ([id, record]) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.updateGoal(id, { description: "Hidden edit in tab one" }, record);
  }, [created.id, final]);
  assert.equal(hidden.version, 3);

  const storeResult = await two.evaluate(async (id) => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const { goalToDraft } = await import("/src/lib/data/goals-schema.ts");
    const goal = useGoals.getState().goals.find((item) => item.id === id);
    const draft = { ...goalToDraft(goal), title: "Stale store edit" };
    const result = await useGoals.getState().updateGoal(id, draft);
    const after = useGoals.getState().goals.find((item) => item.id === id);
    return {
      ok: result.ok,
      error: result.ok ? "" : result.error,
      title: after?.title,
      description: after?.data.description,
      version: after?.version,
    };
  }, created.id);
  assert.equal(storeResult.ok, false);
  assert.match(storeResult.error, /changed in another tab/);
  assert.equal(storeResult.title, "Edited in tab one");
  assert.equal(storeResult.description, "Hidden edit in tab one");
  assert.equal(storeResult.version, 3);
});

test("unreadable goal records are kept, reported and never overwritten", async () => {
  const page = await open();
  const created = await page.evaluate(async (input) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    return repo.createGoal(input.fields);
  }, { fields: fields({ title: "Healthy goal" }) });
  const damaged = {
    id: "goal-damaged",
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    archivedAt: null,
    version: 1,
    schemaVersion: 1,
    module: "goals",
    kind: "goal",
    title: "Damaged goal",
    data: { progress: 500, category: "nowhere" },
    junk: true,
  };
  await corrupt(page, "project-2027-modules", "records", damaged);

  const result = await page.evaluate(async (input) => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    const repo = await import("/src/lib/data/goals-repository.ts");
    const db = await import("/src/lib/data/modules-db.ts");
    await useGoals.getState().hydrate();
    const state = useGoals.getState();
    let readError = "";
    try {
      await repo.getGoal("goal-damaged");
      readError = "read";
    } catch (error) {
      readError = error.name;
    }
    const healthy = await repo.getGoal(input.createdId);
    const updated = await repo.updateGoal(input.createdId, { title: "Healthy goal edited" }, healthy);
    const stored = await db.getModuleRecord("goal-damaged");
    const before = await (async () => {
      const { rawBackup } = await import("/src/lib/data/idb.ts");
      return rawBackup();
    })();
    const invalidRows = before.modules.stores.records.filter((entry) => entry.key === "goal-damaged");
    return {
      invalidCount: state.invalidCount,
      titles: state.goals.map((goal) => goal.title),
      readError,
      updatedVersion: updated.version,
      stored,
      invalidRow: invalidRows[0] ?? null,
    };
  }, { createdId: created.id });

  assert.equal(result.invalidCount, 1);
  assert.ok(result.titles.includes("Healthy goal") || result.titles.includes("Healthy goal edited"));
  assert.ok(!result.titles.includes("Damaged goal"));
  assert.equal(result.readError, "UnreadableRecordError");
  assert.equal(result.updatedVersion, 2);
  assert.deepEqual(result.stored, damaged, "the unreadable row is unchanged");
  assert.equal(result.invalidRow?.value?.data?.progress, 500);
});

test("goals page: validation, create, search, filter and sort through the interface", async () => {
  const page = await openGoals();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Six sample legacy goals were copied in and shown in the Active view.
  await page.getByRole("tab", { name: /^Active/ }).waitFor();
  assert.match(await page.getByRole("tab", { name: /^Active/ }).innerText(), /6/);
  await page.getByRole("button", { name: "Open goal Chemistry chapters" }).waitFor();

  await page.getByRole("button", { name: "New goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await dialog.getByText("Add a title.").waitFor();

  await dialog.locator("#new-goal-title").fill("Run a half marathon");
  await dialog.locator("#new-goal-description").fill("Build up to 21 km on a steady plan.");
  await dialog.locator("#new-goal-category").selectOption("fitness");
  await dialog.locator("#new-goal-priority").selectOption("high");
  await dialog.locator("#new-goal-status").selectOption("in_progress");
  await dialog.locator("#new-goal-start").fill("2026-12-01");
  await dialog.locator("#new-goal-target").fill("2026-11-01");
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await dialog.getByText("The target date cannot be before the start date.").waitFor();

  await dialog.locator("#new-goal-target").fill("2027-03-01");
  await dialog.locator("#new-goal-progress").fill("150");
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await dialog.getByText("Progress must be a whole number from 0 to 100.").waitFor();
  await dialog.locator("#new-goal-progress").fill("10");
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await dialog.waitFor({ state: "detached" });

  const card = page.getByRole("button", { name: "Open goal Run a half marathon" });
  await card.waitFor();
  assert.match(await card.innerText(), /Fitness/);
  assert.match(await card.innerText(), /High/);
  assert.match(await card.innerText(), /In Progress/);
  assert.match(await card.innerText(), /10%/);
  assert.match(await page.getByRole("tab", { name: /^Active/ }).innerText(), /7/);

  // Search
  await page.getByLabel("Search goals").fill("half marathon");
  await page.getByRole("button", { name: "Open goal Run a half marathon" }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^Open goal / }).count(), 1);
  await page.getByLabel("Search goals").fill("");

  // Filters and empty state
  await page.getByLabel("Priority filter").selectOption("high");
  assert.equal(await page.getByRole("button", { name: /^Open goal / }).count(), 1);
  await page.getByLabel("Category filter").selectOption("faith");
  await page.getByText("No goals match these filters").waitFor();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  assert.equal(await page.getByRole("button", { name: "Open goal Run a half marathon" }).count(), 1);

  // Sorting by title puts the newly created goal after the B/C alphabetical goals.
  await page.getByLabel("Sort goals").selectOption("title");
  const titles = await page.getByRole("button", { name: /^Open goal / }).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("aria-label")?.replace("Open goal ", "")),
  );
  assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })));
  assert.deepEqual(errors, []);
});

test("goals page: detail view with milestones, notes, links, status and views", async () => {
  const page = await openGoals();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await act(page, "addTask", {
    title: "Invented goal task",
    notes: "",
    label: "",
    domain: "fitness",
    priority: "medium",
    durationMin: "",
    dueDate: "",
  });

  const created = await goalAct(page, "createGoal", {
    title: "Swim fifty lengths",
    description: "Three sessions a week.",
    category: "swimming",
    priority: "high",
    status: "in_progress",
    startDate: "2026-12-01",
    targetDate: "2027-02-01",
    progress: "20",
  });
  assert.equal(created.ok, true);

  await page.getByRole("button", { name: "Open goal Swim fifty lengths" }).click();
  await page.getByRole("heading", { name: "Swim fifty lengths" }).waitFor();
  const detail = page.locator('section[aria-labelledby="goal-detail-title"]');
  assert.match(await detail.innerText(), /20%/);

  // Milestones: adding one switches progress to the checklist.
  await page.locator("#goal-milestone-input").fill("Register for race");
  await page.getByRole("button", { name: "Add milestone" }).click();
  await page.getByText("Follows milestones: 0 of 1 done.").waitFor();
  assert.match(await detail.innerText(), /0%/);
  await page.getByRole("checkbox", { name: "Mark Register for race done" }).click();
  await page.getByText("Follows milestones: 1 of 1 done.").waitFor();
  assert.match(await detail.innerText(), /100%/);
  assert.match(await detail.innerText(), /Done \d+ \w+ 2026/);

  await page.locator("#goal-milestone-input").fill("Finish 10k plan");
  await page.getByRole("button", { name: "Add milestone" }).click();
  await page.getByText("Follows milestones: 1 of 2 done.").waitFor();
  assert.match(await detail.innerText(), /50%/);
  await page.getByRole("button", { name: "Remove milestone Finish 10k plan" }).click();
  await page.getByText("Follows milestones: 1 of 1 done.").waitFor();

  // Notes: add, edit, delete.
  await page.locator("#goal-note-input").fill("Week one felt good.");
  await page.getByRole("button", { name: "Add note" }).click();
  await detail.locator("li p").filter({ hasText: "Week one felt good." }).waitFor();
  await page.getByRole("button", { name: "Edit note" }).click();
  await page.getByLabel("Edit note").fill("Week one felt strong.");
  await page.getByRole("button", { name: "Save note" }).click();
  await detail.locator("li p").filter({ hasText: "Week one felt strong." }).waitFor();
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByText("No notes yet.").waitFor();

  // Links: link a task, see it, unlink it.
  await page.locator("#goal-link-task").selectOption({ label: "Invented goal task" });
  await page.getByRole("button", { name: "Link task" }).click();
  await detail.getByText("Invented goal task").waitFor();
  await page.getByRole("button", { name: "Unlink Invented goal task" }).click();
  await detail.getByText("Nothing linked yet.").waitFor();

  // Status change moves the goal to the Completed view.
  await page.getByLabel("Goal status").selectOption("completed");
  await page.getByRole("button", { name: "All goals" }).click();
  await page.getByRole("tab", { name: /^Completed/ }).click();
  await page.getByRole("button", { name: "Open goal Swim fifty lengths" }).waitFor();
  await page.getByRole("tab", { name: /^Active/ }).click();
  assert.equal(await page.getByRole("button", { name: "Open goal Swim fifty lengths" }).count(), 0);

  const stored = await page.evaluate(async (id) => {
    const repo = await import("/src/lib/data/goals-repository.ts");
    const goal = await repo.getGoal(id);
    return { status: goal?.data.status, milestoneDone: goal?.data.milestones[0]?.done, notes: goal?.data.notes.length };
  }, created.goal.id);
  assert.equal(stored.status, "completed");
  assert.equal(stored.milestoneDone, true);
  assert.equal(stored.notes, 0);
  assert.deepEqual(errors, []);
});

test("goals page: archive, restore and delete from the Archived and Completed views", async () => {
  const page = await openGoals();
  const created = await goalAct(page, "createGoal", {
    title: "Archive me later",
    description: "",
    category: "career",
    priority: "low",
    status: "not_started",
    startDate: "",
    targetDate: "",
    progress: "0",
  });
  assert.equal(created.ok, true);
  const id = created.goal.id;

  await page.getByRole("button", { name: "Open goal Archive me later" }).click();
  await page.getByRole("button", { name: "Archive" }).click();
  await page.getByText("This goal is archived. Restore it to bring it back into your active goals.").waitFor();
  await page.getByRole("button", { name: "All goals" }).click();
  await page.getByRole("tab", { name: /^Archived/ }).click();
  await page.getByRole("button", { name: "Open goal Archive me later" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Open goal Archive me later" }).count(), 1);

  await page.getByRole("button", { name: "Open goal Archive me later" }).click();
  await page.getByRole("button", { name: "Restore" }).click();
  await page.getByText("This goal is archived. Restore it to bring it back into your active goals.").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "All goals" }).click();
  await page.getByRole("tab", { name: /^Active/ }).click();
  await page.getByRole("button", { name: "Open goal Archive me later" }).waitFor();
  assert.match(await page.getByRole("tab", { name: /^Archived/ }).innerText(), /0/);

  await page.getByRole("button", { name: "Open goal Archive me later" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete goal" }).click();
  await page.getByRole("tab", { name: /^Active/ }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Open goal Archive me later" }).count(), 0);

  const raw = await page.evaluate(async (id) => {
    const db = await import("/src/lib/data/modules-db.ts");
    const record = await db.getModuleRecord(id);
    return { deletedAt: record?.deletedAt ?? null, module: record?.module };
  }, id);
  assert.equal(typeof raw.deletedAt, "string", "deleting a goal is a soft delete");
  assert.equal(raw.module, "goals");
});

test("goals page: empty states, phone layout and no page errors", async () => {
  const context = await profile({ viewport: { width: 375, height: 800 } });
  const page = await open(context);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const legacy = await page.evaluate(async () => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    return useWorkspace.getState().goals.map((goal) => goal.id);
  });
  for (const id of legacy) await act(page, "deleteGoal", id);

  await page.goto(`${base}/goals`, { waitUntil: "networkidle" });
  await ready(page);
  await goalsReady(page);
  await page.getByText("No active goals yet").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByRole("tab", { name: /^Completed/ }).click();
  await page.getByText("No completed goals yet").waitFor();
  await page.getByRole("tab", { name: /^Archived/ }).click();
  await page.getByText("Nothing is archived").waitFor();
  assert.deepEqual(errors, []);

  // With goals present the phone layout still fits.
  const phone = await openGoals(await profile({ viewport: { width: 375, height: 800 } }));
  await phone.getByRole("button", { name: "Open goal Chemistry chapters" }).waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await phone.getByRole("button", { name: "Open goal Chemistry chapters" }).click();
  await phone.getByRole("heading", { name: "Chemistry chapters" }).waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
});

test("backup v3 carries goal records and leaves legacy goals untouched", async () => {
  const source = await open();
  await act(source, "addGoal", { title: "Legacy kept goal", area: "faith", current: "4", target: "6", unit: "days" });
  await goalAct(source, "hydrate");
  const sourceSetup = await source.evaluate(async () => {
    const schema = await import("/src/lib/data/goals-schema.ts");
    const repo = await import("/src/lib/data/goals-repository.ts");
    const created = await repo.createGoal({
      title: "Invented backup goal",
      description: "Carries milestones and notes",
      category: "personal",
      priority: "high",
      status: "in_progress",
      startDate: "2026-12-01",
      targetDate: "2027-04-01",
      progress: 15,
    });
    let goal = await repo.addMilestone(created.id, "First milestone", created);
    goal = await repo.addMilestone(created.id, "Second milestone", goal);
    goal = await repo.setMilestoneDone(goal.id, goal.data.milestones[0].id, true, goal);
    goal = await repo.addNote(goal.id, "A note carried by the backup", goal);
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().refresh({ migrate: true });
    return { goalId: goal.id, title: goal.title, goal, effective: schema.effectiveGoalProgress(goal.data) };
  });
  const legacySource = await readLegacyRow(source);
  const rawSource = await raw(source);
  const text = await exportText(source);
  const doc = JSON.parse(text);
  assert.equal(doc.version, 3);
  const docGoalsRow = doc.core.stores.meta.find((entry) => entry.key === "goals");
  assert.deepEqual(docGoalsRow.value, legacySource, "legacy goals travel exactly as stored");
  const docGoalRecords = doc.modules.stores.records.filter((entry) => entry.value?.module === "goals" && entry.value?.kind === "goal");
  assert.equal(docGoalRecords.length, 8, "seven legacy copies plus the invented goal");
  const carried = docGoalRecords.find((entry) => entry.key === sourceSetup.goalId);
  assert.ok(carried && carried.value.data.milestones.length === 2);
  assert.equal(carried.value.data.notes[0].text, "A note carried by the backup");
  assert.equal(carried.value.data.legacy, null);

  const target = await open();
  const imported = await importText(target, text, "replace");
  assert.equal(imported.error, null);
  await target.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().refresh({ migrate: true });
  });
  const targetState = await goalsState(target);
  assert.equal(targetState.goals.length, 8);
  const targetGoal = targetState.goals.find((goal) => goal.id === sourceSetup.goalId);
  assert.ok(targetGoal);
  assert.deepEqual(targetGoal.data, sourceSetup.goal.data);
  assert.deepEqual(await readLegacyRow(target), legacySource);
  const rawTarget = await raw(target);
  assert.deepEqual(sorted(rawTarget.stores.meta), sorted(rawSource.stores.meta));
  assert.deepEqual(sorted(rawTarget.modules.stores.records), sorted(rawSource.modules.stores.records));

  // Importing the same file again is idempotent: no duplicated copies.
  const again = await importText(target, text, "replace");
  assert.equal(again.error, null);
  await target.evaluate(async () => {
    const { useGoals } = await import("/src/lib/data/goals-store.ts");
    await useGoals.getState().refresh({ migrate: true });
  });
  assert.equal((await goalsState(target)).goals.length, 8);
});
