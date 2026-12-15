import { describe, expect, test } from 'vitest';
import type { GameData } from '../data/game-data';
import type { Roster, SelectionInstance } from '../roster/types';
import { evaluateConstraints } from './constraints';

const con = (id: string, type: 'min' | 'max', scope: string, value: number) =>
  ({ id, type, field: 'selections', scope, value, percentValue: false, includeChildSelections: false, shared: false });
const entry = (constraints: unknown[] = []) => ({
  constraints, modifiers: [], modifierGroups: [], costs: [], profiles: [], categoryLinks: [] });
const data = (nodes: Record<string, unknown>): GameData => ({
  node: (id: string) => nodes[id], entryLink: () => undefined, resolveEntryLink: () => undefined,
}) as unknown as GameData;
const sel = (instanceId: string, entryId: string, selections: SelectionInstance[] = [], entryType: SelectionInstance['entryType'] = 'upgrade'): SelectionInstance =>
  ({ instanceId, entryId, matchIds: [entryId], name: entryId, entryType, number: 1, baseCosts: [], categoryIds: [], selections });
const roster = (selections: SelectionInstance[]): Roster => ({
  rosterId: 'r', name: 'r', gameSystemId: 'g', costLimits: {},
  forces: [{ forceId: 'f', name: 'f', catalogueId: 'c', forceEntryId: 'fe', selections }],
});

const D = data({
  U: entry([con('max1', 'max', 'parent', 1)]),
  G: entry([con('min1', 'min', 'self', 1)]),
  P: entry(),
});

describe('evaluateConstraints', () => {
  test('flags a max-1 constraint when two matching selections exist', () => {
    const r = roster([sel('p', 'P', [sel('u1', 'U'), sel('u2', 'U')], 'unit')]);
    const v = evaluateConstraints(D, r);
    expect(v).toContainEqual(expect.objectContaining({ type: 'max', limit: 1, actual: 2 }));
    expect(v.filter(x => x.constraintId === 'max1')).toHaveLength(1);
  });
  test('flags a min constraint that is unmet', () => {
    const v = evaluateConstraints(D, roster([sel('g', 'G', [], 'group')]));
    expect(v).toContainEqual(expect.objectContaining({ type: 'min', limit: 1, actual: 0, instanceId: 'g' }));
  });
  test('a satisfied roster yields no constraint violations', () => {
    const r = roster([sel('p', 'P', [sel('u1', 'U')], 'unit'), sel('g', 'G', [sel('x', 'P')], 'group')]);
    expect(evaluateConstraints(D, r)).toEqual([]);
  });
});
