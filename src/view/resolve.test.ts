import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import { GameData } from '../data/game-data';
import type { SelectionEntry, SelectionEntryGroup } from '../data/types';
import type { SavedList } from '../persist/types';
import { addSelection, createRoster } from '../roster/roster';
import type { Roster } from '../roster/types';
import { resolveListView } from './resolve';

const data = await GameData.loadTrenchCrusade(async name =>
  new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));

const DUCATS = '8d43-33fd-332d-17a6';
type Container = { selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[] };
function findEntry(c: Container, pred: (e: SelectionEntry) => boolean): SelectionEntry | undefined {
  return c.selectionEntries.find(pred)
    ?? c.selectionEntryGroups.map(g => findEntry(g, pred)).find(Boolean);
}
function entryWithProfiles(): SelectionEntry {
  for (const cat of data.catalogues) {
    const found = findEntry(
      { selectionEntries: [...cat.sharedSelectionEntries, ...cat.selectionEntries], selectionEntryGroups: cat.selectionEntryGroups },
      e => e.profiles.length > 0 && e.costs.some(c => c.typeId === DUCATS && c.value > 0)
        && e.categoryLinks.length > 0);
    if (found) return found;
  }
  throw new Error('no profile-bearing entry found');
}
const savedFrom = (roster: Roster): SavedList => ({
  schemaVersion: 1, id: 'x', modifiedAt: '2026-01-01T00:00:00Z', gameId: 'trench-crusade',
  dataVersion: 'v', name: 'L', factionId: 'f', mode: 'campagne', roster,
});

describe('resolveListView', () => {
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
    const r = createRoster(data, 'Crusade', 0);
    addSelection(r.forces[0], entryWithProfiles());
    const view = resolveListView(data, savedFrom(r));
    expect(view.totals.some(t => t.over)).toBe(true);
    expect(view.warnings.length).toBeGreaterThan(0);
  });
  test('attaches instanceId violations to the nested selection only; id-less ones stay list-level', () => {
    const maxEntry = data.catalogues.flatMap(c => c.sharedSelectionEntries).find(e =>
      e.constraints.some(c => c.type === 'max' && c.value === 1 && c.field === 'selections'
        && c.scope === 'roster'));
    expect(maxEntry).toBeDefined();
    const r = createRoster(data, 'Crusade', 0); // limit 0 -> id-less cost-over-limit warning too
    const parent = addSelection(r.forces[0], entryWithProfiles());
    const kids = [addSelection(parent, maxEntry!), addSelection(parent, maxEntry!)];
    const view = resolveListView(data, savedFrom(r));
    const all = [...view.errors, ...view.warnings];
    const anchored = all.filter(v => v.code === 'constraint-max' && v.instanceId);
    expect(anchored.length).toBeGreaterThan(0);
    const psv = view.forces[0].selections[0];
    for (const v of anchored) {
      expect(kids.map(k => k.instanceId)).toContain(v.instanceId);
      const child = psv.selections.find(s => s.instanceId === v.instanceId)!;
      expect(child.violations).toContainEqual(v);
      expect(psv.violations).not.toContainEqual(v);
    }
    const idless = all.filter(v => v.instanceId === undefined);
    expect(idless.some(v => v.code === 'cost-over-limit')).toBe(true);
    const onSelections = [psv, ...psv.selections].flatMap(s => s.violations);
    for (const v of idless) expect(onSelections).not.toContainEqual(v);
    expect(view.ok).toBe(false);
  });
});
