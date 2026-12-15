# Noyau données & moteur de règles BattleScribe (Trench Crusade) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a pure-TypeScript library that loads the Trench Crusade BattleScribe data (`.gst` + `.cat`), resolves its links into one queryable game-data index, holds a roster model, and validates a roster against the full BattleScribe rules engine (conditions, modifiers, constraints, repeats, costs), emitting the errors/warnings that later become the app's red indicators.

**Architecture:** A layered library with no DOM and no UI. `data/` turns XML bytes into a typed, immutable game-data model and an id index with link resolution. `roster/` is the mutable list model. `engine/` evaluates scopes, conditions, modifiers, constraints and costs over a roster against the game data, producing a `ValidationResult`. Everything runs in Node (for Vitest) and in the browser (for the later PWA), so XML is parsed with `fast-xml-parser`, never `DOMParser`.

**Tech Stack:** TypeScript (strict), Vite (library/dev host, set up here; Svelte + PWA added in Plan 2), Vitest for tests, `fast-xml-parser` for XML, `fflate` for `.catz`/`.gstz` zip inflation.

**Spec:** `Spécifications-ListMakerWargame.md` (sections « Données des jeux », « Validation automatique des règles », « Stockage et transfert »). This plan implements only the data + rules engine for Trench Crusade; the PWA shell, editor UI, photos/notes/XP, game mode and export/import are separate plans.

## Global Constraints

- TypeScript `strict: true`; the library imports no browser-only or Node-only global — XML parsing goes through `fast-xml-parser`, zip inflation through `fflate`.
- BattleScribe schema `battleScribeVersion="2.03"` (`gameSystemSchema` for `.gst`, `catalogueSchema` for `.cat`). The game system is `Trench Crusade`, id `sys-4f3d-c5c9-7df1-ad01`.
- Cost types, copied verbatim: `Ducats` id `8d43-33fd-332d-17a6`, `Glory Points` id `f3bb-a7e6-d476-f60b`. A `costType`'s `defaultCostLimit="-1"` means "no limit"; a numeric roster cost limit (e.g. 700 Ducats) is stored on the roster, not the game data.
- All ids are opaque strings of the form `xxxx-xxxx-xxxx-xxxx` (the game system id has a `sys-` prefix). Never parse or assume structure inside an id.
- The 11 Trench Crusade data files live under `public/games/trench-crusade/bsdata/` (served at the site root by Vite in Plan 2, read from disk by Vitest here). Faction catalogues are `library="false"`; shared data (weapons, battlekits, mercenaries, campaign rules, equipment) are `library="true"` and reached through `catalogueLink`.
- The engine is read-only over game data: it never mutates a parsed `GameSystem`/`Catalogue`. It mutates only the roster, and only through `roster/` functions.

## Review Focus

- **Zipped input (`.catz`/`.gstz`).** Real BSData releases ship zipped; the loader must detect the `PK\x03\x04` magic, inflate the single XML entry, and parse it — not choke on non-text bytes. (Pinned in Task 1.)
- **Dangling / unresolved `targetId`.** An `entryLink`, `infoLink`, `categoryLink` or `catalogueLink` whose target id is absent must be reported and skipped, never crash link resolution or validation. (Pinned in Task 3.)
- **Cost-limit boundary (700 vs 701 Ducats).** A roster at exactly the limit is valid; one over it is a warning. Off-by-one here is the spec's own worked example (700 filled to 705 → red). (Pinned in Task 10.)
- **Non-`self` condition scopes from a deep selection (`roster`, `force`, `ancestor`, `primary-catalogue`).** Scope must resolve against the right node set regardless of how deep the evaluated selection sits, or constraints silently pass/fail. (Pinned in Task 5.)
- **`includeChildSelections` counting.** A condition/constraint counting `childId` with `includeChildSelections="true"` must count matches at any depth under the scope node, not just direct children. (Pinned in Task 5.)

---

