// Stage 3.1 regression tests: modules database, repositories, backup v3 and
// import/recovery, in real Chromium with invented data and isolated profiles.
// Run with `npm run test:stage31`.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";

let server, browser, base;
const contexts = [];

before(async () => {
  server = await createServer({ server: { port: 8200, strictPort: false, host: "127.0.0.1" }, logLevel: "error" });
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

async function open(context) {
  const page = await (context ?? (await profile())).newPage();
  await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await ready(page);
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

const state = (page) =>
  page.evaluate(async () => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    const s = useWorkspace.getState();
    return { tasks: s.tasks, events: s.events, goals: s.goals, settings: s.settings, recoveryNotice: s.recoveryNotice };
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

const snapshotName = "before-replace:test-snapshot";

const sorted = (entries) =>
  [...entries].sort((a, b) => String(a.key).localeCompare(String(b.key)));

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

// ---------------------------------------------------------------------------

test("the modules database is separate and the core database stays at version 1", async () => {
  const page = await open();
  const info = await page.evaluate(async () => {
    const names = await indexedDB.databases();
    const byName = Object.fromEntries(names.map((entry) => [entry.name, entry.version]));
    const core = await new Promise((resolve, reject) => {
      const req = indexedDB.open("project-2027");
      req.onsuccess = () => {
        const db = req.result;
        const stores = [...db.objectStoreNames].sort();
        const version = db.version;
        db.close();
        resolve({ version, stores });
      };
      req.onerror = () => reject(req.error);
    });
    return { byName, core };
  });
  assert.equal(info.core.version, 1);
  assert.deepEqual(info.core.stores, ["events", "meta", "tasks"]);
  assert.equal(info.byName["project-2027"], 1);
  assert.equal(info.byName["project-2027-modules"], 1);

  // Invented module records get their own database, never touching core.
  const created = await page.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    const record = await modules.createModuleRecord({ module: "academics", kind: "note", title: "Invented note", data: { pages: [1, 2] } });
    const names = await indexedDB.databases();
    return { id: record.id, names: names.map((entry) => entry.name) };
  });
  assert.ok(created.id);
  assert.ok(created.names.includes("project-2027-modules"));
});

test("shared repository: validation, archive, restore, soft delete, links", async () => {
  const page = await open();
  const result = await page.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    const first = await modules.createModuleRecord({ module: "career", kind: "course", title: "Invented course", data: {} });
    const second = await modules.createModuleRecord({ module: "career", kind: "lesson", title: "Invented lesson", data: {} });

    const link = await modules.createModuleLink({
      relation: "covers",
      from: { database: "modules", store: "records", id: first.id },
      to: { database: "modules", store: "records", id: second.id },
    });
    const links = await modules.listLinksFor({ database: "modules", store: "records", id: first.id });
    const duplicate = await modules
      .createModuleLink({
        relation: "covers",
        from: { database: "modules", store: "records", id: first.id },
        to: { database: "modules", store: "records", id: second.id },
      })
      .then(() => "created")
      .catch((error) => error.name);
    const missingEndpoint = await modules
      .createModuleLink({
        relation: "covers",
        from: { database: "modules", store: "records", id: first.id },
        to: { database: "modules", store: "records", id: "no-such-record" },
      })
      .then(() => "created")
      .catch((error) => error.message);

    const badModule = await modules
      .createModuleRecord({ module: "not-a-module", kind: "x" })
      .then(() => "created")
      .catch((error) => error.name);

    const archived = await modules.archiveModuleRecord(first.id, first);
    const afterArchive = await modules.listModuleRecords("career");
    const withArchived = await modules.listModuleRecords("career", { includeArchived: true });
    const restored = await modules.restoreModuleRecord(first.id, archived);
    const softDeleted = await modules.softDeleteModuleRecord(second.id, second);
    const afterDelete = await modules.listModuleRecords("career");
    const restoredDelete = await modules.restoreModuleRecord(second.id, softDeleted);

    return {
      linkRelation: link.relation,
      linkCount: links.length,
      duplicate,
      missingEndpoint,
      badModule,
      archivedAt: archived.archivedAt,
      archivedVersion: archived.version,
      afterArchive: afterArchive.map((r) => r.id),
      withArchived: withArchived.map((r) => r.id),
      restoredArchivedAt: restored.archivedAt,
      deletedAt: softDeleted.deletedAt,
      afterDelete: afterDelete.map((r) => r.id),
      restoredDeletedAt: restoredDelete.deletedAt,
      firstId: first.id,
      secondId: second.id,
    };
  });
  assert.equal(result.linkRelation, "covers");
  assert.equal(result.linkCount, 1);
  assert.equal(result.duplicate, "ConflictError");
  assert.match(result.missingEndpoint, /does not exist/);
  assert.equal(result.badModule, "ZodError");
  assert.equal(typeof result.archivedAt, "string");
  assert.equal(result.archivedVersion, 2);
  assert.deepEqual(result.afterArchive, [result.secondId]);
  assert.equal(result.withArchived.length, 2);
  assert.equal(result.restoredArchivedAt, null);
  assert.equal(typeof result.deletedAt, "string");
  assert.deepEqual(result.afterDelete, [result.firstId]);
  assert.equal(result.restoredDeletedAt, null);
});

