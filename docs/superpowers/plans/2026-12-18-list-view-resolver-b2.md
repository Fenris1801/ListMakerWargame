# B2 List-View Resolver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn a stored `SavedList` + `GameData` into a display-ready `ListView` (names, modifier-applied characteristics, resolved costs, categories, totals, validation), plus a browser loader that supplies `GameData` from `public/`.

**Architecture:** A pure `resolveListView(data, saved)` under `src/view/` that walks the roster via the engine's own resolution (`effectiveEntry`, `eachSelectionContext`, `computeCosts`/`costLimitStatus`, `validateRoster`) and assembles a plain view-model — it never re-implements cost/modifier logic and never mutates the roster or `GameData`. A thin `src/view/data-loader.ts` isolates `fetch` behind an injectable reader. One small DRY refactor extracts `effectiveEntry` from `effectiveCosts` in the engine.

**Tech Stack:** TypeScript (strict), Vitest, the Plan 1 engine + B1 persistence (`src/index.ts`). No new dependencies (browser loader uses the global `fetch`).

**Spec:** `docs/superpowers/specs/2026-12-18-list-view-resolver-design.md`

## Global Constraints

- TypeScript `strict`. No new dependencies; the browser reader uses the global `fetch`.
- Reuse the engine; never re-implement cost or modifier logic: `effectiveEntry` (new, Task 1), `eachSelectionContext`, `computeCosts`/`costLimitStatus`, `validateRoster`, and `GameData.categoryEntry`. B2 is **read-only** — it mutates neither the `Roster` nor `GameData`.
- The `effectiveCosts` refactor (Task 1) must not change its behavior: the existing engine cost tests stay green.
- `resolveListView(data, saved)` is **pure** (no I/O). The browser reader isolates `fetch` behind an injected function so the logic is testable with a fake.
- New code lives under `src/view/`; the engine helper lives in `src/engine/source.ts`. Public symbols are re-exported from `src/index.ts`.
- Cost per selection = the **unit** effective cost (NOT multiplied by `number`), matching the engine convention. List-level totals come from `costLimitStatus`.
- A `Violation` with an `instanceId` is attached to that selection's `SelectionView`; a `Violation` with no `instanceId` stays only in the list-level `errors`/`warnings`.
- Characteristics are taken in the order they appear on each `Profile` (profiles already carry them ordered — no `ProfileType` lookup).
- Vitest. The resolver is tested against the **real** Trench Crusade data (as B1's integration test does); the browser reader is tested with a fake `fetch`. Full suite stays green (118 existing + new); `tsc --noEmit` clean.

## Review Focus

- **A selection whose entry has no profiles or no costs** (e.g. a bare group): resolves to empty `profiles`/`costs` arrays, never a crash. → Task 2.
- **An `entryLink` selection** (not a direct entry): profiles/costs come from the link's target. The resolver inherits this by delegating to `effectiveEntry`→`effectiveSource`, whose link-merge path is covered by the engine's `source.test.ts`; no separate view test is added for it. → Task 1 (engine), reused in Task 2.
- **Deeply nested selections** (upgrades under a model): the recursive tree preserves nesting and each `SelectionView` carries its own `instanceId` violations. → Task 2.
- **A roster over its Ducat limit**: the matching `CostTotalView` has `over === true` and a corresponding `warning` is present; `ok` is false only if there are errors. → Task 2.
- **Browser reader handed a `fetch` that 404s or rejects**: surfaces a clear error and does not cache a bad load. → Task 3.
- **`loadGameData` called twice for the same game**: the second call is served from cache; the reader is not invoked again. → Task 3.

---

### Task 1: `effectiveEntry` engine helper (DRY refactor)

**Files:**
- Modify: `src/engine/source.ts` (add `effectiveEntry`)
- Modify: `src/engine/cost.ts` (`effectiveCosts` delegates to it)
- Test: `src/engine/source.test.ts` (add cases)

**Interfaces:**
- Consumes: `effectiveSource` (same file), `applyModifiers`/`EffectiveEntry` from `./modifiers`, `EvalContext` from `./context`, `SelectionInstance`.
- Produces: `function effectiveEntry(ctx: EvalContext, sel: SelectionInstance): EffectiveEntry` — the selection fully resolved: `name`, modifier-applied `costs` and `profiles`, `categoryIds`.

**Decisions:**
- Build the base `EffectiveEntry` exactly as `effectiveCosts` does today (`hidden: false`, `name: sel.name`, `costs` copied from `effectiveSource`, `categoryIds: [...sel.categoryIds]`, `constraints: []`) but with `profiles: src.profiles` instead of `[]`, then return `applyModifiers(ctx, base, src.modifiers, src.modifierGroups)`. `applyModifiers` deep-copies base, so passing `src.profiles` is safe.
- Rewrite `effectiveCosts(ctx, sel)` to `return effectiveEntry(ctx, sel).costs;`. Behavior is unchanged (cost modifiers act on costs regardless of profiles present).

- [ ] **Step 1: Write the failing tests** in `src/engine/source.test.ts` (load real data as the file's other tests do; find a real entry that has profiles)

```ts
test('effectiveEntry returns the resolved profiles and matches effectiveCosts for costs', () => {
  const r = createRoster(data, 'T', 700);
  const sel = addSelection(r.forces[0], entryWithProfiles()); // a real SelectionEntry whose effectiveSource has >=1 profile
  const { ctx } = eachSelectionContext(data, r).find(x => x.sel === sel)!;
  const e = effectiveEntry(ctx, sel);
  expect(e.name).toBe(sel.name);
  expect(e.profiles.length).toBeGreaterThan(0);
  expect(e.costs).toEqual(effectiveCosts(ctx, sel));
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/engine/source.test.ts` → FAIL (`effectiveEntry` not defined).
- [ ] **Step 3: Implement** `effectiveEntry` in `src/engine/source.ts` and make `effectiveCosts` in `src/engine/cost.ts` delegate to it.
- [ ] **Step 4: Run to verify** — `npx vitest run src/engine/source.test.ts src/engine/cost.test.ts` → PASS (cost tests unchanged).
- [ ] **Step 5: Commit** — `git add src/engine/source.ts src/engine/cost.ts src/engine/source.test.ts && git commit -m "extract effectiveEntry from effectiveCosts (resolved profiles + costs)"`

---

### Task 2: `resolveListView` and the view-model

**Files:**
- Create: `src/view/resolve.ts`
- Test: `src/view/resolve.test.ts`

**Interfaces:**
- Consumes: `GameData` (incl. `categoryEntry`, `catalogues`, `system`), `effectiveEntry` (`../engine/source`), `eachSelectionContext` (`../engine/context`), `costLimitStatus` (`../engine/cost`), `validateRoster` (`../engine/validate`), `Violation` (`../engine/validate`), `SavedList` (`../persist/types`), `Roster`/`Force`/`SelectionInstance` (`../roster/types`), `Profile`/`CostType` (`../data/types`).
- Produces the types and function below.

```ts
interface CharacteristicView { name: string; value: string }
interface ProfileView { name: string; typeName: string; characteristics: CharacteristicView[] }
interface CostView { name: string; value: number }
interface SelectionView {
  instanceId: string; name: string; entryType: 'model' | 'unit' | 'upgrade' | 'group';
  number: number; categoryNames: string[]; profiles: ProfileView[]; costs: CostView[];
  violations: Violation[]; selections: SelectionView[];
}
interface ForceView { forceId: string; name: string; catalogueName: string; selections: SelectionView[] }
interface CostTotalView { typeId: string; name: string; total: number; limit?: number; over: boolean }
interface ListView {
  name: string; gameId: string; factionId: string; mode: 'campagne' | 'serie';
  forces: ForceView[]; totals: CostTotalView[]; errors: Violation[]; warnings: Violation[]; ok: boolean;
}
function resolveListView(data: GameData, saved: SavedList): ListView;
```

**Decisions:**
- Build one `ctx` map up front: `const byInstance = new Map(eachSelectionContext(data, saved.roster).map(x => [x.sel.instanceId, x.ctx]))`. For each `SelectionInstance`, resolve via `effectiveEntry(byInstance.get(sel.instanceId)!, sel)`.
- `profiles`: map each resolved `Profile` → `{ name, typeName, characteristics: p.characteristics.map(c => ({ name: c.name, value: c.text })) }`.
- `costs`: map the resolved entry's `costs` → `{ name: c.name, value: c.value }` (unit cost, not ×number).
- `categoryNames`: `sel.categoryIds.map(id => data.categoryEntry(id)?.name).filter(Boolean)`.
- `violations` on a `SelectionView`: the `validateRoster` result's `errors`+`warnings` whose `instanceId === sel.instanceId`.
- Recurse over `sel.selections` to build nested `SelectionView[]`.
- `ForceView.catalogueName`: `data.catalogues.find(c => c.id === force.catalogueId)?.name ?? data.system.name`.
- `totals`: `costLimitStatus(data, saved.roster).map(r => ({ typeId: r.typeId, name: data.system.costTypes.find(t => t.id === r.typeId)!.name, total: r.total, limit: r.limit, over: r.over }))`.
- `errors`/`warnings`/`ok`: straight from `validateRoster(data, saved.roster)`.
- `name`/`gameId`/`factionId`/`mode`: copied from `saved`.
- Pure and read-only. Call `validateRoster` once and reuse its result for both the per-selection attach and the list-level lists.

- [ ] **Step 1: Write the failing tests** in `src/view/resolve.test.ts` (load real TC data; `savedFrom(roster, over)` helper wraps a roster in a `SavedList`)

```ts
test('resolves a selection: name, profiles, costs, categories', () => {
  const r = createRoster(data, 'Crusade', 700);
  const parent = addSelection(r.forces[0], entryWithProfiles());
  const view = resolveListView(data, savedFrom(r));
  const sv = view.forces[0].selections[0];
  expect(sv.name).toBe(parent.name);
  expect(sv.profiles[0].characteristics[0]).toEqual(
    { name: expect.any(String), value: expect.any(String) });
  expect(sv.costs.some(c => c.value >= 0)).toBe(true);
  expect(sv.categoryNames.length).toBeGreaterThan(0);
  expect(view.forces[0].catalogueName).toEqual(expect.any(String));
});
test('preserves nesting and attaches per-selection violations by instanceId', () => {
  const r = createRoster(data, 'Crusade', 700);
  const parent = addSelection(r.forces[0], entryWithProfiles());
  const child = addSelection(parent, entryWithProfiles());
  const view = resolveListView(data, savedFrom(r));
  expect(view.forces[0].selections[0].selections[0].instanceId).toBe(child.instanceId);
});
test('a bare group resolves to empty profiles/costs without crashing', () => {
  const r = createRoster(data, 'Crusade', 700);
  addSelection(r.forces[0], { kind: 'group', id: 'g', name: 'G' } as SelectionEntryGroup);
  const sv = resolveListView(data, savedFrom(r)).forces[0].selections[0];
  expect(sv.profiles).toEqual([]);
  expect(sv.costs).toEqual([]);
});
test('an over-limit roster surfaces an over total and a warning', () => {
  const r = createRoster(data, 'Crusade', 0); // Ducat limit 0
  addSelection(r.forces[0], entryWithProfiles());
  const view = resolveListView(data, savedFrom(r));
  expect(view.totals.some(t => t.over)).toBe(true);
  expect(view.warnings.length).toBeGreaterThan(0);
});
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/view/resolve.test.ts` → FAIL.
- [ ] **Step 3: Implement** the types and `resolveListView` in `src/view/resolve.ts` per the Decisions.
- [ ] **Step 4: Run to verify** — `npx vitest run src/view/resolve.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/view/resolve.ts src/view/resolve.test.ts && git commit -m "add resolveListView and the display view-model"`

---

### Task 3: Browser data loader

**Files:**
- Create: `src/view/data-loader.ts`
- Test: `src/view/data-loader.test.ts`

**Interfaces:**
- Consumes: `GameData` (`../data/game-data`).
- Produces:
  - `type DataReader = (relPath: string) => Promise<Uint8Array>`
  - `function browserDataReader(gameId: string, opts?: { baseUrl?: string; fetch?: typeof fetch }): DataReader` — reads `${baseUrl ?? ''}/games/${gameId}/bsdata/${relPath}`, using the injected `fetch` (default global `fetch`), rejecting with a clear `Error` on a non-ok response.
  - `function loadGameData(gameId: string, reader: DataReader): Promise<GameData>` — calls `GameData.loadTrenchCrusade(reader)`, caching the resulting promise per `gameId`; a second call for the same `gameId` returns the cached promise without invoking `reader` again.

**Decisions:**
- `browserDataReader`: `async (relPath) => { const res = await f(\`${base}/games/${gameId}/bsdata/${relPath}\`); if (!res.ok) throw new Error(\`failed to load ${relPath}: ${res.status}\`); return new Uint8Array(await res.arrayBuffer()); }` where `f = opts?.fetch ?? fetch`.
- `loadGameData`: module-level `Map<string, Promise<GameData>>`. On a load that rejects, evict the cache entry so a later call can retry (do not cache a rejected promise).
- A fake `fetch` returning `{ ok, status, arrayBuffer }` drives the tests — no real network.

- [ ] **Step 1: Write the failing tests** in `src/view/data-loader.test.ts`

```ts
test('browserDataReader fetches from the game bsdata path and returns bytes', async () => {
  const calls: string[] = [];
  const fakeFetch = async (url: string) => (calls.push(url),
    { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
  const read = browserDataReader('trench-crusade', { baseUrl: '', fetch: fakeFetch as any });
  expect([...(await read('Trench Crusade.gst'))]).toEqual([1, 2, 3]);
  expect(calls[0]).toContain('/games/trench-crusade/bsdata/Trench Crusade.gst');
});
test('browserDataReader throws a clear error on a non-ok response', async () => {
  const fakeFetch = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
  const read = browserDataReader('trench-crusade', { fetch: fakeFetch as any });
  await expect(read('missing.cat')).rejects.toThrow(/404/);
});
test('loadGameData caches per gameId and does not re-invoke the reader', async () => {
  let n = 0;
  const reader = async (name: string) =>
    new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)) && (n++, 
      new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));
  // simpler: wrap a counting reader; assert file reads happen for first load only
  const counting = (base: string) => { let c = 0; return { reader: async (nm: string) => (c++,
    new Uint8Array(await readFile(`${base}/${nm}`))), count: () => c }; };
  const { reader: rd, count } = counting('public/games/trench-crusade/bsdata');
  const a = await loadGameData('trench-crusade', rd);
  const first = count();
  const b = await loadGameData('trench-crusade', rd);
  expect(b).toBe(a);              // same cached instance
  expect(count()).toBe(first);    // reader not invoked again
});
```
(The implementer may simplify the counting-reader helper; the assertions that matter: same instance returned, reader not re-invoked on the second call, path is correct, non-ok rejects.)

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/view/data-loader.test.ts` → FAIL.
- [ ] **Step 3: Implement** `DataReader`, `browserDataReader`, `loadGameData` in `src/view/data-loader.ts` per the Decisions.
- [ ] **Step 4: Run to verify** — `npx vitest run src/view/data-loader.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/view/data-loader.ts src/view/data-loader.test.ts && git commit -m "add browser data reader and cached loadGameData"`

---

### Task 4: Public surface & end-to-end integration

**Files:**
- Modify: `src/index.ts`
- Test: `src/view/integration.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1-3 plus `GameData`, `createRoster`, `addSelection`, `exportList`, `parseImport` from the engine/persistence.
- Produces: re-exports only.

**Decisions:**
- Re-export from `src/index.ts`: value `resolveListView`, `loadGameData`, `browserDataReader`; types `ListView`, `ForceView`, `SelectionView`, `ProfileView`, `CharacteristicView`, `CostView`, `CostTotalView`, `DataReader`. (`effectiveEntry` stays an engine internal — not re-exported.)
- Integration test: load real TC data; build a roster with a populated unit (reuse the `findEntry`/`entryWithProfiles` approach) and a nested upgrade; run it through B1 (`exportList` → `parseImport`) to a `SavedList`, then `resolveListView`, and assert the view matches the roster (force count, top selection name, nested child present, a characteristic value present, a Ducats total row). Imports the view symbols from `../index`.

- [ ] **Step 1: Write the failing test** in `src/view/integration.test.ts` (imports `resolveListView` + types from `../index`).
- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/view/integration.test.ts` → FAIL (re-exports absent).
- [ ] **Step 3: Add the re-exports** to `src/index.ts` per the Decisions.
- [ ] **Step 4: Run to verify** — `npx vitest run src/view/integration.test.ts` → PASS.
- [ ] **Step 5: Full suite and type-check** — `npm test` (all green) and `npx tsc --noEmit` (clean).
- [ ] **Step 6: Commit** — `git add src/index.ts src/view/integration.test.ts && git commit -m "expose the list-view resolver on the public surface; end-to-end test"`
