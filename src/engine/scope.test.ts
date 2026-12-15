import { describe, expect, test } from 'vitest';
import type { GameData } from '../data/game-data';
import type { Force, Roster, SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';
import { countSelections, resolveScope } from './scope';

const sel = (entryId: string, entryType: SelectionInstance['entryType'], number = 1,
  selections: SelectionInstance[] = [], matchIds = [entryId]): SelectionInstance =>
  ({ instanceId: `i-${entryId}`, entryId, matchIds, name: entryId, entryType, number,
    baseCosts: [], categoryIds: [], selections });

const upgradeU = sel('u-id', 'upgrade', 2);
const modelA = sel('a-id', 'model', 1, [upgradeU]);
const linked = sel('link-id', 'upgrade', 3, [], ['link-id', 'target-id']);
const force: Force = { forceId: 'f', name: 'F', catalogueId: 'c', forceEntryId: 'fe', selections: [modelA, linked] };
const force2: Force = { forceId: 'f2', name: 'F2', catalogueId: 'c', forceEntryId: 'fe',
  selections: [sel('b-id', 'unit')] };
const roster: Roster = { rosterId: 'r', name: 'R', gameSystemId: 'g', costLimits: {}, forces: [force, force2] };
const data = {} as GameData;

const ctxAtForceRoot = (): EvalContext => ({ data, roster, force, self: null, ancestors: [] });
const ctxAtSelection = (self: SelectionInstance, ancestors: SelectionInstance[]): EvalContext =>
  ({ data, roster, force, self, ancestors });

describe('scope', () => {
  test('counts a childId at any depth with includeChildSelections', () => {
    const ctx = ctxAtForceRoot();
    expect(countSelections(ctx, { scope: 'roster', childId: 'u-id', includeChildSelections: true })).toBe(2);
    expect(countSelections(ctx, { scope: 'roster', childId: 'u-id', includeChildSelections: false })).toBe(0);
  });
  test('scope "self" counts only within the attached selection', () => {
    const ctx = ctxAtSelection(modelA, []);
    expect(countSelections(ctx, { scope: 'self', childId: 'u-id', includeChildSelections: true })).toBe(2);
    expect(countSelections(ctx, { scope: 'self', childId: 'u-id', includeChildSelections: false })).toBe(2);
    expect(countSelections(ctx, { scope: 'self', childId: 'a-id', includeChildSelections: true })).toBe(0);
  });
  test('scope "parent" resolves to the nearest ancestor', () => {
    const ctx = ctxAtSelection(upgradeU, [modelA]);
    expect(resolveScope(ctx, 'parent')).toEqual([modelA]);
    expect(resolveScope(ctxAtForceRoot(), 'parent')).toEqual([]);
  });
  test('force, roster, ancestor, primary-catalogue and model scopes', () => {
    const ctx = ctxAtSelection(upgradeU, [modelA]);
    expect(resolveScope(ctx, 'force')).toEqual(force.selections);
    expect(resolveScope(ctx, 'primary-catalogue')).toEqual(force.selections);
    expect(resolveScope(ctx, 'roster')).toEqual([...force.selections, ...force2.selections]);
    expect(resolveScope(ctx, 'ancestor')).toEqual([modelA]);
    expect(resolveScope(ctx, 'model')).toEqual([modelA]);
    expect(resolveScope(ctxAtSelection(modelA, []), 'model')).toEqual([modelA]);
    expect(resolveScope(ctxAtSelection(linked, []), 'model')).toEqual([]);
  });
  test('an id scope resolves to selections matching it, including link targets', () => {
    expect(resolveScope(ctxAtForceRoot(), 'a-id')).toEqual([modelA]);
    expect(resolveScope(ctxAtForceRoot(), 'u-id')).toEqual([upgradeU]);
    expect(resolveScope(ctxAtForceRoot(), 'target-id')).toEqual([linked]);
    expect(resolveScope(ctxAtForceRoot(), 'nope')).toEqual([]);
  });
  test('childId matches an entry link by its link id and its target id, summing number', () => {
    const ctx = ctxAtForceRoot();
    for (const childId of ['link-id', 'target-id'])
      expect(countSelections(ctx, { scope: 'force', childId, includeChildSelections: false })).toBe(3);
  });
  test('no childId counts every selection in scope; unknown childId counts 0', () => {
    const ctx = ctxAtForceRoot();
    expect(countSelections(ctx, { scope: 'force', includeChildSelections: true })).toBe(1 + 2 + 3);
    expect(countSelections(ctx, { scope: 'force', includeChildSelections: false })).toBe(1 + 3);
    expect(countSelections(ctx, { scope: 'roster', childId: 'missing', includeChildSelections: true })).toBe(0);
  });
  test('nested scope nodes do not double count a selection', () => {
    const upg = sel('u2', 'upgrade', 2);
    const inner = sel('m2', 'model', 1, [upg]);
    const outer = sel('x2', 'unit', 1, [inner]);
    const f: Force = { ...force, selections: [outer] };
    const ctx: EvalContext = { data, roster: { ...roster, forces: [f] }, force: f, self: upg, ancestors: [inner, outer] };
    expect(countSelections(ctx, { scope: 'ancestor', childId: 'u2', includeChildSelections: true })).toBe(2);
    expect(countSelections(ctx, { scope: 'ancestor', childId: 'm2', includeChildSelections: false })).toBe(1);
  });
});

describe('scope parent at the force root', () => {
  test('a top-level selection resolves parent to the force roots and counts within the force', () => {
    const ctx = ctxAtSelection(modelA, []);
    expect(resolveScope(ctx, 'parent')).toEqual([modelA, linked]);
    expect(countSelections(ctx, { scope: 'parent', childId: 'a-id', includeChildSelections: false })).toBe(1);
  });
});
