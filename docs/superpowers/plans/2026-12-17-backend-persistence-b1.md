# Backend Persistence B1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local, no-server persistence layer that saves wargame lists to IndexedDB and moves them between devices/players as versioned JSON (export, import with conflict resolution), on top of the Plan 1 engine.

**Architecture:** Pure TypeScript logic (schema/serialization/migration, import-conflict resolution) with no I/O, plus a `ListStore` port whose two implementations are an in-memory fake (for tests and callers) and an IndexedDB adapter (for the app). The engine `Roster` is stored as opaque, serializable data — B1 never resolves it. No network, no browser globals except `crypto.randomUUID()`.

**Tech Stack:** TypeScript (strict), Vitest, the Plan 1 engine (`src/index.ts`), browser IndexedDB API; `fake-indexeddb` as a test-only devDependency.

**Spec:** `docs/superpowers/specs/2026-12-17-backend-persistence-design.md`

## Global Constraints

- TypeScript `strict`. No new **runtime** dependencies: the IndexedDB adapter uses the browser `indexedDB` global directly. The only new dependency is `fake-indexeddb`, **devDependency only**, used to test the adapter in Node.
- Reuse the engine's `Roster` type via `src/index.ts` (`import type { Roster } from './index'` or from `./roster/types`). B1 treats `roster` as opaque serializable data and never resolves it against `GameData`.
- `CURRENT_SCHEMA_VERSION` starts at `1`. On parse/migrate: version equal to current → accept; version greater than current → reject (made by a newer app); any other value (missing, non-numeric, less than 1) → reject.
- All persistence I/O lives behind the `ListStore` port. The schema and import functions are pure: no I/O, and no browser globals except `crypto.randomUUID()` when minting a new id.
- A `dataVersion` mismatch on import produces a **warning carried in the decision**, never a refusal.
- New code lives under `src/persist/`. Public symbols are re-exported from `src/index.ts`.
- Vitest. Pure functions are tested in Node with no environment; the IndexedDB adapter is tested with `import 'fake-indexeddb/auto'` at the top of its test file. Full suite stays green (Plan 1's 98 tests plus the new ones); `tsc` clean.

## Review Focus

- **Malformed / hand-edited import JSON** (not JSON, truncated, missing a required field, wrong-typed `mode`): `parseImport` rejects with a clear `ImportParseError`, never crashes opaquely or yields a half-built object. → Task 1 tests.
- **Id collision on import** (incoming `id` equals an existing list's): resolves to a `conflict` decision, never a silent overwrite. → Task 2 tests.
- **List from a newer app** (`schemaVersion` above current): rejected with a clear message, not mis-read as current. → Task 1 tests.
- **`dataVersion` drift** (sender's BSData differs from the receiver's): import still proceeds, decision carries a `dataVersionWarning`. → Task 2 tests.
- **Durability across sessions** (a fresh `IdbListStore` on the same database name sees lists saved by an earlier instance): persistence is real, not per-instance memory. → Task 4 tests.

---

### Task 1: Schema, serialization & migration

**Files:**
- Create: `src/persist/types.ts`
- Create: `src/persist/schema.ts`
- Test: `src/persist/schema.test.ts`

**Interfaces:**
- Consumes: `Roster` from `../roster/types`.
- Produces:
  - `const CURRENT_SCHEMA_VERSION = 1`
  - `interface CharacterExtras {}` and `interface CampaignState {}` — reserved placeholders (Plans 4-5), no fields yet.
  - `interface SavedList { schemaVersion: number; id: string; modifiedAt: string; gameId: string; dataVersion: string; name: string; factionId: string; mode: 'campagne' | 'serie'; roster: Roster; perCharacter?: Record<string, CharacterExtras>; campaign?: CampaignState; }`
  - `class ImportParseError extends Error {}`
  - `function exportList(list: SavedList): string`
  - `function migrate(raw: unknown): SavedList`
  - `function parseImport(text: string): SavedList`

**Decisions (state, don't re-derive):**
- `SavedList.name` is the authoritative display name of the list; `roster.name` may mirror it but `SavedList.name` wins.
- `gameId` is the game-folder key (e.g. `"trench-crusade"`), distinct from `roster.gameSystemId` (the BSData GST id). `factionId` is the chosen faction catalogue id (mirrors the primary force's `catalogueId`). Both are caller-supplied strings; B1 stores them without interpreting them.
- `dataVersion` is a caller-supplied opaque string (the BSData revision at save time). B1 does not compute or parse it.
- `exportList` is `JSON.stringify(list)` (default formatting). `parseImport(text)` = `JSON.parse` (wrap any throw in `ImportParseError`) then `migrate`. `migrate` validates `schemaVersion` per the Global Constraints rule, then shape-validates required fields: `id`/`modifiedAt`/`gameId`/`dataVersion`/`name`/`factionId` are non-empty strings, `mode` is `'campagne'|'serie'`, `roster` is an object with a string `rosterId` and an array `forces`. The roster is **not** deep-validated (it is opaque). Any failure throws `ImportParseError` with a message naming the problem.

- [ ] **Step 1: Write the failing tests** in `src/persist/schema.test.ts`

```ts
const sample = (over: Partial<SavedList> = {}): SavedList => ({
  schemaVersion: CURRENT_SCHEMA_VERSION, id: 'a1', modifiedAt: '2026-12-17T10:00:00.000Z',
  gameId: 'trench-crusade', dataVersion: '1.0', name: 'My Warband', factionId: 'fac1',
  mode: 'campagne', roster: { rosterId: 'r1', name: 'My Warband', gameSystemId: 'gs1',
    costLimits: {}, forces: [] }, ...over,
});

test('round-trips export then parse', () => {
  expect(parseImport(exportList(sample()))).toEqual(sample());
});
test('rejects non-JSON text', () => {
  expect(() => parseImport('not json{')).toThrow(ImportParseError);
});
test('rejects a missing required field', () => {
  const bad = { ...sample() } as Record<string, unknown>; delete bad.id;
  expect(() => parseImport(JSON.stringify(bad))).toThrow(ImportParseError);
});
test('rejects a wrong-typed mode', () => {
  expect(() => parseImport(JSON.stringify(sample({ mode: 'bogus' as never })))).toThrow(ImportParseError);
});
test('rejects a schemaVersion newer than current', () => {
  expect(() => parseImport(JSON.stringify(sample({ schemaVersion: CURRENT_SCHEMA_VERSION + 1 })))).toThrow(ImportParseError);
});
test('accepts the current schemaVersion', () => {
  expect(parseImport(JSON.stringify(sample())).schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
});
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/persist/schema.test.ts` → FAIL (modules/symbols not defined).
- [ ] **Step 3: Implement** the types in `src/persist/types.ts` and `exportList`/`migrate`/`parseImport`/`ImportParseError` in `src/persist/schema.ts`, per the Decisions above. `migrate` carries a comment marking where future version→version upgrade steps attach; none exist at v1.
- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/persist/schema.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/persist/types.ts src/persist/schema.ts src/persist/schema.test.ts && git commit -m "add SavedList schema, export/parse and migration"`

---

### Task 2: Import conflict resolution

**Files:**
- Create: `src/persist/import.ts`
- Test: `src/persist/import.test.ts`

**Interfaces:**
- Consumes: `SavedList` from `./types`.
- Produces:
  - `interface DataVersionWarning { saved: string; current: string }`
  - `interface ImportNew { action: 'new'; list: SavedList; dataVersionWarning?: DataVersionWarning }`
  - `interface ImportConflict { action: 'conflict'; incoming: SavedList; existing: SavedList; incomingModifiedAt: string; existingModifiedAt: string; dataVersionWarning?: DataVersionWarning }`
  - `type ImportDecision = ImportNew | ImportConflict`
  - `function resolveImport(incoming: SavedList, existing: SavedList | undefined, currentDataVersion: string): ImportDecision`
  - `function withFreshId(list: SavedList, now?: string): SavedList`

**Decisions:**
- The caller looks up the existing list by `incoming.id` and passes it (or `undefined`) as `existing` — this realizes the design's `existingById` while keeping `resolveImport` pure and store-agnostic.
- `dataVersionWarning` is set (on either outcome) when `incoming.dataVersion !== currentDataVersion`.
- `withFreshId` returns a deep copy with a new `id` (`crypto.randomUUID()`) and `modifiedAt` (`now ?? new Date().toISOString()`); every other field, including the whole `roster`, is preserved; the input is not mutated. It is the pure transform the front's "keep both" uses before saving.

- [ ] **Step 1: Write the failing tests** in `src/persist/import.test.ts` (reuse a `sample()` helper like Task 1's)

```ts
test('new when no existing list shares the id', () => {
  const d = resolveImport(sample(), undefined, '1.0');
  expect(d.action).toBe('new');
  expect((d as ImportNew).dataVersionWarning).toBeUndefined();
});
test('conflict when an existing list shares the id, carrying both timestamps', () => {
  const existing = sample({ modifiedAt: '2020-01-01T00:00:00.000Z' });
  const d = resolveImport(sample(), existing, '1.0') as ImportConflict;
  expect(d.action).toBe('conflict');
  expect(d.incomingModifiedAt).toBe(sample().modifiedAt);
  expect(d.existingModifiedAt).toBe('2020-01-01T00:00:00.000Z');
});
test('warns on dataVersion drift but still resolves', () => {
  const d = resolveImport(sample({ dataVersion: 'A' }), undefined, 'B');
  expect(d.action).toBe('new');
  expect(d.dataVersionWarning).toEqual({ saved: 'A', current: 'B' });
});
test('withFreshId changes id and modifiedAt, preserves the rest, does not mutate input', () => {
  const orig = sample(); const copy = withFreshId(orig, '2027-01-01T00:00:00.000Z');
  expect(copy.id).not.toBe(orig.id);
  expect(copy.modifiedAt).toBe('2027-01-01T00:00:00.000Z');
  expect({ ...copy, id: orig.id, modifiedAt: orig.modifiedAt }).toEqual(orig);
  expect(orig.id).toBe('a1');
});
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/persist/import.test.ts` → FAIL.
- [ ] **Step 3: Implement** `resolveImport` and `withFreshId` in `src/persist/import.ts` per the Decisions. Deep-copy in `withFreshId` via `structuredClone` (available in the Node and browser targets).
- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/persist/import.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/persist/import.ts src/persist/import.test.ts && git commit -m "resolve import conflicts and dataVersion drift"`

---

### Task 3: ListStore port & in-memory implementation

**Files:**
- Create: `src/persist/store.ts`
- Test: `src/persist/store.test.ts`

**Interfaces:**
- Consumes: `SavedList` from `./types`; `withFreshId` from `./import`.
- Produces:
  - `interface SavedListSummary { id: string; name: string; modifiedAt: string; gameId: string; factionId: string; mode: 'campagne' | 'serie' }`
  - `interface ListStore { save(list: SavedList): Promise<void>; get(id: string): Promise<SavedList | undefined>; list(): Promise<SavedListSummary[]>; delete(id: string): Promise<void> }`
  - `function summarize(list: SavedList): SavedListSummary`
  - `class InMemoryListStore implements ListStore`
  - `function duplicateList(store: ListStore, id: string): Promise<SavedList>`

**Decisions:**
- `save` is an upsert keyed by `list.id`. `get` returns a structured copy (not a live reference) so callers can't mutate stored state in place; `InMemoryListStore` stores a `structuredClone` on save and returns a clone on get. `list` returns one `summarize(...)` per stored list, order unspecified.
- `duplicateList` = `get(id)` → (missing → throw `Error`) → `withFreshId` → `save` → return the new list. It is store-level glue so the port interface stays minimal.

- [ ] **Step 1: Write the failing tests** in `src/persist/store.test.ts`

```ts
test('save then get returns an equal list', async () => {
  const s = new InMemoryListStore(); await s.save(sample());
  expect(await s.get('a1')).toEqual(sample());
});
test('save is an upsert by id', async () => {
  const s = new InMemoryListStore();
  await s.save(sample()); await s.save(sample({ name: 'Renamed' }));
  expect((await s.get('a1'))!.name).toBe('Renamed');
  expect(await s.list()).toHaveLength(1);
});
test('list returns summaries, not full rosters', async () => {
  const s = new InMemoryListStore(); await s.save(sample());
  const [sum] = await s.list();
  expect(sum).toEqual({ id: 'a1', name: 'My Warband', modifiedAt: sample().modifiedAt,
    gameId: 'trench-crusade', factionId: 'fac1', mode: 'campagne' });
  expect('roster' in sum).toBe(false);
});
test('delete removes a list', async () => {
  const s = new InMemoryListStore(); await s.save(sample()); await s.delete('a1');
  expect(await s.get('a1')).toBeUndefined();
  expect(await s.list()).toHaveLength(0);
});
test('get returns a copy, not a live reference', async () => {
  const s = new InMemoryListStore(); await s.save(sample());
  (await s.get('a1'))!.name = 'mutated';
  expect((await s.get('a1'))!.name).toBe('My Warband');
});
test('duplicateList persists a distinct copy and rejects a missing id', async () => {
  const s = new InMemoryListStore(); await s.save(sample());
  const dup = await duplicateList(s, 'a1');
  expect(dup.id).not.toBe('a1');
  expect(await s.get(dup.id)).toBeDefined();
  expect(await s.list()).toHaveLength(2);
  await expect(duplicateList(s, 'nope')).rejects.toThrow();
});
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/persist/store.test.ts` → FAIL.
- [ ] **Step 3: Implement** `SavedListSummary`, `ListStore`, `summarize`, `InMemoryListStore`, `duplicateList` in `src/persist/store.ts` per the Decisions.
- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/persist/store.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/persist/store.ts src/persist/store.test.ts && git commit -m "add ListStore port, in-memory store and duplicate"`

---

### Task 4: IndexedDB store adapter

**Files:**
- Create: `src/persist/idb-store.ts`
- Test: `src/persist/idb-store.test.ts`
- Modify: `package.json` (add `fake-indexeddb` devDependency)

**Interfaces:**
- Consumes: `ListStore`, `SavedListSummary`, `summarize` from `./store`; `SavedList` from `./types`.
- Produces: `class IdbListStore implements ListStore` with `constructor(dbName?: string)` (default e.g. `'listmaker'`).

**Decisions:**
- One object store named `'lists'`, `keyPath: 'id'`, created in `onupgradeneeded`. `save` → `put`; `get` → `get` (resolve `undefined` when absent); `list` → `getAll` then `.map(summarize)`; `delete` → `delete`. Each method opens (or reuses) the database and wraps the request in a `Promise`. Uses the `indexedDB` global (real in the browser, `fake-indexeddb/auto` in tests).
- No new runtime dependency: the adapter imports nothing from `fake-indexeddb`; only the **test file** does.

- [ ] **Step 1: Add the dev dependency** — `npm install --save-dev fake-indexeddb` and confirm it lands under `devDependencies` (not `dependencies`) in `package.json`.
- [ ] **Step 2: Write the failing tests** in `src/persist/idb-store.test.ts`, first line `import 'fake-indexeddb/auto';`

```ts
test('save, get, list and delete round-trip', async () => {
  const s = new IdbListStore('t1'); await s.save(sample());
  expect(await s.get('a1')).toEqual(sample());
  expect(await s.list()).toHaveLength(1);
  await s.delete('a1');
  expect(await s.get('a1')).toBeUndefined();
});
test('a fresh instance on the same db sees earlier saves', async () => {
  await new IdbListStore('t2').save(sample());
  expect(await new IdbListStore('t2').get('a1')).toEqual(sample());
});
test('save upserts by id', async () => {
  const s = new IdbListStore('t3');
  await s.save(sample()); await s.save(sample({ name: 'Renamed' }));
  expect((await s.get('a1'))!.name).toBe('Renamed');
  expect(await s.list()).toHaveLength(1);
});
```

- [ ] **Step 3: Run to verify they fail** — `npx vitest run src/persist/idb-store.test.ts` → FAIL.
- [ ] **Step 4: Implement** `IdbListStore` in `src/persist/idb-store.ts` per the Decisions.
- [ ] **Step 5: Run to verify they pass** — `npx vitest run src/persist/idb-store.test.ts` → PASS.
- [ ] **Step 6: Commit** — `git add package.json package-lock.json src/persist/idb-store.ts src/persist/idb-store.test.ts && git commit -m "add IndexedDB ListStore adapter"`

---

### Task 5: Public surface & end-to-end integration

**Files:**
- Modify: `src/index.ts`
- Test: `src/persist/integration.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1-4, plus `GameData`, `createRoster`, `addSelection` from the engine.
- Produces: no new symbols — re-exports only.

**Decisions:**
- Re-export from `src/index.ts`: values `exportList`, `parseImport`, `migrate`, `CURRENT_SCHEMA_VERSION`, `ImportParseError`, `resolveImport`, `withFreshId`, `summarize`, `InMemoryListStore`, `duplicateList`, `IdbListStore`; types `SavedList`, `CharacterExtras`, `CampaignState`, `ImportDecision`, `ImportNew`, `ImportConflict`, `DataVersionWarning`, `SavedListSummary`, `ListStore`.
- The integration test builds a **real** roster the way `src/roster/roster.test.ts` does (`GameData.loadTrenchCrusade` reading `public/games/trench-crusade/bsdata/<name>`, then `createRoster` + `addSelection`), wraps it in a `SavedList`, and drives the whole B1 pipeline. This proves B1 round-trips a genuine engine `Roster`.

- [ ] **Step 1: Write the failing test** in `src/persist/integration.test.ts`

```ts
const data = await GameData.loadTrenchCrusade(async name =>
  new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));

test('a real roster survives export, parse, store and re-read', async () => {
  const roster = createRoster(data, 'Crusade', 700);
  const saved: SavedList = { schemaVersion: CURRENT_SCHEMA_VERSION, id: 'int1',
    modifiedAt: '2026-12-17T12:00:00.000Z', gameId: 'trench-crusade', dataVersion: '1.0',
    name: 'Crusade', factionId: roster.forces[0].catalogueId, mode: 'serie', roster };
  const reparsed = parseImport(exportList(saved));
  expect(reparsed).toEqual(saved);
  const store = new InMemoryListStore();
  await store.save(reparsed);
  expect(await store.get('int1')).toEqual(saved);
  expect(resolveImport(reparsed, await store.get('int1'), '1.0').action).toBe('conflict');
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/persist/integration.test.ts` → FAIL (re-exports not yet in `src/index.ts`).
- [ ] **Step 3: Add the re-exports** to `src/index.ts` per the Decisions (the test imports persist symbols from `../index`).
- [ ] **Step 4: Run to verify it passes** — `npx vitest run src/persist/integration.test.ts` → PASS.
- [ ] **Step 5: Run the full suite and type-check** — `npm test` (all Plan 1 + new tests green) and `npx tsc --noEmit` (clean).
- [ ] **Step 6: Commit** — `git add src/index.ts src/persist/integration.test.ts && git commit -m "expose persistence on the public surface; end-to-end test"`