test("two tabs: a stale archive reports a conflict and keeps the newer edit", async () => {
  const context = await profile();
  const one = await open(context);
  const two = await open(context);

  const created = await one.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    return modules.createModuleRecord({ module: "projects", kind: "milestone", title: "Invented milestone", data: {} });
  });
  const staleInTwo = await two.evaluate(async (id) => {
    const modules = await import("/src/lib/data/modules-db.ts");
    return modules.getModuleRecord(id);
  }, created.id);

  const newer = await one.evaluate(async ([id, record]) => {
    const modules = await import("/src/lib/data/modules-db.ts");
    return modules.updateModuleRecord(id, { title: "Edited in tab one" }, record);
  }, [created.id, created]);

  const conflict = await two.evaluate(async ([id, record]) => {
    const modules = await import("/src/lib/data/modules-db.ts");
    try {
      await modules.archiveModuleRecord(id, record);
      return "no conflict";
    } catch (error) {
      return error.name;
    }
  }, [created.id, staleInTwo]);

  const final = await one.evaluate(async (id) => {
    const modules = await import("/src/lib/data/modules-db.ts");
    return modules.getModuleRecord(id);
  }, created.id);

  assert.equal(newer.version, 2);
  assert.equal(conflict, "ConflictError");
  assert.equal(final.title, "Edited in tab one");
  assert.equal(final.archivedAt, null);
});

test("version 3 backup round trip is exact, invalid records included", async () => {
  const source = await open();
  await act(
    source,
    "addTask",
    { title: "Invented round-trip task", notes: "notes", label: "lab", domain: "academics", priority: "high", durationMin: "30", dueDate: "" },
  );
  await act(source, "addGoal", { title: "Invented goal", area: "faith", current: "2", target: "5", unit: "days" });
  await act(source, "saveSettings", { displayName: "Round Trip", theme: "dark" });
  await source.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    const a = await modules.createModuleRecord({ module: "languages", kind: "lesson", title: "Invented lesson", data: { minutes: 20 } });
    const b = await modules.createModuleRecord({ module: "languages", kind: "word", title: "Invented word", data: {} });
    await modules.createModuleLink({
      relation: "practises",
      from: { database: "modules", store: "records", id: a.id },
      to: { database: "modules", store: "records", id: b.id },
    });
  });
  await corrupt(source, "project-2027", "tasks", { id: "damaged-task", junk: 1 });
  await corrupt(source, "project-2027-modules", "records", { id: "damaged-record", junk: 2 });

  const text = await exportText(source);
  const doc = JSON.parse(text);
  assert.equal(doc.app, "project-2027");
  assert.equal(doc.version, 3);
  assert.ok(doc.createdAt && doc.exportedAt && doc.backupId);
  assert.ok(doc.core.stores.tasks.some((entry) => entry.key === "damaged-task"));
  assert.ok(doc.modules.stores.records.some((entry) => entry.key === "damaged-record"));
  assert.ok(doc.invalid.count >= 2);
  assert.equal(doc.localStorage["p2027-theme"], "dark");
  assert.ok(doc.metadata.flags);
  assert.ok(doc.metadata.counts);

  const before = await raw(source);
  const sourceState = await state(source);
  const target = await open();
  const result = await importText(target, text, "replace");
  assert.equal(result.error, null);
  const after = await raw(target);

  assert.deepEqual(sorted(after.stores.tasks), sorted(before.stores.tasks));
  assert.deepEqual(sorted(after.stores.events), sorted(before.stores.events));
  assert.deepEqual(sorted(after.stores.meta), sorted(before.stores.meta));
  assert.deepEqual(sorted(after.modules.stores.records), sorted(before.modules.stores.records));
  assert.deepEqual(sorted(after.modules.stores.links), sorted(before.modules.stores.links));
  assert.equal(after.localStorage["p2027-theme"], "dark");
  const targetState = await state(target);
  assert.equal(targetState.settings.displayName, "Round Trip");
  assert.ok(targetState.tasks.some((t) => t.title === "Invented round-trip task"));
  assert.deepEqual(
    targetState.tasks.map((t) => t.id).sort(),
    sourceState.tasks.map((t) => t.id).sort(),
  );

  // Importing the same file again (identical unreadable rows included) must not be refused.
  const again = await importText(target, text, "replace");
  assert.equal(again.error, null);
});

