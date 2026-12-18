import { describe, expect, test } from 'vitest';
import type { SavedList } from './types';
import { resolveImport, withFreshId, type ImportConflict, type ImportNew } from './import';

const sample = (over: Partial<SavedList> = {}): SavedList => ({
  schemaVersion: 1, id: 'a1', modifiedAt: '2026-12-17T10:00:00.000Z',
  gameId: 'trench-crusade', dataVersion: '1.0', name: 'My Warband', factionId: 'fac1',
  mode: 'campagne', roster: { rosterId: 'r1', name: 'My Warband', gameSystemId: 'gs1',
    costLimits: {}, forces: [] }, ...over,
});

describe('import', () => {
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
});
