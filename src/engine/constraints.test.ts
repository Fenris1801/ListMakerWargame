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
  test('percentValue cost limit is taken against the in-scope total, not the roster total', () => {
    const cost = (v: number) => [{ typeId: 'duc', name: 'duc', value: v }];
    const pct = { ...con('pct', 'max', 'parent', 20), field: 'duc', percentValue: true };
    const d = data({ U: entry([pct]), X: entry(), P: entry() });
    const withCost = (s: SelectionInstance, v: number) => ({ ...s, baseCosts: cost(v) });
    const r = roster([
      sel('p', 'P', [withCost(sel('u', 'U'), 10), withCost(sel('x', 'X'), 30)], 'unit'),
      withCost(sel('big', 'P'), 100),
    ]);
    // in-scope total 40 -> limit 8 < actual 10 (roster-wide 140 would give 28 and pass)
    expect(evaluateConstraints(d, r)).toEqual([
      expect.objectContaining({ constraintId: 'pct', type: 'max', limit: 8, actual: 10 })]);
  });
  test('identical unanchored violations in different forces stay distinct', () => {
    const d = data({ M: entry([con('mp', 'min', 'parent', 1)]) });
    const two: Roster = { ...roster([sel('a', 'M')]),
      forces: [roster([sel('a', 'M')]).forces[0], { ...roster([sel('b', 'M')]).forces[0], forceId: 'f2' }] };
    expect(evaluateConstraints(d, two).map(v => v.instanceId)).toEqual(['a', 'b']);
  });
});
