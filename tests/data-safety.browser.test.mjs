// Data-safety regression tests: the real app in Chromium, with invented data.
// Each test gets its own empty browser profile. Run with `npm run test:safety`.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createServer } from "vite";

let server, browser, base;
const contexts = [];

before(async () => {
  server = await createServer({ server: { port: 8199, strictPort: false, host: "127.0.0.1" }, logLevel: "error" });
  await server.listen();
  base = `http://localhost:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  // First visit lets Vite optimise dependencies, which can reload the page.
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
  context.setDefaultTimeout(15_000);
  contexts.push(context);
  return context;
}

async function ready(page) {
  await page.waitForFunction(async () => {
    const { useWorkspace } = await import("/src/lib/data/workspace.ts");
    return useWorkspace.getState().status === "ready";
  });
}

async function open(context) {
  const page = await (context ?? (await profile())).newPage();
  await page.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await ready(page);
  return page;
}

/** Run a workspace action inside the app. */
const act = (page, name, ...args) =>
  page.evaluate(
    async ([name, args]) => {
      const { useWorkspace } = await import("/src/lib/data/workspace.ts");
      return useWorkspace.getState()[name](...args);
    },
    [name, args],
  );

const stored = (page) =>
  page.evaluate(async () => {
    const { rawBackup } = await import("/src/lib/data/idb.ts");
    const { stores } = await rawBackup();
    const meta = (key) => stores.meta.find((row) => row.key === key)?.value.value;
    return {
      tasks: stores.tasks.map((row) => row.value),
      events: stores.events.map((row) => row.value),
      goals: meta("goals") ?? [],
      settings: meta("settings"),
    };
  });

const snapshots = (page) =>
  page.evaluate(async () => (await import("/src/lib/data/safety.ts")).listSnapshots());

/** Write straight to storage, as a damaged record or an older app version would. */
const corrupt = (page, store, value) =>
  page.evaluate(
    ([store, value]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("project-2027");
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
    [store, value],
  );

async function chooseBackup(page, data) {
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
  return page.getByRole("dialog");
}

async function confirm(page, opener, button) {
  await page.getByRole("button", { name: opener, exact: true }).click();
  const dialog = page.getByRole("dialog");
  const text = await dialog.innerText();
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await page.waitForTimeout(500);
  return text;
}

const stamp = "2026-01-01T00:00:00.000Z";
const task = (id) => ({ id, title: "Invented task", notes: "", label: "", domain: "career", priority: "low", status: "open", durationMin: null, dueDate: null, sample: false, createdAt: stamp, updatedAt: stamp });
const goal = (id) => ({ id, title: "Invented goal", area: "career", current: 1, target: 5, unit: "steps", sample: false, createdAt: stamp, updatedAt: stamp });
const backup = async (page, extra) => ({ app: "project-2027", tasks: [], events: [], settings: (await stored(page)).settings, ...extra });

test("version 1 import keeps existing goals", async () => {
  const page = await open();
  const goals = (await stored(page)).goals;
  const dialog = await chooseBackup(page, await backup(page, { version: 1, tasks: [task("from-v1")] }));
  assert.match(await dialog.innerText(), /no goal list[\s\S]*6 goals will be kept/);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForTimeout(500);
  const now = await stored(page);
  assert.deepEqual(now.tasks.map((t) => t.id), ["from-v1"]);
  assert.deepEqual(now.goals, goals);
});

test("version 2 import says it replaces goals, and does", async () => {
  const page = await open();
  const dialog = await chooseBackup(page, await backup(page, { version: 2, goals: [goal("g-new")] }));
  assert.match(await dialog.innerText(), /1 goal\b[\s\S]*replaces[\s\S]*6 goals and preferences/);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await page.waitForTimeout(500);
  assert.deepEqual((await stored(page)).goals.map((g) => g.id), ["g-new"]);
});

test("import never overwrites a record that cannot be read", async () => {
  const page = await open();
  await corrupt(page, "tasks", { id: "damaged", junk: 1 });
  const start = await stored(page);
  await corrupt(page, "meta", { key: "goals", value: [...start.goals, { id: "damaged-goal", junk: 1 }] });
  const before = await stored(page);
  for (const extra of [{ tasks: [task("damaged")], goals: [] }, { goals: [goal("damaged-goal")] }]) {
    const dialog = await chooseBackup(page, await backup(page, { version: 2, ...extra }));
    await dialog.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByText(/Import stopped, nothing was changed/).first().waitFor();
    assert.deepEqual(await stored(page), before);
  }
});

test("delete all tasks and events keeps goals, preferences and unreadable records", async () => {
  const page = await open();
  await act(page, "saveSettings", { displayName: "Tester" });
  await corrupt(page, "tasks", { id: "damaged", junk: 1 });
  const before = await stored(page);
  const text = await confirm(page, "Delete all tasks and events", "Delete all tasks and events");
  assert.match(text, /Your 6 goals and your preferences stay/);
  const now = await stored(page);
  assert.deepEqual(now.tasks, [{ id: "damaged", junk: 1 }]);
  assert.equal(now.events.length, 0);
  assert.deepEqual(now.goals, before.goals);
  assert.deepEqual(now.settings, before.settings);
});

test("restore sample keeps your goals and preferences", async () => {
  const page = await open();
  await act(page, "addGoal", { title: "Mine", area: "faith", current: "1", target: "3", unit: "days" });
  await act(page, "saveSettings", { displayName: "Tester", weekStartsOn: 0 });
  const before = await stored(page);
  const text = await confirm(page, "Restore sample workspace", "Restore sample");
  assert.match(text, /7 goals and preferences are not changed/);
  const now = await stored(page);
  assert.deepEqual(now.goals, before.goals);
  assert.deepEqual(now.settings, before.settings);
});

test("restore sample adds sample goals only when there are none", async () => {
  const page = await open();
  for (const g of (await stored(page)).goals) await act(page, "deleteGoal", g.id);
  await act(page, "restoreSample");
  assert.equal((await stored(page)).goals.length, 6);
});

test("remove sample data works when only sample goals remain", async () => {
  const page = await open();
  await act(page, "eraseRecords");
  await act(page, "addGoal", { title: "Mine", area: "faith", current: "1", target: "3", unit: "days" });
  const text = await confirm(page, "Remove sample data", "Remove sample data");
  assert.match(text, /0 sample tasks, 0 sample events and 6 sample goals/);
  assert.deepEqual((await stored(page)).goals.map((g) => g.title), ["Mine"]);
});

test("every bulk change keeps its own snapshot and older copies survive", async () => {
  const page = await open();
  await page.reload({ waitUntil: "networkidle" });
  await ready(page);
  // A copy stored under the previous single key, as existing users have.
  await page.evaluate(async () => {
    const { writeSnapshotCopy } = await import("/src/lib/data/safety.ts");
    const { rawBackup } = await import("/src/lib/data/idb.ts");
    await writeSnapshotCopy("before-replace", await rawBackup());
  });
  const old = await snapshots(page);
  await act(page, "eraseRecords");
  await act(page, "restoreSample");
  await act(page, "removeSample");
  const all = await snapshots(page);
  assert.equal(all.length, old.length + 3);
  for (const copy of old) assert.deepEqual(all.find((c) => c.name === copy.name), copy);
  assert.ok(all.some((c) => c.name === "first-run" && c.raw.stores.tasks.length === 9));
  await page.getByRole("button", { name: "Download", exact: true }).nth(all.length - 1).waitFor();
});

async function loadsWithoutSnapshots(context) {
  const page = await open(context);
  await page.getByText(/Safety snapshots are unavailable\. You can keep working/).waitFor();
  assert.equal(await act(page, "addTask", { title: "Still works", notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" }), null);
  const before = await stored(page);
  for (const action of ["eraseRecords", "restoreSample", "removeSample"]) await act(page, action);
  assert.match(await act(page, "importSnapshot", { tasks: [], events: [], goals: [], settings: before.settings }), /nothing was changed/);
  assert.deepEqual(await stored(page), before);
}

test("app loads when the safety database cannot open; bulk changes are blocked", async () => {
  const context = await profile();
  await context.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...rest) {
      if (name === "project-2027-safety") throw new DOMException("Invented failure", "UnknownError");
      return open.call(this, name, ...rest);
    };
  });
  await loadsWithoutSnapshots(context);
});

test("app loads when the safety database never responds", async () => {
  const context = await profile();
  await context.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...rest) {
      return name === "project-2027-safety" ? {} : open.call(this, name, ...rest);
    };
  });
  await loadsWithoutSnapshots(context);
});

test("the unreadable-item list refreshes after changes other than tasks", async () => {
  const page = await open();
  await corrupt(page, "events", { id: "bad-event", junk: 1 });
  await act(page, "addGoal", { title: "Mine", area: "faith", current: "1", target: "3", unit: "days" });
  await page.getByText(/cannot be read.*Event bad-event/).waitFor();
});

test("unreadable records survive reload and saves", async () => {
  const page = await open();
  await corrupt(page, "tasks", { id: "damaged", junk: 1 });
  await page.reload({ waitUntil: "networkidle" });
  await ready(page);
  await act(page, "saveSettings", { displayName: "Tester" });
  await page.getByText(/Task damaged/).waitFor();
  assert.ok((await stored(page)).tasks.some((t) => t.id === "damaged" && t.junk === 1));
});

test("two tabs keep each other's new records", async () => {
  const context = await profile();
  const one = await open(context);
  const two = await open(context);
  const draft = { notes: "", label: "", domain: "career", priority: "low", durationMin: "", dueDate: "" };
  await act(one, "addTask", { ...draft, title: "Tab one" });
  await act(two, "addTask", { ...draft, title: "Tab two" });
  const titles = (await stored(one)).tasks.map((t) => t.title);
  assert.ok(titles.includes("Tab one") && titles.includes("Tab two"));
});

test("main screens load, and Settings fits a phone", async () => {
  const page = await open(await profile({ viewport: { width: 375, height: 800 } }));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await act(page, "eraseRecords");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  for (const path of ["/", "/planner", "/calendar", "/goals", "/analytics", "/academics", "/career", "/projects", "/swimming", "/fitness", "/faith", "/languages"]) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    await ready(page);
  }
  assert.deepEqual(errors, []);
});
