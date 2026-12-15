import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { GameData } from '../data/game-data';
import type { SelectionEntry } from '../data/types';
import { addSelection, createRoster } from '../roster/roster';
import type { Roster, SelectionInstance } from '../roster/types';
import { costLimitStatus } from './cost';
import { validateRoster } from './validate';

const DIR = join(process.cwd(), 'public/games/trench-crusade/bsdata');
const DUCATS = '8d43-33fd-332d-17a6';
let data: GameData;
beforeAll(async () => {
  data = await GameData.loadTrenchCrusade(name => readFile(join(DIR, name)));
});

const sharedEntries = (): SelectionEntry[] =>
  data.catalogues.flatMap(c => c.sharedSelectionEntries);

describe('validateRoster (real Trench Crusade data)', () => {
  test('data loads with every link resolved', () => {
    expect(data.unresolved).toHaveLength(0);
  });

  test('a legal empty roster validates ok', () => {
    const res = validateRoster(data, createRoster(data, 'x', 700));
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([]);
  });

  test('cost exactly at the limit is no warning; one over is a warning', () => {
    const entry = sharedEntries().find(e =>
      (e.entryType === 'model' || e.entryType === 'unit')
      && e.costs.some(c => c.typeId === DUCATS && c.value > 0));
    expect(entry).toBeDefined();
    const build = (limit: number) => {
      const r = createRoster(data, 'x', limit);
      const force = r.forces.find(f => data.system.forceEntries.some(fe => fe.id === f.forceEntryId && fe.name === 'Warband'));
      expect(force).toBeDefined();
      addSelection(force!, entry!);
      return r;
    };
    const ducatsRow = (r: Roster) => costLimitStatus(data, r).find(l => l.typeId === DUCATS);
    const row = ducatsRow(build(1_000_000));
    expect(row).toBeDefined();
    const total = row!.total;
    expect(total).toBeGreaterThan(0);
    const atLimit = validateRoster(data, build(total));
    expect(atLimit.warnings.some(w => w.code === 'cost-over-limit')).toBe(false);
    const over = validateRoster(data, build(total - 1));
    const w = over.warnings.find(x => x.code === 'cost-over-limit');
    expect(w).toBeDefined();
    expect(w!.message).toBe(`Dépassement : ${total}/${total - 1} ducats`);
    expect(over.ok).toBe(true); // cost overrun is a warning, not an error
  });

  test('a roster-scope max-1 breach is an error naming an added instance and sets ok=false', () => {
    const entry = sharedEntries().find(e =>
      e.constraints.some(c => c.type === 'max' && c.value === 1 && c.field === 'selections'
        && c.scope === 'roster'));
    expect(entry).toBeDefined();
    const r = createRoster(data, 'x', 700);
    const added = [addSelection(r.forces[0], entry!), addSelection(r.forces[0], entry!)];
    const res = validateRoster(data, r);
    const err = res.errors.find(e => e.code === 'constraint-max');
    expect(err).toBeDefined();
    expect(added.map(a => a.instanceId)).toContain(err!.instanceId);
    expect(res.ok).toBe(false);
  });

  test('a real roster-scope min-1 entry is satisfied by its own presence (no constraint-min)', () => {
    const entry = sharedEntries().find(e =>
      e.constraints.some(c => c.type === 'min' && c.value === 1 && c.field === 'selections'
        && c.scope === 'roster'));
    expect(entry).toBeDefined();
    const r = createRoster(data, 'x', 700);
    addSelection(r.forces[0], entry!);
    expect(validateRoster(data, r).errors.some(e => e.code === 'constraint-min')).toBe(false);
  });
});

describe('validateRoster (stub data: groups and min)', () => {
  const con = { id: 'gmin', type: 'min', field: 'selections', scope: 'self', value: 1,
    percentValue: false, includeChildSelections: false, shared: false };
  const group = { kind: 'group', id: 'GRP', name: 'GRP', hidden: false, constraints: [con],
    modifiers: [], modifierGroups: [], selectionEntries: [], selectionEntryGroups: [], entryLinks: [] };
  const stub = { node: (id: string) => (id === 'GRP' ? group : undefined),
    entryLink: () => undefined, resolveEntryLink: () => undefined,
    system: { costTypes: [] }, catalogues: [] } as unknown as GameData;
  const grpSel = (children: SelectionInstance[] = []): SelectionInstance => ({ instanceId: 'g', entryId: 'GRP',
    matchIds: ['GRP'], name: 'GRP', entryType: 'group', number: 1, baseCosts: [], categoryIds: [], selections: children });
  const rosterOf = (s: SelectionInstance[]): Roster => ({ rosterId: 'r', name: 'r', gameSystemId: 'g', costLimits: {},
    forces: [{ forceId: 'f', name: 'f', catalogueId: 'c', forceEntryId: 'fe', selections: s }] });

  test('a roster containing a group selection validates without throwing; empty mandatory group is constraint-min', () => {
    const res = validateRoster(stub, rosterOf([grpSel()]));
    expect(res.errors.some(e => e.code === 'constraint-min' && e.instanceId === 'g')).toBe(true);
    expect(res.ok).toBe(false);
  });
});
