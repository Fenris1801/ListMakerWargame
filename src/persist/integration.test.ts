import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import {
  GameData, createRoster, exportList, parseImport, resolveImport,
  InMemoryListStore, addSelection, CURRENT_SCHEMA_VERSION,
} from '../index';
import type { SavedList } from '../index';

import type { SelectionEntry, SelectionEntryGroup } from '../data/types';

const data = await GameData.loadTrenchCrusade(async name =>
  new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));

type Container = { selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[] };
function findEntry(c: Container, pred: (e: SelectionEntry) => boolean): SelectionEntry | undefined {
  return c.selectionEntries.find(pred)
    ?? [...c.selectionEntries, ...c.selectionEntryGroups].map(x => findEntry(x, pred)).find(Boolean);
}
const homunculus = () => {
  for (const cat of data.catalogues) {
    const found = findEntry({ selectionEntries: cat.sharedSelectionEntries, selectionEntryGroups: [] }, e => e.name === 'Homunculus')
      ?? findEntry(cat, e => e.name === 'Homunculus');
    if (found) return found;
  }
  throw new Error('Homunculus not found');
};

test('a real roster survives export, parse, store and re-read', async () => {
  const roster = createRoster(data, 'Crusade', 700);
  const entry = homunculus();
  const parent = addSelection(roster.forces[0], entry, 2);
  addSelection(parent, entry);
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