test("a backup is previewed before anything changes and merge mode keeps local data", async () => {
  const source = await open();
  await act(source, "addTask", {
    title: "From the file",
    notes: "",
    label: "",
    domain: "career",
    priority: "low",
    durationMin: "",
    dueDate: "",
  });
  const sourceTask = (await state(source)).tasks.find((t) => t.title === "From the file");
  const text = await exportText(source);

  const target = await open();
  await act(target, "addTask", {
    title: "Only on this device",
    notes: "",
    label: "",
    domain: "career",
    priority: "low",
    durationMin: "",
    dueDate: "",
  });
  await act(target, "saveSettings", { displayName: "Local name" });

  const preview = await target.evaluate(async (raw) => {
    const { previewBackup } = await import("/src/lib/data/backup.ts");
    const result = previewBackup(raw);
    return result.ok ? { version: result.preview.version, counts: result.preview.counts } : { error: result.error };
  }, text);
  assert.equal(preview.version, 3);
  assert.ok(preview.counts.tasks >= 1);

  // The dialog shows the preview and lets Merge be picked (default Replace).
  await target.locator('input[type="file"]').first().setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  const dialog = target.getByRole("dialog");
  const dialogText = await dialog.innerText();
  assert.match(dialogText, /Backup version 3:/);
  await dialog.getByRole("radio", { name: "Merge" }).click();
  assert.match(await dialog.innerText(), /Merge adds records that are new/);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await target.waitForTimeout(600);

  const merged = await state(target);
  assert.equal(merged.settings.displayName, "Local name");
  assert.ok(merged.tasks.some((t) => t.title === "Only on this device"));
  assert.ok(merged.tasks.some((t) => t.id === sourceTask.id && t.title === "From the file"));
});

test("merge updates a matching record only when the file's copy is newer", async () => {
  const createdAt = "2026-02-01T00:00:00.000Z";
  const target = await open();
  const settings = (await state(target)).settings;
  const base = { id: "shared-task", title: "Old title", notes: "", label: "", domain: "career", priority: "low", status: "open", durationMin: null, dueDate: null, sample: false, createdAt, updatedAt: createdAt };
  const makeBackup = (updatedAt) =>
    JSON.stringify({
      app: "project-2027",
      version: 3,
      exportedAt: createdAt,
      createdAt,
      backupId: "invented-backup",
      core: {
        database: "project-2027",
        version: 1,
        stores: {
          tasks: [{ key: "shared-task", value: { ...base, updatedAt } }],
          events: [],
          meta: [
            { key: "settings", value: { key: "settings", value: settings } },
            { key: "goals", value: { key: "goals", value: [] } },
          ],
        },
      },
      modules: { database: "project-2027-modules", version: 1, stores: { records: [], links: [], meta: [] } },
      localStorage: { "p2027-theme": "light" },
      invalid: { count: 0, records: [] },
      metadata: {},
    });

  // Seed the target with the same task, newer than the incoming "old" copy.
  await corrupt(target, "project-2027", "tasks", base);
  const older = makeBackup("2026-01-15T00:00:00.000Z");
  await importText(target, older, "merge");
  let current = (await state(target)).tasks.find((t) => t.id === "shared-task");
  assert.equal(current.title, "Old title");

  // Now a newer file copy wins.
  const newer = makeBackup("2026-03-01T00:00:00.000Z");
  const parsedNewer = JSON.parse(newer);
  parsedNewer.core.stores.tasks[0].value.title = "Newer title";
  await importText(target, JSON.stringify(parsedNewer), "merge");
  current = (await state(target)).tasks.find((t) => t.id === "shared-task");
  assert.equal(current.title, "Newer title");
});