### Task 1: Project scaffold, TC data fixtures, XML parse

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`
- Create: `public/games/trench-crusade/bsdata/*.gst`, `*.cat` (the 11 data files, copied in)
- Create: `src/data/xml.ts`
- Test: `src/data/xml.test.ts`
- Test fixture: `src/data/__fixtures__/make-zip.ts` (helper that zips an XML string with `fflate` for the zipped-input test)

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `interface XmlNode { tag: string; attrs: Record<string,string>; children: XmlNode[]; text: string }`
  - `function parseXml(xml: string): XmlNode` — root node (e.g. `gameSystem` or `catalogue`).
  - `function loadDocumentBytes(bytes: Uint8Array): string` — returns XML text, inflating first if the bytes start with the zip magic `0x50 0x4B 0x03 0x04`.

- [ ] **Step 1: Scaffold the project.** `npm init`, add deps `fast-xml-parser` and `fflate`, dev deps `typescript`, `vite`, `vitest`. `tsconfig.json` with `strict: true`, `target`/`module` `ES2022`, `moduleResolution: "bundler"`. `package.json` scripts: `"test": "vitest run"`, `"test:watch": "vitest"`. `.gitignore` ignores `node_modules`, `dist`.

- [ ] **Step 2: Copy the Trench Crusade data files** into `public/games/trench-crusade/bsdata/` (all 11 `.cat` plus `Trench Crusade.gst`) and add the source repo's `README.md`/license as `ATTRIBUTION.md` beside them.

- [ ] **Step 3: Write the failing test** `src/data/xml.test.ts`:

```ts
test('parses the gameSystem root attributes', () => {
  const xml = readFileSync('public/games/trench-crusade/bsdata/Trench Crusade.gst', 'utf-8');
  const root = parseXml(xml);
  expect(root.tag).toBe('gameSystem');
  expect(root.attrs.id).toBe('sys-4f3d-c5c9-7df1-ad01');
  expect(root.attrs.name).toBe('Trench Crusade');
});
test('a characteristic node keeps its text and typeId', () => {
  const root = parseXml(readFileSync('public/games/trench-crusade/bsdata/New Antioch.cat', 'utf-8'));
  // depth-first find first <characteristic name="Movement">
  const c = findFirst(root, n => n.tag === 'characteristic' && n.attrs.name === 'Movement');
  expect(c?.text).toContain('"/Infantry'); // e.g. 6"/Infantry — note the decoded quote
});
test('loadDocumentBytes inflates a zipped document', () => {
  const xml = '<catalogue id="x" name="Z"/>';
  const bytes = zipSingle('Z.cat', xml); // from __fixtures__/make-zip.ts, uses fflate.zipSync
  expect(loadDocumentBytes(bytes)).toBe(xml);
});
test('loadDocumentBytes passes plain XML through unchanged', () => {
  const xml = '<catalogue id="x" name="Z"/>';
  expect(loadDocumentBytes(new TextEncoder().encode(xml))).toBe(xml);
});
```

- [ ] **Step 4: Run to verify it fails.** Run: `npm test -- xml`. Expected: FAIL (`parseXml` not defined).

- [ ] **Step 5: Implement `src/data/xml.ts`.** Configure `fast-xml-parser`'s `XMLParser` with `ignoreAttributes: false`, `attributeNamePrefix: ''`, `textNodeName: 'text'`, `preserveOrder: true`, `trimValues: true`, and `htmlEntities: true` so `&quot;` decodes. Convert the parser's `preserveOrder` output into the flat `XmlNode` shape (one recursion). `loadDocumentBytes`: if `bytes[0]===0x50 && bytes[1]===0x4b && bytes[2]===0x03 && bytes[3]===0x04`, `fflate.unzipSync` and return the first entry's text decoded UTF-8; else decode the bytes as UTF-8.

- [ ] **Step 6: Run to verify it passes.** Run: `npm test -- xml`. Expected: PASS.

- [ ] **Step 7: Commit.**

```bash
git add package.json tsconfig.json vite.config.ts vitest.config.ts .gitignore public/games src/data/xml.ts src/data/xml.test.ts src/data/__fixtures__
git commit -m "scaffold project and add XML/zip document parsing"
```

---

### Task 2: Typed game-data model and document mapping

**Files:**
- Create: `src/data/types.ts` (the whole data model — pure type declarations)
- Create: `src/data/map.ts` (`XmlNode` → typed objects)
- Test: `src/data/map.test.ts`

**Interfaces:**
- Consumes: `XmlNode`, `parseXml` (Task 1).
- Produces: the data model below, and `function mapDocument(root: XmlNode): GameSystem | Catalogue` (dispatch on `root.tag`). These types are the authoritative contract every later task relies on:

```ts
export type Id = string;
export interface Characteristic { typeId: Id; name: string; text: string }
export interface Profile { id: Id; name: string; typeId: Id; typeName: string; hidden: boolean;
  characteristics: Characteristic[]; modifiers: Modifier[] }
export interface Cost { typeId: Id; name: string; value: number }
export interface CategoryLink { id: Id; targetId: Id; name: string; primary: boolean }
export interface InfoLink { id: Id; targetId: Id; name: string;
  linkType: 'rule' | 'profile' | 'infoGroup'; hidden: boolean }
export type ConstraintField = 'selections' | Id;      // Id = a cost type id
export interface Constraint { id: Id; type: 'min' | 'max'; field: ConstraintField; scope: string;
  value: number; percentValue: boolean; includeChildSelections: boolean; shared: boolean }
export type Comparator =
  'atLeast' | 'atMost' | 'equalTo' | 'notEqualTo' | 'greaterThan' | 'lessThan'
  | 'instanceOf' | 'notInstanceOf' | 'never';
export interface Condition { type: Comparator; field: string; scope: string; value: number;
  childId?: Id; percentValue: boolean; includeChildSelections: boolean; shared: boolean }
export interface ConditionGroup { type: 'and' | 'or' | 'not';
  conditions: Condition[]; conditionGroups: ConditionGroup[] }
export interface Repeat { repeats: number; field: string; scope: string; value: number;
  childId?: Id; percentValue: boolean; includeChildSelections: boolean; roundUp: boolean; shared: boolean }
export interface Modifier { type: 'set'|'increment'|'decrement'|'add'|'remove'|'append'|'prepend'|'replace';
  field: string; value: string; affects?: string;
  conditions: Condition[]; conditionGroups: ConditionGroup[]; repeats: Repeat[] }
export interface ModifierGroup { type: 'and';
  conditions: Condition[]; conditionGroups: ConditionGroup[];
  modifiers: Modifier[]; modifierGroups: ModifierGroup[]; repeats: Repeat[] }

export interface EntryLink { id: Id; targetId: Id; name: string;
  linkType: 'selectionEntry' | 'selectionEntryGroup'; hidden: boolean;
  costs: Cost[]; constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  categoryLinks: CategoryLink[]; infoLinks: InfoLink[] }
export interface SelectionEntry {
  kind: 'entry'; id: Id; name: string; entryType: 'model'|'unit'|'upgrade'; hidden: boolean;
  costs: Cost[]; profiles: Profile[]; infoLinks: InfoLink[]; categoryLinks: CategoryLink[];
  constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface SelectionEntryGroup {
  kind: 'group'; id: Id; name: string; hidden: boolean; defaultSelectionEntryId?: Id;
  constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface CategoryEntry { id: Id; name: string; hidden: boolean; description?: string }
export interface Rule { id: Id; name: string; description?: string }
export interface CatalogueLink { id: Id; targetId: Id; importRootEntries: boolean }
export interface ForceEntry { id: Id; name: string; hidden: boolean;
  categoryLinks: CategoryLink[]; forceEntries: ForceEntry[] }
export interface CostType { id: Id; name: string; defaultCostLimit: number }
export interface ProfileType { id: Id; name: string; characteristicTypes: { id: Id; name: string }[] }

export interface Catalogue {
  docType: 'catalogue'; id: Id; name: string; gameSystemId: Id; library: boolean; revision: number;
  catalogueLinks: CatalogueLink[]; categoryEntries: CategoryEntry[];
  sharedSelectionEntries: SelectionEntry[]; sharedSelectionEntryGroups: SelectionEntryGroup[];
  sharedProfiles: Profile[]; sharedRules: Rule[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface GameSystem {
  docType: 'gameSystem'; id: Id; name: string; revision: number;
  costTypes: CostType[]; profileTypes: ProfileType[]; categoryEntries: CategoryEntry[];
  forceEntries: ForceEntry[];
  sharedSelectionEntries: SelectionEntry[]; sharedSelectionEntryGroups: SelectionEntryGroup[];
  sharedProfiles: Profile[]; sharedRules: Rule[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
```

- [ ] **Step 1: Write the failing test** `src/data/map.test.ts`:

```ts
const gst = mapDocument(parseXml(read('Trench Crusade.gst'))) as GameSystem;
const na  = mapDocument(parseXml(read('New Antioch.cat'))) as Catalogue;

test('maps gameSystem header, cost types and force entries', () => {
  expect(gst.docType).toBe('gameSystem');
  expect(gst.costTypes.map(c => c.name)).toEqual(['Ducats', 'Glory Points']);
  expect(gst.costTypes.find(c => c.name === 'Ducats')!.defaultCostLimit).toBe(-1);
  expect(gst.forceEntries.find(f => f.name === 'Warband')).toBeDefined();
});
test('maps a model selectionEntry with its costs, profile and conditional modifiers', () => {
  const homunculus = findEntry(na, e => e.name === 'Homunculus')!;
  expect(homunculus.entryType).toBe('model');
  const profile = homunculus.profiles.find(p => p.typeName === 'Unit')!;
  expect(profile.characteristics.find(c => c.name === 'Movement')!.text).toBe('6"/Infantry');
  const catMod = homunculus.modifiers.find(m => m.field === 'category' && m.type === 'add')!;
  expect(catMod.conditions[0].type).toBe('atLeast');
  expect(catMod.conditions[0].childId).toBeDefined();
});
test('maps catalogueLinks and the library flag', () => {
  expect(na.library).toBe(false);
  expect(na.catalogueLinks.map(l => l.importRootEntries)).toContain(true);
});
test('maps a condition group (and/or) under a constraint or modifier', () => {
  // at least one entry in the faction uses a conditionGroup
  const withGroup = findEntry(na, e =>
    e.modifiers.some(m => m.conditionGroups.length > 0)
    || e.constraints.length > 0 && hasConditionGroupSomewhere(na));
  expect(withGroup).toBeDefined();
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- map`. Expected: FAIL (`mapDocument` not defined).

- [ ] **Step 3: Implement `src/data/types.ts`** (the declarations above) **and `src/data/map.ts`.** `mapDocument` dispatches on `root.tag`. Walk children by tag name into the typed arrays; recurse for `selectionEntry`/`selectionEntryGroup`/`entryLink`/`modifierGroup`/`conditionGroup`. Attribute coercion: `hidden`/`library`/`percentValue`/`includeChildSelections`/`shared`/`roundUp`/`importRootEntries`/`primary` → boolean (`"true"`); `value`/`defaultCostLimit`/`revision`/`repeats` on numeric fields → `Number`, but a `modifier`'s `value` stays a string (it can be text like `+1 Dice`). Map XML tag `type` to `entryType`/`linkType` where the model renames it. Missing optional attrs default (`hidden:false`, `percentValue:false`, etc.).

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- map`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/data/types.ts src/data/map.ts src/data/map.test.ts
git commit -m "map BattleScribe XML into typed game-data model"
```

---

### Task 3: Game-data index and link resolution

**Files:**
- Create: `src/data/game-data.ts`
- Test: `src/data/game-data.test.ts`

**Interfaces:**
- Consumes: `GameSystem`, `Catalogue`, every type from Task 2; `loadDocumentBytes`, `parseXml` (Task 1); `mapDocument` (Task 2).
- Produces:
  - `class GameData` with:
    - `static async loadTrenchCrusade(readFile: (relPath: string) => Promise<Uint8Array>): Promise<GameData>` — reads `Trench Crusade.gst` then every faction `.cat`, follows each faction's `catalogueLink`s to load referenced libraries once.
    - `readonly system: GameSystem`
    - `catalogues: Catalogue[]` (non-library factions, playable)
    - `node(id: Id): SelectionEntry | SelectionEntryGroup | undefined` — any entry/group/shared entry by id, across system + all catalogues.
    - `categoryEntry(id: Id): CategoryEntry | undefined`
    - `rule(id: Id): Rule | undefined`
    - `resolveEntryLink(link: EntryLink): SelectionEntry | SelectionEntryGroup | undefined`
    - `unresolved: { fromId: Id; targetId: Id; kind: string }[]` — every link whose target was absent (for Review Focus / diagnostics).

- [ ] **Step 1: Write the failing test** `src/data/game-data.test.ts`:

```ts
const data = await GameData.loadTrenchCrusade(fsReader('public/games/trench-crusade/bsdata'));

test('indexes all playable factions', () => {
  expect(data.catalogues.map(c => c.name)).toEqual(expect.arrayContaining(
    ['New Antioch', 'Heretic Legion', 'Iron Sultanate', 'Black Grail', 'Trench Pilgrims']));
});
test('resolves an entryLink to its shared target', () => {
  const na = data.catalogues.find(c => c.name === 'New Antioch')!;
  const link = findEntryLink(na, l => l.name === 'Melee Weapons')!; // type selectionEntryGroup
  const target = data.resolveEntryLink(link);
  expect(target?.kind).toBe('group');
});
test('a dangling targetId is recorded, not thrown', () => {
  const data2 = GameData.fromDocuments([systemWithDanglingLink()]); // sync test helper ctor
  expect(() => data2.node('whatever')).not.toThrow();
  expect(data2.unresolved.some(u => u.targetId === 'missing-0000-0000-0000')).toBe(true);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- game-data`. Expected: FAIL.

- [ ] **Step 3: Implement `src/data/game-data.ts`.** Build a `Map<Id, node>` by walking the system and every catalogue (including `shared*` arrays) depth-first. `loadTrenchCrusade` reads the `.gst`, then each non-library `.cat`; for every `catalogueLink.targetId` not yet loaded, read that library `.cat` by matching its mapped `id`. (Provide a filename→id pre-scan: map each file once, key by `id`.) `resolveEntryLink` looks up `link.targetId`; if absent, push to `unresolved` and return `undefined`. Expose a `fromDocuments(docs)` constructor for synchronous tests.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- game-data`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/data/game-data.ts src/data/game-data.test.ts
git commit -m "index game data and resolve entry/catalogue links"
```

---

### Task 4: Roster model

**Files:**
- Create: `src/roster/types.ts`
- Create: `src/roster/roster.ts`
- Test: `src/roster/roster.test.ts`

**Interfaces:**
- Consumes: `Id`, `Cost` (Task 2); `GameData` (Task 3).
- Produces:

```ts
export interface SelectionInstance {
  instanceId: string;      // uuid, stable within a roster
  entryId: Id;             // the source SelectionEntry / EntryLink id
  name: string;
  entryType: 'model' | 'unit' | 'upgrade' | 'group';
  number: number;          // quantity chosen
  baseCosts: Cost[];       // copied from the source entry (effective costs computed by the engine)
  categoryIds: Id[];       // from the entry's categoryLinks (static ones; modifier-added ones come from the engine)
  selections: SelectionInstance[];
}
export interface Force { forceId: string; name: string; catalogueId: Id; forceEntryId: Id;
  selections: SelectionInstance[] }
export interface Roster { rosterId: string; name: string; gameSystemId: Id;
  costLimits: Record<Id, number>;   // e.g. { '8d43-33fd-332d-17a6': 700 }
  forces: Force[] }
```
  - `function createRoster(data: GameData, name: string, ducatLimit: number): Roster` — one `Force` from the `Warband` force entry of the chosen... (force chosen in a later arg/overload; for now the single `Warband` force).
  - `function addSelection(parent: Force | SelectionInstance, entry: SelectionEntry | SelectionEntryGroup | EntryLink, number?: number): SelectionInstance`
  - `function removeSelection(parent: Force | SelectionInstance, instanceId: string): void`
  - `function allSelections(roster: Roster): SelectionInstance[]` — flattened, any depth (used widely by the engine).

- [ ] **Step 1: Write the failing test** `src/roster/roster.test.ts`:

```ts
const data = await GameData.loadTrenchCrusade(...);
test('creates a roster with a ducat limit and one Warband force', () => {
  const r = createRoster(data, 'Test', 700);
  expect(r.costLimits['8d43-33fd-332d-17a6']).toBe(700);
  expect(r.forces).toHaveLength(1);
});
test('adds and removes a selection, copying its base costs', () => {
  const r = createRoster(data, 'Test', 700);
  const entry = findEntry(data, e => e.name === 'Homunculus')!;
  const sel = addSelection(r.forces[0], entry);
  expect(sel.baseCosts.some(c => c.typeId === '8d43-33fd-332d-17a6')).toBe(true);
  expect(allSelections(r)).toContain(sel);
  removeSelection(r.forces[0], sel.instanceId);
  expect(allSelections(r)).not.toContain(sel);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- roster`. Expected: FAIL.

- [ ] **Step 3: Implement `src/roster/types.ts` and `src/roster/roster.ts`.** `createRoster` finds the `Warband` `ForceEntry` in `data.system.forceEntries`. `instanceId`/`forceId`/`rosterId` via `crypto.randomUUID()`. `addSelection` copies `entry.costs` (or link costs) into `baseCosts`, `categoryLinks` ids into `categoryIds`, sets `number` (default 1). `allSelections` recurses.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- roster`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/roster/types.ts src/roster/roster.ts src/roster/roster.test.ts
git commit -m "add roster model with add/remove selections"
```

---

### Task 5: Scope resolution and selection counting

**Files:**
- Create: `src/engine/context.ts`
- Create: `src/engine/scope.ts`
- Test: `src/engine/scope.test.ts`

**Interfaces:**
- Consumes: `GameData` (Task 3); `Roster`, `Force`, `SelectionInstance`, `allSelections` (Task 4).
- Produces:
  - `interface EvalContext { data: GameData; roster: Roster; force: Force; self: SelectionInstance | null; ancestors: SelectionInstance[] }` — `ancestors` ordered nearest-first; `self` is the selection a condition/constraint is attached to (null when attached at force/roster root).
  - `function resolveScope(ctx: EvalContext, scope: string): SelectionInstance[]` — the node set a scope names:
    `self` → `[self]`; `parent` → `[ancestors[0]]`; `ancestor` → all `ancestors`; `force` → `force.selections` roots; `roster` → every force's roots; `primary-catalogue` → roots of the context force's catalogue; `model` → the nearest ancestor whose `entryType==='model'` (or self); any other value is treated as a target id → the matching selection(s) by `entryId`.
  - `function countSelections(ctx: EvalContext, opts: { scope: string; childId?: Id; includeChildSelections: boolean }): number` — number of selections under the scope set whose `entryId === childId` (or all, if no `childId`), summing their `number`; with `includeChildSelections`, counts at any depth, else direct children of the scope nodes only.

- [ ] **Step 1: Write the failing test** `src/engine/scope.test.ts` (uses a hand-built roster so depth is controlled):

```ts
test('counts a childId at any depth with includeChildSelections', () => {
  // force → model A → upgrade U(number 2); U.entryId === 'u-id'
  const ctx = ctxAtForceRoot(roster, data);
  expect(countSelections(ctx, { scope: 'roster', childId: 'u-id', includeChildSelections: true })).toBe(2);
  expect(countSelections(ctx, { scope: 'roster', childId: 'u-id', includeChildSelections: false })).toBe(0);
});
test('scope "self" counts only within the attached selection', () => {
  const ctx = ctxAtSelection(roster, data, modelA);
  expect(countSelections(ctx, { scope: 'self', childId: 'u-id', includeChildSelections: true })).toBe(2);
});
test('scope "parent" resolves to the nearest ancestor', () => {
  const ctx = ctxAtSelection(roster, data, upgradeU); // ancestors: [modelA, ...]
  expect(resolveScope(ctx, 'parent')).toEqual([modelA]);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- scope`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/context.ts` and `src/engine/scope.ts`** per the signatures. Counting walks the scope set; `includeChildSelections` toggles recursion depth.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- scope`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/context.ts src/engine/scope.ts src/engine/scope.test.ts
git commit -m "resolve condition/constraint scopes and count selections"
```

---

### Task 6: Condition and condition-group evaluation

**Files:**
- Create: `src/engine/conditions.ts`
- Test: `src/engine/conditions.test.ts`

**Interfaces:**
- Consumes: `Condition`, `ConditionGroup`, `Comparator` (Task 2); `EvalContext`, `countSelections`, `resolveScope` (Task 5); cost helper from Task 8 is **not** needed yet — for a `field` that is a cost-type id, sum `baseCosts` directly here and let Task 8 own the limit logic.
- Produces:
  - `function evaluateCondition(ctx: EvalContext, c: Condition): boolean`
  - `function evaluateConditionGroup(ctx: EvalContext, g: ConditionGroup): boolean`
  - `function conditionsPass(ctx: EvalContext, conditions: Condition[], groups: ConditionGroup[]): boolean` — all conditions AND all groups must hold (the implicit AND BattleScribe uses when both are present on a modifier/constraint).

- [ ] **Step 1: Write the failing test** `src/engine/conditions.test.ts`:

```ts
test.each([
  ['atLeast', 1, 2, true], ['atLeast', 3, 2, false],
  ['atMost', 2, 2, true],  ['atMost', 1, 2, false],
  ['equalTo', 2, 2, true], ['notEqualTo', 2, 2, false],
  ['greaterThan', 1, 2, true], ['lessThan', 3, 2, true],
  ['never', 0, 99, false],
])('comparator %s value %i vs count %i → %s', (type, value, count, expected) => {
  const ctx = ctxWithCount(count);              // stubs countSelections → count
  expect(evaluateCondition(ctx, cond({ type, value, field: 'selections' }))).toBe(expected);
});
test('instanceOf is true when the scope contains the childId', () => {
  expect(evaluateCondition(ctxWithCount(1), cond({ type: 'instanceOf', field: 'selections', childId: 'x' }))).toBe(true);
  expect(evaluateCondition(ctxWithCount(0), cond({ type: 'notInstanceOf', field: 'selections', childId: 'x' }))).toBe(true);
});
test('AND group needs all, OR group needs one, NOT negates', () => {
  expect(evaluateConditionGroup(ctx, grp('and', [passing, failing]))).toBe(false);
  expect(evaluateConditionGroup(ctx, grp('or',  [passing, failing]))).toBe(true);
  expect(evaluateConditionGroup(ctx, grp('not', [passing]))).toBe(false);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- conditions`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/conditions.ts`.** For `field==='selections'` use `countSelections`; for a cost-type-id `field` sum effective costs in scope; `limit::<id>` field compares against the remaining room to that cost limit. Map each `Comparator` to its numeric test; `instanceOf`/`notInstanceOf` are count `>0`/`===0` for the `childId`; `never` is always false. Group `and`/`or`/`not` recurse over `conditions` + nested `conditionGroups`.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- conditions`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/conditions.ts src/engine/conditions.test.ts
git commit -m "evaluate conditions and condition groups"
```

---

### Task 7: Modifier application (effective entry state)

**Files:**
- Create: `src/engine/modifiers.ts`
- Test: `src/engine/modifiers.test.ts`

**Interfaces:**
- Consumes: `Modifier`, `ModifierGroup`, `Repeat`, `Constraint`, `Cost`, `Profile`, `SelectionEntry` (Task 2); `EvalContext`, `countSelections` (Task 5); `conditionsPass` (Task 6).
- Produces:
  - `interface EffectiveEntry { hidden: boolean; name: string; costs: Cost[]; categoryIds: Id[];
      constraints: Constraint[]; profiles: Profile[] }`
  - `function applyModifiers(ctx: EvalContext, base: EffectiveEntry,
      modifiers: Modifier[], modifierGroups: ModifierGroup[]): EffectiveEntry` — returns a new object; never mutates `base`.
  - `function repeatCount(ctx: EvalContext, repeats: Repeat[]): number` — product/sum of repeat multipliers (each repeat = `floor(count/value) * repeats`, `roundUp` rounds up instead); `1` when there are no repeats.

- [ ] **Step 1: Write the failing test** `src/engine/modifiers.test.ts`:

```ts
test('set modifier replaces a characteristic field when its condition passes', () => {
  const eff = applyModifiers(ctxPass, baseWithMovement('6"/Infantry'),
    [mod({ type: 'set', field: MOVE_ID, value: '8"/Flying' })], []);
  expect(movementOf(eff)).toBe('8"/Flying');
});
test('a modifier whose condition fails does nothing', () => {
  const eff = applyModifiers(ctxFail, baseWithMovement('6"/Infantry'),
    [mod({ type: 'set', field: MOVE_ID, value: '8"/Flying' })], []);
  expect(movementOf(eff)).toBe('6"/Infantry');
});
test('increment/decrement adjust a numeric cost', () => {
  const eff = applyModifiers(ctxPass, baseWithDucats(3),
    [mod({ type: 'increment', field: DUCATS_ID, value: '2' })], []);
  expect(ducatsOf(eff)).toBe(5);
});
test('add category inserts a category id', () => {
  const eff = applyModifiers(ctxPass, baseNoCats(),
    [mod({ type: 'add', field: 'category', value: TOUGH_ID })], []);
  expect(eff.categoryIds).toContain(TOUGH_ID);
});
test('a repeat multiplies an increment by the counted quantity', () => {
  // 3 matching selections, repeat value 1 → multiplier 3
  const eff = applyModifiers(ctxCount(3), baseWithDucats(0),
    [mod({ type: 'increment', field: DUCATS_ID, value: '1', repeats: [rep({ value: 1, repeats: 1 })] })], []);
  expect(ducatsOf(eff)).toBe(3);
});
test('a modifierGroup applies its inner modifiers only when the group condition passes', () => {
  expect(ducatsOf(applyModifiers(ctxFail, baseWithDucats(0), [],
    [mgroup([mod({ type: 'increment', field: DUCATS_ID, value: '5' })], { conditionFails: true })]))).toBe(0);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- modifiers`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/modifiers.ts`.** For each modifier in order: skip unless `conditionsPass`; compute `repeatCount` and apply the effect that many times. Dispatch on `field`: `hidden`→boolean; `name`→string op (`set`/`append`/`prepend`); `category`→`add`/`remove` id in `categoryIds`; a cost-type id→numeric `set`/`increment`/`decrement` on the matching `costs` entry; a characteristic type id→`set`/`append`/… on the matching profile characteristic text; a constraint id→`set`/`increment`/`decrement` the matching constraint's `value` (this is how max limits flex). `modifierGroup`: if its own conditions pass, recurse into its modifiers/groups. Always build and return a fresh `EffectiveEntry`.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- modifiers`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/modifiers.ts src/engine/modifiers.test.ts
git commit -m "apply modifiers, modifier groups and repeats to entries"
```

---

### Task 8: Cost computation

**Files:**
- Create: `src/engine/cost.ts`
- Test: `src/engine/cost.test.ts`

**Interfaces:**
- Consumes: `GameData` (Task 3); `Roster`, `allSelections`, `SelectionInstance` (Task 4); `EvalContext` builders (Task 5); `applyModifiers`/`EffectiveEntry` (Task 7).
- Produces:
  - `function effectiveCosts(ctx: EvalContext, sel: SelectionInstance): Cost[]` — the selection's base costs after modifiers, **not** multiplied by `number`.
  - `function computeCosts(data: GameData, roster: Roster): Record<Id, number>` — total per cost-type id over the whole roster, each selection's effective cost × its `number`, summed over nesting.
  - `function costLimitStatus(data: GameData, roster: Roster): { typeId: Id; total: number; limit: number; over: boolean }[]` — one row per cost type that has a limit (roster `costLimits` override, else `defaultCostLimit` when ≥0); `over` is `total > limit` (strict).

- [ ] **Step 1: Write the failing test** `src/engine/cost.test.ts`:

```ts
test('totals ducats across nested selections times their quantity', () => {
  // model 3 ducats + upgrade 4 ducats × number 2 = 11
  expect(computeCosts(data, rosterWith([{ ducats: 3 }, { ducats: 4, number: 2 }]))['8d43-33fd-332d-17a6']).toBe(11);
});
test('a roster exactly at the limit is not over; one ducat past is over', () => {
  expect(costLimitStatus(data, rosterAtDucats(700, 700))[0].over).toBe(false);
  expect(costLimitStatus(data, rosterAtDucats(701, 700))[0].over).toBe(true);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- cost`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/cost.ts`** per the signatures; `effectiveCosts` runs `applyModifiers` on the entry's base state and reads its `costs`.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- cost`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/cost.ts src/engine/cost.test.ts
git commit -m "compute effective and total roster costs with limit status"
```

---

### Task 8.5: Effective source resolution (link↔target merge) [inserted during execution — ruling R10]

**Why inserted:** A `SelectionInstance` added from an `entryLink` stores `entryId = link.id` (links are not in the node index) and keeps only the link's `baseCosts`; its link-level constraints/modifiers and its target entry's constraints/modifiers/profiles/children are not reachable. An empirical scan of the 1184 TC entryLinks found 235 with own constraints, 334 with own modifiers, 321 with own costs — so a link-added selection cannot be validated or costed correctly without merging link + target. Tasks 9 (constraints) and 10 (validate) both depend on this, and Task 8's `effectiveCosts` is only correct for direct entries until it is rewired here.

**Files:**
- Modify: `src/data/game-data.ts` (add an EntryLink index)
- Create: `src/engine/source.ts`
- Modify: `src/engine/cost.ts` (`effectiveCosts` uses the resolver)
- Test: `src/engine/source.test.ts`, extend `src/engine/cost.test.ts`

**Interfaces:**
- Consumes: `GameData` (Task 3), `EntryLink`/`SelectionEntry`/`SelectionEntryGroup`/`Constraint`/`Modifier`/`ModifierGroup`/`Cost`/`Profile` (Task 2), `SelectionInstance` (Task 4).
- Produces:
  - `GameData.entryLink(id: Id): EntryLink | undefined` — every `entryLink` across all documents indexed by its own id at load time.
  - `interface EffectiveSource { constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[]; costs: Cost[]; profiles: Profile[]; categoryIds: Id[] }`
  - `function effectiveSource(data: GameData, sel: SelectionInstance): EffectiveSource` — merge rules (ruling R10): direct entry (`node(entryId)` found) → the entry's own fields. Link (`entryLink(entryId)` found) → `target = resolveEntryLink(link)`; `constraints = [...target.constraints, ...link.constraints]`; `modifiers`/`modifierGroups` likewise (UNION, target first); `costs` = merge by `typeId`, link overrides target per type, keep target-only and link-only types; `profiles` + child entries = target's; `categoryIds` = union of target and link `categoryLinks` targetIds. Dangling link (no target) → link-only, never crash. Neither found → empty `EffectiveSource` with `costs = sel.baseCosts`.

- [ ] **Step 1: Write the failing tests** (`source.test.ts`): a direct entry returns its own constraints/costs; a link whose target has a `max` constraint AND the link adds another returns BOTH; a link cost of the same typeId as the target overrides it; a link cost of a new typeId is added to the target's; a dangling link returns the link's own fields and does not throw.
- [ ] **Step 2: Run to verify they fail.** Run: `npm test -- source`. Expected: FAIL.
- [ ] **Step 3: Implement** the `entryLink` index in `game-data.ts` and `effectiveSource` in `source.ts`; rewire `cost.ts` `effectiveCosts` so its base `EffectiveEntry.costs = effectiveSource(data, sel).costs` and it applies `effectiveSource(...).modifiers`/`modifierGroups` (so link-added selections get target modifiers). Keep direct-entry behavior identical.
- [ ] **Step 4: Run to verify they pass** and the full suite stays green. Run: `npm test` and `npx tsc --noEmit`.
- [ ] **Step 5: Commit.**

```bash
git add src/data/game-data.ts src/engine/source.ts src/engine/source.test.ts src/engine/cost.ts src/engine/cost.test.ts
git commit -m "resolve effective source by merging entry links with their targets"
```

---

### Task 9: Constraint evaluation

**Files:**
- Create: `src/engine/constraints.ts`
- Test: `src/engine/constraints.test.ts`

**Interfaces:**
- Consumes: `Constraint` (Task 2); `GameData` (Task 3); roster types + `allSelections` (Task 4); `EvalContext`, `countSelections` (Task 5); `conditionsPass` (Task 6, for constraints that carry conditions); `applyModifiers` (Task 7, so a constraint's `value` reflects modifiers); `computeCosts`/`effectiveCosts` (Task 8, for cost-field constraints and `percentValue`).
- Produces:
  - `interface ConstraintViolation { instanceId: string; constraintId: Id; type: 'min' | 'max';
      field: string; limit: number; actual: number; entryName: string }`
  - `function evaluateConstraints(data: GameData, roster: Roster): ConstraintViolation[]` — for every selection, read the source entry's (and resolved entry-link's) effective constraints; compute `actual` via `countSelections` (field `selections`) or cost sum (cost-type-id field); `limit` is the constraint `value`, taken as a percentage of the relevant cost total when `percentValue`; emit a violation when `max` and `actual > limit`, or `min` and `actual < limit`.

- [ ] **Step 1: Write the failing test** `src/engine/constraints.test.ts`:

```ts
test('flags a max-1 constraint when two matching selections exist', () => {
  // entry with a shared max constraint value 1 on childId, roster has 2
  const v = evaluateConstraints(data, rosterViolatingMax1());
  expect(v).toContainEqual(expect.objectContaining({ type: 'max', limit: 1, actual: 2 }));
});
test('flags a min constraint that is unmet', () => {
  const v = evaluateConstraints(data, rosterMissingRequiredLeader());
  expect(v.some(x => x.type === 'min' && x.actual < x.limit)).toBe(true);
});
test('a satisfied roster yields no constraint violations', () => {
  expect(evaluateConstraints(data, validMinimalRoster())).toEqual([]);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- constraints`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/constraints.ts`** per the signatures. Resolve each selection's effective constraints through `applyModifiers`; skip a constraint whose attached conditions fail; `percentValue` limits are `value/100 * total-in-scope`.

- [ ] **Step 4: Run to verify it passes.** Run: `npm test -- constraints`. Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/constraints.ts src/engine/constraints.test.ts
git commit -m "evaluate min/max constraints into violations"
```

---

### Task 10: Top-level roster validation

**Files:**
- Create: `src/engine/validate.ts`
- Create: `src/index.ts` (public library surface: re-export `GameData`, roster functions, `validateRoster`, key types)
- Test: `src/engine/validate.test.ts`

**Interfaces:**
- Consumes: `costLimitStatus` (Task 8); `evaluateConstraints` (Task 9); `GameData`, `Roster`.
- Produces:
  - `interface Violation { severity: 'error' | 'warning'; code: 'cost-over-limit' | 'constraint-max' | 'constraint-min'; message: string; instanceId?: string }`
  - `interface ValidationResult { ok: boolean; errors: Violation[]; warnings: Violation[] }`
  - `function validateRoster(data: GameData, roster: Roster): ValidationResult` — cost over a limit → a `warning` (`cost-over-limit`); a `max` constraint breach → `error` (`constraint-max`); an unmet `min` → `error` (`constraint-min`). `ok` is `errors.length === 0`.

- [ ] **Step 1: Write the failing test** `src/engine/validate.test.ts` (the spec's worked example):

```ts
const data = await GameData.loadTrenchCrusade(...);
test('a 700-ducat roster filled to 705 produces a cost warning', () => {
  const r = rosterAtDucats(705, 700);
  const res = validateRoster(data, r);
  expect(res.warnings.some(w => w.code === 'cost-over-limit')).toBe(true);
});
test('a roster exactly at 700 has no cost warning', () => {
  expect(validateRoster(data, rosterAtDucats(700, 700)).warnings
    .some(w => w.code === 'cost-over-limit')).toBe(false);
});
test('a max-constraint breach is an error and sets ok=false', () => {
  const res = validateRoster(data, rosterViolatingMax1());
  expect(res.errors.some(e => e.code === 'constraint-max')).toBe(true);
  expect(res.ok).toBe(false);
});
test('a legal roster validates ok', () => {
  expect(validateRoster(data, validMinimalRoster()).ok).toBe(true);
});
```

- [ ] **Step 2: Run to verify it fails.** Run: `npm test -- validate`. Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/validate.ts` and `src/index.ts`.** Compose `costLimitStatus` + `evaluateConstraints` into `ValidationResult`; write human messages (FR), e.g. `` `Dépassement : ${total}/${limit} ducats` ``.

- [ ] **Step 4: Run to verify it passes, and the whole suite is green.** Run: `npm test`. Expected: all tasks' tests PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/engine/validate.ts src/index.ts src/engine/validate.test.ts
git commit -m "validate a roster into errors and warnings"
```

---

## Self-Review

**1. Spec coverage.** « Source BSData » → Tasks 1–3 parse/index the real TC files. « Les règles s'appliquent automatiquement » and the red indicators → Tasks 5–10 (conditions, modifiers, constraints, costs, validation). The 700→705 red example → Task 10 test, boundary pinned in Task 8. The *3rd-wound red* example is campaign state, not a BattleScribe rule — out of scope here, deferred to the game-mode plan (noted in the roadmap, not a gap in this plan). JSON storage, photos, XP, export/import, PWA → other plans by design.

**2. Step scan.** Each step is one action (scaffold / write a named test / implement a given signature / run a named command / commit). Bodies appear only where an algorithm isn't determined by the signature (modifier field dispatch, scope resolution) and are prose, not transcripts.

**3. Type consistency.** `GameData.node`, `resolveEntryLink`, `EvalContext`, `countSelections`, `conditionsPass`, `applyModifiers`/`EffectiveEntry`, `effectiveCosts`/`computeCosts`/`costLimitStatus`, `evaluateConstraints`/`ConstraintViolation`, `validateRoster`/`ValidationResult`/`Violation` are each defined once and consumed with the same names/shapes downstream. Cost-type and char-type ids are the verbatim spec ids.

**4. Review Focus.** Zipped input → Task 1 test; dangling targetId → Task 3 test; cost boundary 700/701 → Task 8 + Task 10 tests; non-`self` scopes from depth → Task 5 tests; `includeChildSelections` depth → Task 5 tests. All five are pinned.

**5. Proportion.** The plan is dominated by type declarations and test names with the spec's exact values — the decisions an implementer can't invent — not by function bodies. The one large block (Task 2 data model) is an interface contract reused by eight later tasks, not a transcript.
