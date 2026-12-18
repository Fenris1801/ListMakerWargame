import { describe, expect, test } from 'vitest';
import type { SavedList } from './types';
import { InMemoryListStore, duplicateList } from './store';

const sample = (over: Partial<SavedList> = {}): SavedList => ({
  schemaVersion: 1, id: 'a1', modifiedAt: '2026-12-17T10:00:00.000Z',
  gameId: 'trench-crusade', dataVersion: '1.0', name: 'My Warband', factionId: 'fac1',
  mode: 'campagne', roster: { rosterId: 'r1', name: 'My Warband', gameSystemId: 'gs1',
    costLimits: {}, forces: [] }, ...over,
});

describe('ListStore (in-memory)', () => {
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
});
