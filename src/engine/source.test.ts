import { describe, expect, test } from 'vitest';
import type { GameData } from '../data/game-data';
import type { SelectionInstance } from '../roster/types';
import { readFile } from 'node:fs/promises';
import { GameData as RealGameData } from '../data/game-data';
import type { SelectionEntry, SelectionEntryGroup } from '../data/types';
import { addSelection, createRoster } from '../roster/roster';
import { eachSelectionContext } from './context';
import { effectiveCosts } from './cost';
import { effectiveEntry, effectiveSource } from './source';

const D = 'ducats';
const G = 'glory';
const c = (typeId: string, value: number) => ({ typeId, name: typeId, value });
const con = (id: string) => ({ id, type: 'max', field: 'selections', scope: 'parent', value: 1 });
const entry = (o: Record<string, unknown> = {}) => ({
  constraints: [], modifiers: [], modifierGroups: [], costs: [], profiles: [], categoryLinks: [], ...o });

const mk = (nodes: Record<string, unknown>, links: Record<string, any>): GameData => ({
  node: (id: string) => nodes[id],
  entryLink: (id: string) => links[id],
  resolveEntryLink: (l: any) => nodes[l.targetId],
}) as unknown as GameData;

const sel = (entryId: string, baseCosts = [c(D, 1)]): SelectionInstance =>
  ({ instanceId: 'i', entryId, matchIds: [entryId], name: 'n', entryType: 'upgrade', number: 1,
    baseCosts, categoryIds: [], selections: [] });

const link = (o: Record<string, unknown> = {}) => ({
  id: 'L', targetId: 'T', name: 'l', linkType: 'selectionEntry', hidden: false,
  costs: [], constraints: [], modifiers: [], modifierGroups: [], categoryLinks: [], infoLinks: [], ...o });

describe('effectiveSource', () => {
  test('direct entry returns its own fields', () => {
    const e = entry({ constraints: [con('a')], costs: [c(D, 5)], categoryLinks: [{ targetId: 'cat' }] });
    const s = effectiveSource(mk({ E: e }, {}), sel('E'));
    expect(s.constraints).toEqual([con('a')]);
    expect(s.costs).toEqual([c(D, 5)]);
    expect(s.categoryIds).toEqual(['cat']);
  });
  test('link unions target and link constraints, target first', () => {
    const d = mk({ T: entry({ constraints: [con('t')] }) }, { L: link({ constraints: [con('l')] }) });
    expect(effectiveSource(d, sel('L')).constraints.map(x => x.id)).toEqual(['t', 'l']);
  });
  test('link cost overrides same typeId and adds new typeIds', () => {
    const d = mk({ T: entry({ costs: [c(D, 5), c(G, 2)] }) }, { L: link({ costs: [c(D, 9)] }) });
    expect(effectiveSource(d, sel('L')).costs).toEqual([c(D, 9), c(G, 2)]);
    const d2 = mk({ T: entry({ costs: [c(D, 5)] }) }, { L: link({ costs: [c(G, 3)] }) });
    expect(effectiveSource(d2, sel('L')).costs).toEqual([c(D, 5), c(G, 3)]);
  });
  test('merged costs are fresh objects', () => {
    const t = c(D, 5);
    const s = effectiveSource(mk({ T: entry({ costs: [t] }) }, { L: link() }), sel('L'));
    expect(s.costs[0]).not.toBe(t);
  });
  test('dangling link uses link-only fields without throwing', () => {
    const d = mk({}, { L: link({ constraints: [con('l')], costs: [c(D, 4)], categoryLinks: [{ targetId: 'k' }] }) });
    const s = effectiveSource(d, sel('L'));
    expect(s.constraints.map(x => x.id)).toEqual(['l']);
    expect(s.costs).toEqual([c(D, 4)]);
    expect(s.categoryIds).toEqual(['k']);
    expect(s.profiles).toEqual([]);
  });
  test('unknown id yields empty source with baseCosts', () => {
    const s = effectiveSource(mk({}, {}), sel('X', [c(D, 7)]));
    expect(s.costs).toEqual([c(D, 7)]);
    expect(s.constraints).toEqual([]);
  });
});

const real = await RealGameData.loadTrenchCrusade(async name =>
  new Uint8Array(await readFile(`public/games/trench-crusade/bsdata/${name}`)));

type Container = { selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[] };
function findEntry(c: Container, pred: (e: SelectionEntry) => boolean): SelectionEntry | undefined {
  return c.selectionEntries.find(pred)
    ?? [...c.selectionEntries, ...c.selectionEntryGroups].map(x => findEntry(x, pred)).find(Boolean);
}
const entryWithProfiles = (): SelectionEntry => {
  for (const cat of real.catalogues) {
    const pred = (e: SelectionEntry) => (e.profiles ?? []).length > 0;
    const found = findEntry({ selectionEntries: cat.sharedSelectionEntries, selectionEntryGroups: [] }, pred)
      ?? findEntry(cat, pred);
    if (found) return found;
  }
  throw new Error('no entry with profiles');
};

describe('effectiveEntry', () => {
  test('returns the resolved profiles and matches effectiveCosts for costs', () => {
    const r = createRoster(real, 'T', 700);
    const sel = addSelection(r.forces[0], entryWithProfiles());
    const { ctx } = eachSelectionContext(real, r).find(x => x.sel === sel)!;
    const e = effectiveEntry(ctx, sel);
    expect(e.name).toBe(sel.name);
    expect(e.profiles.length).toBeGreaterThan(0);
    expect(e.costs).toEqual(effectiveCosts(ctx, sel));
  });
});
