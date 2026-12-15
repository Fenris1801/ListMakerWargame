import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import { GameData } from './game-data';
import type { Catalogue, EntryLink, GameSystem, SelectionEntry, SelectionEntryGroup } from './types';

const fsReader = (dir: string) => async (name: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(`${dir}/${name}`));

const data = await GameData.loadTrenchCrusade(fsReader('public/games/trench-crusade/bsdata'));

type Container = { entryLinks: EntryLink[]; selectionEntries: SelectionEntry[];
  selectionEntryGroups: SelectionEntryGroup[] };
function findEntryLink(c: Container, pred: (l: EntryLink) => boolean): EntryLink | undefined {
  return c.entryLinks.find(pred)
    ?? [...c.selectionEntries, ...c.selectionEntryGroups].map(x => findEntryLink(x, pred)).find(Boolean);
}

const emptyContainer = {
  categoryEntries: [], sharedSelectionEntries: [], sharedSelectionEntryGroups: [],
  sharedProfiles: [], sharedRules: [], selectionEntries: [], selectionEntryGroups: [], entryLinks: [],
};
const link = (id: string, targetId: string, linkType: EntryLink['linkType'] = 'selectionEntry'): EntryLink => ({
  id, targetId, name: id, linkType, hidden: false, costs: [], constraints: [], modifiers: [],
  modifierGroups: [], categoryLinks: [], infoLinks: [],
});
const entry = (id: string, children: SelectionEntry[] = []): SelectionEntry => ({
  kind: 'entry', id, name: id, entryType: 'upgrade', hidden: false, costs: [], profiles: [], infoLinks: [],
  categoryLinks: [], constraints: [], modifiers: [], modifierGroups: [], selectionEntries: children,
  selectionEntryGroups: [], entryLinks: [],
});
const system = (over: Partial<GameSystem>): GameSystem => ({
  docType: 'gameSystem', id: 'sys-0000-0000-0000-0001', name: 'S', revision: 1, costTypes: [],
  profileTypes: [], forceEntries: [], ...emptyContainer, ...over,
});

describe('GameData (real Trench Crusade files)', () => {
  test('indexes all playable factions', () => {
    expect(data.catalogues.map(c => c.name)).toEqual(expect.arrayContaining(
      ['New Antioch', 'Heretic Legion', 'Iron Sultanate', 'Black Grail', 'Trench Pilgrims']));
    expect(data.catalogues.every(c => !c.library)).toBe(true);
    expect(data.system.id).toBe('sys-4f3d-c5c9-7df1-ad01');
  });

  test('resolves an entryLink to its shared target', () => {
    const na = data.catalogues.find(c => c.name === 'New Antioch')!;
    const l = findEntryLink({ ...na, selectionEntries: [...na.selectionEntries, ...na.sharedSelectionEntries],
      selectionEntryGroups: [...na.selectionEntryGroups, ...na.sharedSelectionEntryGroups] }, x => x.name === 'Melee Weapons')!;
    expect(data.resolveEntryLink(l)?.kind).toBe('group');
  });

  test('finds nested entries and shared nodes by id', () => {
    expect(data.node('20db-0edb-9d5e-17c9')?.name).toBe('Melee Weapons');
    const na = data.catalogues.find(c => c.name === 'New Antioch')!;
    const nested = na.selectionEntries.flatMap(e => e.selectionEntries)[0];
    if (nested) expect(data.node(nested.id)).toBe(nested);
  });

  test('indexes category entries and rules', () => {
    const cat = data.system.categoryEntries[0] ?? data.catalogues.flatMap(c => c.categoryEntries)[0];
    expect(data.categoryEntry(cat.id)).toBe(cat);
    expect(data.categoryEntry('nope')).toBeUndefined();
    expect(data.rule('nope')).toBeUndefined();
  });

  test('every entry link in the real data resolves', () => {
    expect(data.unresolved).toEqual([]);
  });
});

describe('GameData.fromDocuments', () => {
  test('a dangling targetId is recorded, not thrown', () => {
    const data2 = GameData.fromDocuments([
      system({ entryLinks: [link('aaaa-0000-0000-0000', 'missing-0000-0000-0000')] }),
    ]);
    expect(() => data2.node('whatever')).not.toThrow();
    expect(data2.unresolved.some(u => u.targetId === 'missing-0000-0000-0000')).toBe(true);
  });

  test('resolveEntryLink records a dangling link once and returns undefined', () => {
    const data2 = GameData.fromDocuments([system({})]);
    const l = link('bbbb-0000-0000-0000', 'gone-0000-0000-0000');
    expect(data2.resolveEntryLink(l)).toBeUndefined();
    expect(data2.resolveEntryLink(l)).toBeUndefined();
    expect(data2.unresolved.filter(u => u.targetId === 'gone-0000-0000-0000')).toHaveLength(1);
  });

  test('indexes deeply nested entries and records dangling catalogueLinks', () => {
    const cat: Catalogue = {
      docType: 'catalogue', id: 'cat-0000-0000-0000-0001', name: 'C', gameSystemId: 'x', library: false,
      revision: 1, catalogueLinks: [{ id: 'cl', targetId: 'lib-missing', importRootEntries: true }],
      ...emptyContainer,
      sharedSelectionEntries: [entry('top', [entry('mid', [entry('deep')])])],
    };
    const d = GameData.fromDocuments([system({}), cat]);
    expect(d.node('deep')?.id).toBe('deep');
    expect(d.unresolved).toContainEqual({ fromId: 'cl', targetId: 'lib-missing', kind: 'catalogueLink' });
  });
});
