import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import {
  GameData, createRoster, addSelection, exportList, parseImport, resolveListView,
} from '../index';
import type { SavedList, SelectionEntry, SelectionEntryGroup, ListView } from '../index';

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
      e => e.profiles.length > 0 && e.costs.some(c => c.typeId === DUCATS && c.value > 0));
    if (found) return found;
  }
  throw new Error('no profile-bearing entry found');
}

describe('B2 end to end through the public entry point', () => {
  test('roster -> B1 export/import -> resolveListView matches the roster', () => {
    const roster = createRoster(data, 'E2E', 700);
    const parent = addSelection(roster.forces[0], entryWithProfiles());
    const child = addSelection(parent, entryWithProfiles());
    const saved: SavedList = {
      schemaVersion: 1, id: 'e2e', modifiedAt: '2026-01-01T00:00:00Z', gameId: 'trench-crusade',
      dataVersion: 'v', name: 'E2E', factionId: 'f', mode: 'campagne', roster,
    };
    const view: ListView = resolveListView(data, parseImport(exportList(saved)));
    expect(view.forces).toHaveLength(roster.forces.length);
    const top = view.forces[0].selections[0];
    expect(top.name).toBe(parent.name);
    expect(top.selections[0].instanceId).toBe(child.instanceId);
    expect(top.profiles[0].characteristics[0].value).toEqual(expect.any(String));
    expect(view.totals.some(t => t.typeId === DUCATS && t.total > 0)).toBe(true);
  });
});
