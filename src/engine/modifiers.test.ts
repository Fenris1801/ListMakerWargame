import { describe, expect, test } from 'vitest';
import type { Condition, Modifier, ModifierGroup, Repeat } from '../data/types';
import type { GameData } from '../data/game-data';
import type { Force, Roster, SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';
import { applyModifiers, repeatCount, type EffectiveEntry } from './modifiers';

const MOVE_ID = 'move-char';
const DUCATS_ID = '8d43-33fd-332d-17a6';
const TOUGH_ID = 'cat-tough';
const MAX_ID = 'max-constraint';

const ctxCount = (n: number): EvalContext => {
  const selections: SelectionInstance[] = n > 0 ? [{ instanceId: 'i', entryId: 'x', matchIds: ['x'], name: 'x',
    entryType: 'upgrade', number: n, baseCosts: [], categoryIds: [], selections: [] }] : [];
  const force: Force = { forceId: 'f', name: 'F', catalogueId: 'c', forceEntryId: 'fe', selections };
  const roster: Roster = { rosterId: 'r', name: 'R', gameSystemId: 'g', costLimits: {}, forces: [force] };
  return { data: {} as GameData, roster, force, self: null, ancestors: [] };
};
const ctxPass = ctxCount(1);
const ctxFail = ctxCount(0);

const passCond: Condition = { type: 'atLeast', field: 'selections', scope: 'force', value: 1, childId: 'x',
  percentValue: false, includeChildSelections: false, shared: false };
const mod = (o: Partial<Modifier>): Modifier => ({ type: 'set', field: '', value: '', conditions: [passCond],
  conditionGroups: [], repeats: [], ...o });
const rep = (o: Partial<Repeat>): Repeat => ({ repeats: 1, field: 'selections', scope: 'force', value: 1, childId: 'x',
  percentValue: false, includeChildSelections: false, roundUp: false, shared: false, ...o });
const mgroup = (modifiers: Modifier[], o: Partial<ModifierGroup> = {}): ModifierGroup =>
  ({ type: 'and', conditions: [passCond], conditionGroups: [], modifiers, modifierGroups: [], repeats: [], ...o });

const baseEntry = (o: Partial<EffectiveEntry> = {}): EffectiveEntry => ({ hidden: false, name: 'Base', costs: [],
  categoryIds: [], constraints: [], profiles: [], ...o });
const baseWithMovement = (text: string) => baseEntry({ profiles: [{ id: 'p', name: 'P', typeId: 't', typeName: 'T',
  hidden: false, modifiers: [], characteristics: [{ typeId: MOVE_ID, name: 'Movement', text }] }] });
const movementOf = (e: EffectiveEntry) => e.profiles[0].characteristics[0].text;
const baseWithDucats = (v: number) => baseEntry({ costs: [{ typeId: DUCATS_ID, name: 'ducats', value: v }] });
const ducatsOf = (e: EffectiveEntry) => e.costs.find(c => c.typeId === DUCATS_ID)!.value;

describe('applyModifiers', () => {
  test('set modifier replaces a characteristic field when its condition passes', () => {
    const eff = applyModifiers(ctxPass, baseWithMovement('6"/Infantry'),
      [mod({ type: 'set', field: MOVE_ID, value: '8"/Flying' })], []);
    expect(movementOf(eff)).toBe('8"/Flying');
  });
  test('a modifier whose condition fails does nothing', () => {
    const eff = applyModifiers(ctxFail, baseWithMovement('6"/Infantry'),
      [mod({ type: 'set', field: MOVE_ID, value: '8"/Flying' })], []);
    expect(movementOf(eff)).toBe('6"/Infantry');
  });
  test('increment/decrement adjust a numeric cost', () => {
    expect(ducatsOf(applyModifiers(ctxPass, baseWithDucats(3),
      [mod({ type: 'increment', field: DUCATS_ID, value: '2' })], []))).toBe(5);
    expect(ducatsOf(applyModifiers(ctxPass, baseWithDucats(3),
      [mod({ type: 'decrement', field: DUCATS_ID, value: '2' })], []))).toBe(1);
  });
  test('add category inserts a category id, remove deletes it', () => {
    const added = applyModifiers(ctxPass, baseEntry(), [mod({ type: 'add', field: 'category', value: TOUGH_ID })], []);
    expect(added.categoryIds).toContain(TOUGH_ID);
    const removed = applyModifiers(ctxPass, added, [mod({ type: 'remove', field: 'category', value: TOUGH_ID })], []);
    expect(removed.categoryIds).not.toContain(TOUGH_ID);
  });
  test('a repeat multiplies an increment by the counted quantity', () => {
    const eff = applyModifiers(ctxCount(3), baseWithDucats(0),
      [mod({ type: 'increment', field: DUCATS_ID, value: '1', repeats: [rep({ value: 1, repeats: 1 })] })], []);
    expect(ducatsOf(eff)).toBe(3);
  });
  test('a modifierGroup applies its inner modifiers only when the group condition passes', () => {
    const inner = [mod({ type: 'increment', field: DUCATS_ID, value: '5' })];
    expect(ducatsOf(applyModifiers(ctxFail, baseWithDucats(0), [], [mgroup(inner)]))).toBe(0);
    expect(ducatsOf(applyModifiers(ctxPass, baseWithDucats(0), [], [mgroup(inner)]))).toBe(5);
  });
  test('nested modifier groups recurse; a failed parent suppresses children', () => {
    const inner = [mod({ type: 'increment', field: DUCATS_ID, value: '5' })];
    const nested = mgroup([], { modifierGroups: [mgroup(inner)] });
    expect(ducatsOf(applyModifiers(ctxPass, baseWithDucats(0), [], [nested]))).toBe(5);
    const failedParent = mgroup([], { conditions: [], conditionGroups: [{ type: 'not', conditions: [passCond], conditionGroups: [] }],
      modifierGroups: [mgroup(inner)] });
    expect(ducatsOf(applyModifiers(ctxPass, baseWithDucats(0), [], [failedParent]))).toBe(0);
  });
  test('hidden, name, and constraint fields', () => {
    const base = baseEntry({ hidden: true, name: 'Mid', constraints: [{ id: MAX_ID, type: 'max', field: 'selections',
      scope: 'parent', value: 1, percentValue: false, includeChildSelections: false, shared: false }] });
    const eff = applyModifiers(ctxPass, base, [
      mod({ field: 'hidden', value: 'false' }),
      mod({ type: 'append', field: 'name', value: '!' }),
      mod({ type: 'prepend', field: 'name', value: '>' }),
      mod({ type: 'increment', field: MAX_ID, value: '2' }),
    ], []);
    expect(eff.hidden).toBe(false);
    expect(eff.name).toBe('>Mid!');
    expect(eff.constraints[0].value).toBe(3);
  });
  test('unknown field is a no-op', () => {
    const eff = applyModifiers(ctxPass, baseWithDucats(3), [mod({ field: 'nope', value: '9' })], []);
    expect(eff).toEqual(baseWithDucats(3));
  });
  test('never mutates base', () => {
    const base = baseWithMovement('6"');
    base.costs.push({ typeId: DUCATS_ID, name: 'd', value: 1 });
    base.constraints.push({ id: MAX_ID, type: 'max', field: 'selections', scope: 'parent', value: 1,
      percentValue: false, includeChildSelections: false, shared: false });
    const snapshot = structuredClone(base);
    const eff = applyModifiers(ctxPass, base, [
      mod({ field: MOVE_ID, value: '9"' }), mod({ type: 'increment', field: DUCATS_ID, value: '4' }),
      mod({ type: 'add', field: 'category', value: TOUGH_ID }), mod({ type: 'increment', field: MAX_ID, value: '1' }),
      mod({ field: 'name', value: 'New' }),
    ], []);
    expect(base).toEqual(snapshot);
    expect(eff).not.toBe(base);
  });
});

describe('repeatCount', () => {
  test('1 with no repeats', () => expect(repeatCount(ctxCount(4), [])).toBe(1));
  test('floors count/value times repeats; roundUp ceils', () => {
    expect(repeatCount(ctxCount(5), [rep({ value: 2, repeats: 3 })])).toBe(6);
    expect(repeatCount(ctxCount(5), [rep({ value: 2, repeats: 3, roundUp: true })])).toBe(9);
  });
  test('multiple repeats multiply', () => {
    expect(repeatCount(ctxCount(4), [rep({}), rep({ value: 2 })])).toBe(8);
  });
});