test("replace never deletes a record it cannot read", async () => {
  const target = await open();
  await corrupt(target, "project-2027", "tasks", { id: "local-damaged", junk: 1 });
  const source = await open();
  await act(source, "addTask", { title: "Replacement task", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  const text = await exportText(source);
  const result = await importText(target, text, "replace");
  assert.equal(result.error, null);
  const after = await raw(target);
  assert.ok(after.stores.tasks.some((entry) => entry.key === "local-damaged"));
  assert.ok((await state(target)).tasks.some((t) => t.title === "Replacement task"));
});

test("raw backup restoration works for the current format and the old core-only format", async () => {
  const page = await open();
  await act(page, "addTask", { title: "Before raw copy", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  const before = await raw(page);
  await act(page, "addTask", { title: "After raw copy", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  await page.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    await modules.createModuleRecord({ module: "faith", kind: "note", title: "After raw copy record", data: {} });
  });

  const restored = await act(page, "restoreRaw", JSON.stringify(before));
  assert.equal(restored, null);
  let now = await state(page);
  assert.ok(now.tasks.some((t) => t.title === "Before raw copy"));
  assert.ok(!now.tasks.some((t) => t.title === "After raw copy"));
  let modulesAfter = await raw(page);
  assert.equal(modulesAfter.modules.stores.records.length, 0);

  // Old core-only raw backup (Stage 3.0): modules are left alone.
  await page.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    await modules.createModuleRecord({ module: "faith", kind: "note", title: "Kept module record", data: {} });
  });
  const legacyRaw = { ...before, exportedAt: new Date().toISOString(), version: 1 };
  delete legacyRaw.modules;
  delete legacyRaw.formatVersion;
  const restoredLegacy = await act(page, "restoreRaw", JSON.stringify(legacyRaw));
  assert.equal(restoredLegacy, null);
  now = await state(page);
  assert.ok(now.tasks.some((t) => t.title === "Before raw copy"));
  const rawNow = await raw(page);
  assert.ok(rawNow.modules.stores.records.some((r) => r.value.title === "Kept module record"));
});

test("safety snapshot restoration brings the data back and keeps older copies", async () => {
  const page = await open();
  await act(page, "addTask", { title: "Snapshot task", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  await page.evaluate(async (name) => {
    const { rawBackup } = await import("/src/lib/data/idb.ts");
    const { writeSnapshotCopy } = await import("/src/lib/data/safety.ts");
    await writeSnapshotCopy(name, await rawBackup());
  }, snapshotName);
  await act(page, "addTask", { title: "After snapshot", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });

  const result = await page.evaluate(async (name) => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    const { listSnapshots } = await import("/src/lib/data/safety.ts");
    const error = await useWorkspace.getState().restoreSnapshot(name);
    return { error, names: (await listSnapshots()).map((copy) => copy.name) };
  }, snapshotName);

  assert.equal(result.error, null);
  const now = await state(page);
  assert.ok(now.tasks.some((t) => t.title === "Snapshot task"));
  assert.ok(!now.tasks.some((t) => t.title === "After snapshot"));
  assert.ok(result.names.includes(snapshotName));
  assert.ok(result.names.some((name) => name.startsWith("before-import")));
});

test("interrupted import: tab closed between core and modules is rolled back on next load", async () => {
  // Source backup with one task and one module record.
  const source = await open();
  await act(source, "addTask", { title: "Interrupted import task", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  await source.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    await modules.createModuleRecord({ module: "swimming", kind: "set", title: "Interrupted record", data: {} });
  });
  const text = await exportText(source);

  const context = await profile();
  await context.addInitScript(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
      const tx = original.call(this, stores, mode, ...rest);
      if (this.name === "project-2027-modules" && window.__P2027_HANG_MODULES__) {
        return new Proxy(tx, {
          get(target, prop) {
            const value = target[prop];
            if (typeof value === "function") return value.bind(target);
            return value;
          },
          set() {
            return true; // never resolve oncomplete/onerror: the step hangs
          },
        });
      }
      return tx;
    };
  });

  const page = await open(context);
  await page.evaluate(async (raw) => {
    window.__P2027_HANG_MODULES__ = true;
    const { previewBackup } = await import("/src/lib/data/backup.ts");
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    const preview = previewBackup(raw);
    window.__interruptedImport = useWorkspace.getState().applyBackup(preview.preview.parsed, "replace").catch(() => "stopped");
  }, text);

  // Wait until the core write is committed and the journal is pending.
  let gap = null;
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(200);
    gap = await page.evaluate(async () => {
      const { openCoreDatabase, readAllEntries } = await import("/src/lib/data/database.ts");
      const db = await openCoreDatabase();
      const tasks = await readAllEntries(db, "tasks");
      const { listJournals } = await import("/src/lib/data/recovery.ts");
      const journals = await listJournals();
      return {
        coreHasTask: tasks.some((entry) => entry.value.title === "Interrupted import task"),
        pending: journals.filter((entry) => entry.status === "pending").map((entry) => entry.phase),
      };
    });
    if (gap.coreHasTask && gap.pending.length === 1) break;
  }
  assert.ok(gap.coreHasTask, "the core write should have committed before the hang");
  assert.deepEqual(gap.pending, ["core"]);

  // Kill the tab mid-import.
  await page.close();

  const reopened = await open(context);
  const after = await state(reopened);
  assert.ok(!after.tasks.some((t) => t.title === "Interrupted import task"));
  assert.ok(after.tasks.some((t) => t.sample), "the seeded workspace is back");
  assert.match(after.recoveryNotice ?? "", /did not finish/);
  await reopened.getByText(/did not finish/).first().waitFor();
  const journals = await reopened.evaluate(async () => {
    const { listJournals } = await import("/src/lib/data/recovery.ts");
    return (await listJournals()).map((entry) => entry.status);
  });
  assert.ok(!journals.includes("pending"));
  assert.ok(journals.includes("recovered"));
});

