import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import {
  GameData, createRoster, exportList, parseImport, resolveImport,
  InMemoryListStore, CURRENT_SCHEMA_VERSION,
} from '../index';
import type { SavedList } from '../index';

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
