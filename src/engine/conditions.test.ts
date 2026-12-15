import { describe, expect, test } from 'vitest';
import type { Comparator, Condition, ConditionGroup } from '../data/types';
import type { GameData } from '../data/game-data';
import type { Force, Roster, SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';
import { conditionsPass, evaluateCondition, evaluateConditionGroup } from './conditions';

const DUCATS = '8d43-33fd-332d-17a6';
const GLORY = 'f3bb-a7e6-d476-f60b';

const sel = (entryId: string, number: number, costs: Record<string, number> = {},
  selections: SelectionInstance[] = []): SelectionInstance =>
  ({ instanceId: `i-${entryId}`, entryId, matchIds: [entryId], name: entryId, entryType: 'upgrade', number,
    baseCosts: Object.entries(costs).map(([typeId, value]) => ({ typeId, name: typeId, value })),
    categoryIds: [], selections });

const ctxOf = (selections: SelectionInstance[], costLimits: Record<string, number> = {}): EvalContext => {
  const force: Force = { forceId: 'f', name: 'F', catalogueId: 'c', forceEntryId: 'fe', selections };
  const roster: Roster = { rosterId: 'r', name: 'R', gameSystemId: 'g', costLimits, forces: [force] };
  return { data: {} as GameData, roster, force, self: null, ancestors: [] };
};
/** A context where counting `x` in scope 'force' yields exactly `n`. */
const ctxWithCount = (n: number): EvalContext => ctxOf(n > 0 ? [sel('x', n)] : []);

const cond = (o: Partial<Condition>): Condition => ({ type: 'atLeast', field: 'selections', scope: 'force',
  value: 1, percentValue: false, includeChildSelections: false, shared: false, ...o });
const grp = (type: ConditionGroup['type'], conditions: Condition[], conditionGroups: ConditionGroup[] = []):
  ConditionGroup => ({ type, conditions, conditionGroups });

describe('evaluateCondition', () => {
  test.each<[Comparator, number, number, boolean]>([
    ['atLeast', 1, 2, true], ['atLeast', 3, 2, false],
    ['atMost', 2, 2, true], ['atMost', 1, 2, false],
    ['equalTo', 2, 2, true], ['equalTo', 3, 2, false],
    ['notEqualTo', 2, 2, false], ['notEqualTo', 3, 2, true],
    ['greaterThan', 1, 2, true], ['greaterThan', 2, 2, false],
    ['lessThan', 3, 2, true], ['lessThan', 2, 2, false],
    ['never', 0, 99, false],
  ])('comparator %s value %i vs count %i -> %s', (type, value, count, expected) => {
    expect(evaluateCondition(ctxWithCount(count), cond({ type, value, childId: 'x' }))).toBe(expected);
  });
  test('instanceOf / notInstanceOf test presence of the childId in scope', () => {
    expect(evaluateCondition(ctxWithCount(1), cond({ type: 'instanceOf', childId: 'x' }))).toBe(true);
    expect(evaluateCondition(ctxWithCount(0), cond({ type: 'instanceOf', childId: 'x' }))).toBe(false);
    expect(evaluateCondition(ctxWithCount(0), cond({ type: 'notInstanceOf', childId: 'x' }))).toBe(true);
    expect(evaluateCondition(ctxWithCount(1), cond({ type: 'notInstanceOf', childId: 'x' }))).toBe(false);
  });
  test('a cost-type field sums baseCosts of that type across the scope', () => {
    const ctx = ctxOf([sel('a', 1, { [DUCATS]: 50, [GLORY]: 1 }, [sel('b', 1, { [DUCATS]: 30 })]), sel('c', 1, { [DUCATS]: 20 })]);
    const direct = { field: DUCATS, type: 'equalTo' as const };
    expect(evaluateCondition(ctx, cond({ ...direct, value: 70 }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ ...direct, value: 100, includeChildSelections: true }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ field: GLORY, type: 'equalTo', value: 1 }))).toBe(true);
  });
  test('limit::<costId> compares against remaining room under the roster cost limit', () => {
    const ctx = ctxOf([sel('a', 1, { [DUCATS]: 50 }, [sel('b', 1, { [DUCATS]: 650 })])], { [DUCATS]: 700 });
    const limit = { field: `limit::${DUCATS}` };
    expect(evaluateCondition(ctx, cond({ ...limit, type: 'equalTo', value: 0 }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ ...limit, type: 'lessThan', value: 1 }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ ...limit, type: 'atLeast', value: 1 }))).toBe(false);
  });
  test('cost sums (type-id field and limit::) multiply each selection by its number', () => {
    const ctx = ctxOf([sel('a', 2, { [DUCATS]: 50 }, [sel('b', 3, { [DUCATS]: 10 })])], { [DUCATS]: 700 });
    expect(evaluateCondition(ctx, cond({ field: DUCATS, type: 'equalTo', value: 100 }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ field: DUCATS, type: 'equalTo', value: 130, includeChildSelections: true }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ field: `limit::${DUCATS}`, type: 'equalTo', value: 570 }))).toBe(true);
  });
  test('limit:: with no roster limit is unbounded room', () => {
    const ctx = ctxOf([sel('a', 1, { [DUCATS]: 50 })]);
    expect(evaluateCondition(ctx, cond({ field: `limit::${DUCATS}`, type: 'atLeast', value: 1000 }))).toBe(true);
    expect(evaluateCondition(ctx, cond({ field: `limit::${DUCATS}`, type: 'atMost', value: 1000 }))).toBe(false);
  });
});

describe('condition groups', () => {
  const ctx = ctxWithCount(2);
  const passing = cond({ type: 'atLeast', value: 1, childId: 'x' });
  const failing = cond({ type: 'atLeast', value: 5, childId: 'x' });
  test('AND needs all, OR needs one, NOT is true only when no member holds', () => {
    expect(evaluateConditionGroup(ctx, grp('and', [passing, failing]))).toBe(false);
    expect(evaluateConditionGroup(ctx, grp('and', [passing, passing]))).toBe(true);
    expect(evaluateConditionGroup(ctx, grp('or', [passing, failing]))).toBe(true);
    expect(evaluateConditionGroup(ctx, grp('or', [failing, failing]))).toBe(false);
    expect(evaluateConditionGroup(ctx, grp('not', [passing]))).toBe(false);
    expect(evaluateConditionGroup(ctx, grp('not', [failing]))).toBe(true);
    expect(evaluateConditionGroup(ctx, grp('not', [passing, failing]))).toBe(false);
  });
  test('nested groups count as members', () => {
    expect(evaluateConditionGroup(ctx, grp('and', [passing], [grp('or', [failing, passing])]))).toBe(true);
    expect(evaluateConditionGroup(ctx, grp('and', [passing], [grp('not', [passing])]))).toBe(false);
    expect(evaluateConditionGroup(ctx, grp('or', [failing], [grp('not', [failing])]))).toBe(true);
  });
  test('conditionsPass ANDs conditions and groups; empty passes', () => {
    expect(conditionsPass(ctx, [], [])).toBe(true);
    expect(conditionsPass(ctx, [passing], [grp('or', [passing])])).toBe(true);
    expect(conditionsPass(ctx, [passing], [grp('or', [failing])])).toBe(false);
    expect(conditionsPass(ctx, [failing], [])).toBe(false);
  });
});
