import { describe, expect, test } from 'vitest';
import type { GameData } from '../data/game-data';
import type { Roster, SelectionInstance } from '../roster/types';
import { costLimitStatus, computeCosts, effectiveCosts } from './cost';
import { eachSelectionContext } from './context';

const DUCATS = '8d43-33fd-332d-17a6';
const GLORY = 'f3bb-a7e6-d476-f60b';

const mkData = (nodes: Record<string, unknown> = {}, costTypes = [
  { id: DUCATS, name: 'Ducats', defaultCostLimit: -1 },
  { id: GLORY, name: 'Glory Points', defaultCostLimit: -1 },
]): GameData => ({ system: { costTypes }, node: (id: string) => nodes[id], entryLink: () => undefined }) as unknown as GameData;

interface Spec { ducats: number; number?: number }
const inst = (id: string, number: number, ducats: number, selections: SelectionInstance[] = []): SelectionInstance =>
  ({ instanceId: id, entryId: id, matchIds: [id], name: id, entryType: 'upgrade', number,
    baseCosts: [{ typeId: DUCATS, name: 'Ducats', value: ducats }], categoryIds: [], selections });

/** First spec is the model; the rest are upgrades nested under it. */
const rosterWith = ([model, ...upgrades]: Spec[], costLimits: Record<string, number> = {}): Roster => ({
  rosterId: 'r', name: 'R', gameSystemId: 'g', costLimits,
  forces: [{ forceId: 'f', name: 'F', catalogueId: 'c', forceEntryId: 'fe',
    selections: [inst('model', model.number ?? 1, model.ducats,
      upgrades.map((u, i) => inst(`up${i}`, u.number ?? 1, u.ducats)))] }],
});
const rosterAtDucats = (total: number, limit: number): Roster => rosterWith([{ ducats: total }], { [DUCATS]: limit });

const data = mkData();

describe('computeCosts', () => {
  test('totals ducats across nested selections times their quantity', () => {
    // model 3 ducats + upgrade 4 ducats × number 2 = 11
    expect(computeCosts(data, rosterWith([{ ducats: 3 }, { ducats: 4, number: 2 }]))[DUCATS]).toBe(11);
  });
  test('applies modifiers from the game-data entry', () => {
    const entry = { modifiers: [{ type: 'increment', field: DUCATS, value: '5', conditions: [], conditionGroups: [], repeats: [] }],
      modifierGroups: [], constraints: [], profiles: [], categoryLinks: [],
      costs: [{ typeId: DUCATS, name: 'Ducats', value: 3 }] };
    const d = mkData({ model: entry });
    expect(computeCosts(d, rosterWith([{ ducats: 3, number: 2 }]))[DUCATS]).toBe(16);
  });
});

describe('effectiveCosts', () => {
  test('is not multiplied by number and leaves baseCosts untouched', () => {
    const roster = rosterWith([{ ducats: 3, number: 4 }]);
    const [{ sel, ctx }] = eachSelectionContext(data, roster);
    expect(effectiveCosts(ctx, sel)).toEqual([{ typeId: DUCATS, name: 'Ducats', value: 3 }]);
  });
});

describe('costLimitStatus', () => {
  test('a roster exactly at the limit is not over; one ducat past is over', () => {
    expect(costLimitStatus(data, rosterAtDucats(700, 700))[0].over).toBe(false);
    expect(costLimitStatus(data, rosterAtDucats(701, 700))[0].over).toBe(true);
  });
  test('falls back to defaultCostLimit and skips -1 (no limit)', () => {
    const d = mkData({}, [{ id: DUCATS, name: 'Ducats', defaultCostLimit: 10 }, { id: GLORY, name: 'G', defaultCostLimit: -1 }]);
    expect(costLimitStatus(d, rosterWith([{ ducats: 12 }]))).toEqual([{ typeId: DUCATS, total: 12, limit: 10, over: true }]);
  });
  test('roster limit overrides the default', () => {
    const d = mkData({}, [{ id: DUCATS, name: 'Ducats', defaultCostLimit: 10 }]);
    expect(costLimitStatus(d, rosterWith([{ ducats: 12 }], { [DUCATS]: 20 }))[0]).toEqual(
      { typeId: DUCATS, total: 12, limit: 20, over: false });
  });
});

describe('eachSelectionContext', () => {
  test('walks depth-first with nearest-first ancestors and the containing force', () => {
    const roster = rosterWith([{ ducats: 1 }, { ducats: 2 }]);
    const rows = eachSelectionContext(data, roster);
    expect(rows.map(r => r.sel.instanceId)).toEqual(['model', 'up0']);
    expect(rows[0].ctx.ancestors).toEqual([]);
    expect(rows[1].ctx.ancestors.map(a => a.instanceId)).toEqual(['model']);
    expect(rows[1].ctx.self).toBe(rows[1].sel);
    expect(rows[1].ctx.force).toBe(roster.forces[0]);
  });
});

describe('effectiveCosts for link-added selections', () => {
  test('picks up the target entry cost and modifier', () => {
    const target = { costs: [{ typeId: DUCATS, name: 'Ducats', value: 10 }],
      modifiers: [{ type: 'increment', field: DUCATS, value: '5', conditions: [], conditionGroups: [], repeats: [] }],
      modifierGroups: [], constraints: [], profiles: [], categoryLinks: [] };
    const link = { id: 'lnk', targetId: 'tgt', costs: [], constraints: [], modifiers: [], modifierGroups: [], categoryLinks: [] };
    const d = { system: { costTypes: [] }, node: () => undefined,
      entryLink: (id: string) => (id === 'lnk' ? link : undefined),
      resolveEntryLink: () => target } as unknown as GameData;
    const roster = rosterWith([{ ducats: 0 }]);
    roster.forces[0].selections[0].entryId = 'lnk';
    expect(computeCosts(d, roster)[DUCATS]).toBe(15);
  });
});
