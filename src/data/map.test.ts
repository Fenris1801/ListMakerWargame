import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseXml } from './xml';
import { mapDocument } from './map';
import type { Catalogue, ConditionGroup, GameSystem, SelectionEntry, SelectionEntryGroup } from './types';

const read = (name: string): string =>
  readFileSync(new URL(`../../public/games/trench-crusade/bsdata/${name}`, import.meta.url), 'utf8');

type Container = {
  selectionEntries: SelectionEntry[];
  selectionEntryGroups: SelectionEntryGroup[];
  sharedSelectionEntries?: SelectionEntry[];
  sharedSelectionEntryGroups?: SelectionEntryGroup[];
};

function* walk(c: Container): Generator<SelectionEntry> {
  for (const e of [...c.selectionEntries, ...(c.sharedSelectionEntries ?? [])]) {
    yield e;
    yield* walk(e);
  }
  for (const g of [...c.selectionEntryGroups, ...(c.sharedSelectionEntryGroups ?? [])]) yield* walk(g);
}

function findEntry(c: Container, pred: (e: SelectionEntry) => boolean): SelectionEntry | undefined {
  for (const e of walk(c)) if (pred(e)) return e;
  return undefined;
}

const gst = mapDocument(parseXml(read('Trench Crusade.gst'))) as GameSystem;
const na = mapDocument(parseXml(read('New Antioch.cat'))) as Catalogue;

describe('mapDocument', () => {
  test('maps gameSystem header, cost types and force entries', () => {
    expect(gst.docType).toBe('gameSystem');
    expect(gst.revision).toBe(17);
    expect(gst.costTypes.map(c => c.name)).toEqual(['Ducats', 'Glory Points']);
    expect(gst.costTypes.find(c => c.name === 'Ducats')!.defaultCostLimit).toBe(-1);
    expect(gst.forceEntries.find(f => f.name === 'Warband')).toBeDefined();
    expect(gst.profileTypes.length).toBeGreaterThan(0);
    expect(gst.profileTypes[0].characteristicTypes.length).toBeGreaterThan(0);
  });

  test('maps a model selectionEntry with its costs, profile and conditional modifiers', () => {
    const homunculus = findEntry(na, e => e.name === 'Homunculus')!;
    expect(homunculus.kind).toBe('entry');
    expect(homunculus.entryType).toBe('model');
    const profile = homunculus.profiles.find(p => p.typeName === 'Unit')!;
    expect(profile.characteristics.find(c => c.name === 'Movement')!.text).toBe('6"/Infantry');
    const catMod = homunculus.modifiers.find(m => m.field === 'category' && m.type === 'add')!;
    expect(catMod.conditions[0].type).toBe('atLeast');
    expect(catMod.conditions[0].childId).toBeDefined();
    expect(typeof catMod.value).toBe('string');
  });

  test('coerces numbers and booleans from attribute strings', () => {
    const e = findEntry(na, x => x.costs.some(c => c.value > 0))!;
    expect(typeof e.costs[0].value).toBe('number');
    expect(typeof e.hidden).toBe('boolean');
    const con = findEntry(na, x => x.constraints.length > 0)!.constraints[0];
    expect(typeof con.value).toBe('number');
    expect(typeof con.shared).toBe('boolean');
    expect(['min', 'max']).toContain(con.type);
  });

  test('maps catalogueLinks and the library flag', () => {
    expect(na.docType).toBe('catalogue');
    expect(na.library).toBe(false);
    expect(na.revision).toBe(13);
    expect(na.gameSystemId).toBe('sys-4f3d-c5c9-7df1-ad01');
    expect(na.catalogueLinks.map(l => l.importRootEntries)).toContain(true);
  });

  test('maps entryLink type to linkType and infoLink type to linkType', () => {
    const links = [...walk(na)].flatMap(e => e.entryLinks);
    expect(links.some(l => l.linkType === 'selectionEntryGroup')).toBe(true);
    const infoLinks = [...walk(na)].flatMap(e => e.infoLinks);
    expect(infoLinks.some(l => l.linkType === 'rule')).toBe(true);
    expect(infoLinks.some(l => l.linkType === 'profile')).toBe(true);
  });

  test('maps a condition group (and/or) nested under a modifier', () => {
    let found: ConditionGroup | undefined;
    for (const e of walk(na)) {
      found = e.modifiers.flatMap(m => m.conditionGroups).find(g => g.conditions.length + g.conditionGroups.length > 0);
      if (found) break;
    }
    expect(found).toBeDefined();
    expect(['and', 'or', 'not']).toContain(found!.type);
  });

  test('maps repeats and modifier groups', () => {
    const all = [...walk(na)];
    expect(all.some(e => e.modifiers.some(m => m.repeats.length > 0))).toBe(true);
    const rep = all.flatMap(e => e.modifiers).flatMap(m => m.repeats)[0];
    expect(typeof rep.repeats).toBe('number');
    expect(typeof rep.roundUp).toBe('boolean');
    expect(all.some(e => e.modifierGroups.length > 0)).toBe(true);
  });

  test('every selectionEntry type in every file is a known entryType', () => {
    for (const f of ['Trench Crusade.gst', 'New Antioch.cat', 'Melee Weapons.cat', 'Equipment.cat']) {
      const doc = mapDocument(parseXml(read(f))) as Catalogue | GameSystem;
      for (const e of walk(doc)) expect(['model', 'unit', 'upgrade']).toContain(e.entryType);
    }
  });

  test('throws on unknown root tag', () => {
    expect(() => mapDocument({ tag: 'bogus', attrs: {}, children: [], text: '' })).toThrow();
  });
});
