# PROJECT 2027

A local-first workspace for study, training and the rest of the day. Data lives in the browser's IndexedDB; a JSON backup is the copy you keep.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on `0.0.0.0:8080` (wraps Vite with `.grok/app-env.json`) |
| `npm run build` | Production build (Vite + Nitro) and `npm run db:migrate` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (`scripts/**/*.test.mjs` + typed data/auth tests) |
| `npm run test:safety` | Stage 3.0 data-safety browser tests (Playwright + Chromium; set `CHROMIUM_PATH` if no bundled browser) |
| `npm run test:stage31` | Stage 3.1 database, backup and recovery browser tests |
| `npm run test:browser` | Both browser suites |

## Configuration

`.grok/app-env.json` is the build-flag carrier read by `scripts/with-app-env.mjs` (only `VITE_`-prefixed string keys reach Vite):

```json
{ "VITE_AUTH_ENABLED": "false", "VITE_GROK_EXTENSIONS": "0" }
```

`VITE_AUTH_ENABLED=false` keeps the sign-in screen off locally. `VITE_GROK_EXTENSIONS=0` keeps the retired Grok builder extension script out of the app. A real process-environment variable still overrides the file.

Grok builder tooling (the PWA/install-page/OG-head injector, `scripts/grok-pwa-*`, `server/middleware/grok-pwa.ts`, `public/__grok/`, `brand-check` and the `.grok/skills/og` instructions) has been retired. The auth broker integration under `src/lib/auth/` is application functionality and stays.

## Data architecture (Stage 3.1)

Two IndexedDB databases, one schema for every module:

- **`project-2027`** — the core database. Still **version 1** with its original stores `tasks`, `events`, `meta`. Nothing in Stage 3.1 changes, clears or re-creates it.
- **`project-2027-modules`** — version 1, stores `records`, `links`, `meta`. Shared by all eight future modules (`academics`, `career`, `projects`, `swimming`, `fitness`, `faith`, `languages`, `goals`); no module's own record types are implemented yet.
- **`project-2027-recovery`** — version 1, store `journal` (pending multi-database operations).
- **`project-2027-safety`** — unchanged snapshot store (`first-run`, `before-replace:*`, `before-import:*`; unique keys, never overwritten).

Source files under `src/lib/data/`:

| File | Responsibility |
| --- | --- |
| `database.ts` | Shared connection cache, core/modules upgrade definitions, transaction helpers, raw store reads |
| `record-schema.ts` | Common record schemas: module record, link, module metadata, ids/timestamps (`newRecordMeta`), module ids |
| `errors.ts` | `DataError` subtypes: validation, conflict, not found, unreadable, storage |
| `repository.ts` | Reusable repository over one store: `list`, `get`, `insert`, `update`, `archive`, `restore`, `softDelete`, `hardDelete`, `byIndex`. Validation and the compare-and-set check run **inside the same transaction as the write**, so a stale tab gets `ConflictError` instead of overwriting a newer record. Unreadable rows throw `UnreadableRecordError` and are never overwritten. |
| `modules-db.ts` | The modules database: module record CRUD, archive/restore/soft delete, linking (`createModuleLink`, `listLinksFor`, `endpointExists`), module metadata flags, raw read |
| `safety.ts` | Raw copies, invalid-record detection (`invalidRecords`, `unreadable`, `unreadableIds`), safety snapshots |
| `backup.ts` | Backup version 3 export/parse/preview, configurable import limits |
| `import-flow.ts` | Plan computation (merge/replace), unreadable-conflict checks, journaled multi-database writes, rollback, safety-snapshot restore, raw-backup restore, interrupted-import recovery |
| `recovery.ts` | Import journal store (`pending` → `complete`/`rolled-back`/`recovered`) |

Records carry `id`, `createdAt`, `updatedAt`, `deletedAt`, `archivedAt`, `version`, `schemaVersion`. Updates bump `version` and `updatedAt`. Links can connect module records to other module records or to core records (`tasks`, `events`, `goals`, `meta`).

### Cross-tab conflicts

Module repositories compare the revision the caller last read against the stored record inside the write transaction. A mismatch raises `ConflictError` and the newer record is left intact. Core saves (`persist`) also refuse to overwrite a task or event whose `updatedAt` changed in another tab since this tab read it.

## Backup version 3

`Export backup` writes one JSON file:

```json
{
  "app": "project-2027",
  "version": 3,
  "exportedAt": "…", "createdAt": "…", "backupId": "…",
  "core":    { "database": "project-2027", "version": 1, "stores": { "tasks": [], "events": [], "meta": [] } },
  "modules": { "database": "project-2027-modules", "version": 1, "stores": { "records": [], "links": [], "meta": [] } },
  "localStorage": { "p2027-theme": "dark" },
  "invalid": { "count": 0, "records": [] },
  "metadata": { "app": "PROJECT 2027", "flags": {…}, "counts": {…}, "coreVersion": 1, "modulesVersion": 1 }
}
```

Each store entry is `{ "key": …, "value": … }` — the stored row exactly as it is, so records the app cannot read are carried across untouched and listed in `invalid.records` (database, store, key, reason). `core.stores.meta` holds goals, settings and any notes/flags rows. Version 1 and 2 backups (top-level `tasks`, `events`, `goals`, `settings`) still parse and import.

### Import, restore and recovery

- **Preview** shows the file's version and counts before anything changes; **Replace** and **Merge** are chosen in the dialog.
  - *Replace* puts the file's records in place of the device's records, applies its preferences and theme, and never deletes or overwrites a stored row that cannot be read (unless the file holds the identical row).
  - *Merge* adds records that are new, updates matching records only when the file's copy is newer, keeps device-only records and preferences, and keeps the current theme unless it is unset.
- **Validation before writes**: parse, schema checks and the unreadable-conflict check all run before any database is touched.
- **Journaled writes**: a verified safety snapshot is saved first, a pending journal entry is written to `project-2027-recovery`, then the core database, modules database and theme key are written. Only then is the journal cleared. A failure restores the snapshot and reports that it was rolled back.
- **Interrupted imports**: if the tab closes mid-way, the pending journal is found on the next start and `recoverInterruptedImport()` restores the pre-import snapshot before the app reads data (the Data safety panel shows a notice).
- **Raw backup restore / safety snapshot restore** use the same journaled flow and refuse to overwrite unreadable records that the copy does not contain.
- **Size limits**: the old 2,000,000-character cap is gone. Defaults are 256 MB and 200,000 records; `configureImportLimits({ maxBytes, maxRecords })` changes them and errors state the limit that was hit.

## Tests

- `tests/data-safety.browser.test.mjs` — Stage 3.0 protections (14 tests): loading without the safety database, snapshot separation, bulk-operation guards, unreadable-record reporting, two-tab record merging, screens on a phone viewport.
- `tests/stage-3_1.browser.test.mjs` — Stage 3.1 (15 tests): separate modules database, repository CRUD/archive/restore/soft-delete/links, cross-tab conflicts, exact version 3 round trip with invalid records, preview/merge/replace semantics, raw and snapshot restoration, interrupted import, rollback on failed write, large backup, Grok removal, existing screens.
- `scripts/grok-retirement.test.mjs` — verifies the app-env flags and that retired Grok files/references are gone.

Browser tests use invented data and a new isolated Chromium profile per test.
