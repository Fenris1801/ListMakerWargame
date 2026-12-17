import { describe, expect, test } from 'vitest';
import { CURRENT_SCHEMA_VERSION, ImportParseError, exportList, parseImport } from './schema';
import type { SavedList } from './types';

const sample = (over: Partial<SavedList> = {}): SavedList => ({
  schemaVersion: CURRENT_SCHEMA_VERSION, id: 'a1', modifiedAt: '2026-12-17T10:00:00.000Z',
  gameId: 'trench-crusade', dataVersion: '1.0', name: 'My Warband', factionId: 'fac1',
  mode: 'campagne', roster: { rosterId: 'r1', name: 'My Warband', gameSystemId: 'gs1',
    costLimits: {}, forces: [] }, ...over,
});

describe('schema', () => {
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
});
