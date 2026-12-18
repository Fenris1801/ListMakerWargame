import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import type { SavedList } from './types';
import { IdbListStore } from './idb-store';

const sample = (over: Partial<SavedList> = {}): SavedList => ({
  schemaVersion: 1, id: 'a1', modifiedAt: '2026-12-17T10:00:00.000Z',
  gameId: 'trench-crusade', dataVersion: '1.0', name: 'My Warband', factionId: 'fac1',
  mode: 'campagne', roster: { rosterId: 'r1', name: 'My Warband', gameSystemId: 'gs1',
    costLimits: {}, forces: [] }, ...over,
});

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
