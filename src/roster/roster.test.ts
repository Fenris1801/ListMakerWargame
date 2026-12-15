import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import { GameData } from '../data/game-data';
import type { EntryLink, SelectionEntry, SelectionEntryGroup } from '../data/types';
import { addSelection, allSelections, createRoster, removeSelection } from './roster';

const data = await GameData.loadTrenchCrusade(async name =>
  new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));

type Container = { selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[] };
function findEntry(c: Container, pred: (e: SelectionEntry) => boolean): SelectionEntry | undefined {
  return c.selectionEntries.find(pred)
    ?? [...c.selectionEntries, ...c.selectionEntryGroups].map(x => findEntry(x, pred)).find(Boolean);
}
const homunculus = () => {
  for (const cat of data.catalogues) {
    const found = findEntry({ selectionEntries: cat.sharedSelectionEntries, selectionEntryGroups: [] }, e => e.name === 'Homunculus')
      ?? findEntry(cat, e => e.name === 'Homunculus');
    if (found) return found;
  }
  throw new Error('Homunculus not found');
};

describe('roster', () => {
  test('creates a roster with a ducat limit and one Warband force', () => {
    const r = createRoster(data, 'Test', 700);
    expect(r.costLimits['8d43-33fd-332d-17a6']).toBe(700);
    expect(r.forces).toHaveLength(1);
    expect(r.forces[0].forceEntryId).toBe('eef8-974d-98a4-8d2e');
    expect(r.gameSystemId).toBe(data.system.id);
  });

  test('adds and removes a selection, copying its base costs', () => {
    const r = createRoster(data, 'Test', 700);
    const sel = addSelection(r.forces[0], homunculus());
    expect(sel.baseCosts.some(c => c.typeId === '8d43-33fd-332d-17a6')).toBe(true);
    expect(sel.number).toBe(1);
    expect(allSelections(r)).toContain(sel);
    removeSelection(r.forces[0], sel.instanceId);
    expect(allSelections(r)).not.toContain(sel);
  });

  test('flattens nested selections and copies category ids', () => {
    const r = createRoster(data, 'Test', 700);
    const e = homunculus();
    const parent = addSelection(r.forces[0], e, 2);
    const child = addSelection(parent, e);
    expect(parent.number).toBe(2);
    expect(parent.categoryIds).toEqual(e.categoryLinks.map(c => c.targetId));
    expect(allSelections(r)).toEqual([parent, child]);
    removeSelection(parent, child.instanceId);
    expect(allSelections(r)).toEqual([parent]);
  });

  test('groups and links', () => {
    const r = createRoster(data, 'Test', 700);
    const group = { kind: 'group', id: 'g', name: 'G' } as SelectionEntryGroup;
    const gs = addSelection(r.forces[0], group);
    expect(gs.entryType).toBe('group');
    expect(gs.matchIds).toEqual(['g']);
    const link = { id: 'l', targetId: 't', name: 'L', linkType: 'selectionEntry',
      costs: [{ typeId: 'x', name: 'x', value: 5 }], categoryLinks: [] } as unknown as EntryLink;
    const s = addSelection(r.forces[0], link);
    expect(s.entryId).toBe('l');
    expect(s.matchIds).toEqual(['l', 't']);
    expect(s.baseCosts).toEqual(link.costs);
  });
});