test("failed modules write rolls back the core write and reports it", async () => {
  const source = await open();
  await act(source, "addTask", { title: "Rollback task", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" });
  await source.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    await modules.createModuleRecord({ module: "fitness", kind: "session", title: "Rollback record", data: {} });
  });
  const text = await exportText(source);

  const context = await profile();
  await context.addInitScript(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
      if (this.name === "project-2027-modules" && window.__P2027_FAIL_MODULES__) {
        let failComplete = null;
        return {
          objectStore() {
            return {
              put() {
                throw new Error("Invented modules database failure");
              },
              delete() {},
              clear() {},
            };
          },
          abort() {
            failComplete?.();
          },
          set oncomplete(_value) {},
          set onerror(value) {
            failComplete = () => value?.();
          },
          set onabort(_value) {},
          error: null,
        };
      }
      return original.call(this, stores, mode, ...rest);
    };
  });
  const page = await open(context);
  const before = await state(page);
  await page.evaluate(() => {
    window.__P2027_FAIL_MODULES__ = true;
  });
  const result = await importText(page, text, "replace");
  assert.match(result.error ?? "", /rolled back/);
  assert.match(result.error ?? "", /Invented modules database failure/);
  const after = await state(page);
  assert.deepEqual(after.tasks.map((t) => t.id), before.tasks.map((t) => t.id));
  assert.ok(!after.tasks.some((t) => t.title === "Rollback task"));
  await page.evaluate(() => {
    window.__P2027_FAIL_MODULES__ = false;
  });
  const rawAfter = await raw(page);
  assert.ok(!rawAfter.stores.tasks.some((entry) => entry.value.title === "Rollback task"));
  assert.equal(rawAfter.modules.stores.records.length, 0);
});

test("large backups above the old 2,000,000-character limit import, and the limit is configurable", async () => {
  const page = await open();
  const settings = (await state(page)).settings;
  const big = await page.evaluate(
    async ([settings]) => {
      const { previewBackup } = await import("/src/lib/data/backup.ts");
      const stamp = "2026-01-01T00:00:00.000Z";
      const tasks = Array.from({ length: 1500 }, (_, i) => ({
        key: `big-task-${i}`,
        value: {
          id: `big-task-${i}`,
          title: `Invented task ${i}`,
          notes: "x".repeat(1200),
          label: "",
          domain: "career",
          priority: "low",
          status: "open",
          durationMin: null,
          dueDate: null,
          sample: false,
          createdAt: stamp,
          updatedAt: stamp,
        },
      }));
      const doc = {
        app: "project-2027",
        version: 3,
        exportedAt: stamp,
        createdAt: stamp,
        backupId: "invented-large",
        core: {
          database: "project-2027",
          version: 1,
          stores: {
            tasks,
            events: [],
            meta: [
              { key: "settings", value: { key: "settings", value: settings } },
              { key: "goals", value: { key: "goals", value: [] } },
            ],
          },
        },
        modules: { database: "project-2027-modules", version: 1, stores: { records: [], links: [], meta: [] } },
        localStorage: { "p2027-theme": "light" },
        invalid: { count: 0, records: [] },
        metadata: {},
      };
      const text = JSON.stringify(doc);
      const normal = previewBackup(text);
      const backup = await import("/src/lib/data/backup.ts");
      backup.configureImportLimits({ maxBytes: 10000 });
      const limited = previewBackup(text);
      backup.resetImportLimits();
      return {
        text,
        length: text.length,
        ok: normal.ok,
        limited: limited.ok ? "ok" : limited.error,
      };
    },
    [settings],
  );
  assert.ok(big.length > 2_000_000, `expected more than 2,000,000 characters, got ${big.length}`);
  assert.equal(big.ok, true);
  assert.match(big.limited, /import limit is/);
  assert.match(big.limited, /configureImportLimits/);

  const applied = await importText(page, big.text, "replace");
  assert.equal(applied.error, null);
  const imported = await state(page);
  assert.equal(imported.tasks.length, 1500);
});

test("Grok extensions and Grok PWA assets are gone from the running app", async () => {
  const page = await open();
  const html = await page.content();
  assert.doesNotMatch(html, /grok-app-builder\/extensions\.js/);
  assert.doesNotMatch(html, /__grok/);
  const manifestStatus = await page.evaluate(async () => (await fetch("/__grok/manifest.webmanifest")).status);
  assert.equal(manifestStatus, 404);
  const scriptSources = await page.evaluate(() => [...document.scripts].map((script) => script.src));
  assert.ok(!scriptSources.some((src) => src.includes("grok")));
});

test("existing screens still load with module and backup code in place", async () => {
  const page = await open(await profile({ viewport: { width: 375, height: 800 } }));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  for (const path of ["/", "/planner", "/calendar", "/goals", "/analytics", "/academics", "/career", "/projects", "/swimming", "/fitness", "/faith", "/languages", "/settings"]) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    await ready(page);
  }
  assert.deepEqual(errors, []);
});

test("exporting includes module data and theme without discarding invalid rows", async () => {
  const page = await open();
  await corrupt(page, "project-2027-modules", "links", { id: "damaged-link", junk: 1 });
  await page.evaluate(async () => {
    const modules = await import("/src/lib/data/modules-db.ts");
    await modules.createModuleRecord({ module: "goals", kind: "note", title: "Export me", data: {} });
    await modules.setModulesMeta("stage", "3.1");
  });
  const text = await exportText(page);
  const doc = JSON.parse(text);
  assert.ok(doc.modules.stores.records.some((entry) => entry.value.title === "Export me"));
  assert.ok(doc.modules.stores.links.some((entry) => entry.key === "damaged-link"));
  assert.ok(doc.modules.stores.meta.some((entry) => entry.key === "stage"));
  assert.ok(doc.invalid.records.some((item) => item.store === "links" && item.key === "damaged-link"));
});
