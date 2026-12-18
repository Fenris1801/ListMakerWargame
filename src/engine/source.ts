import type {
  Constraint, Cost, Id, Modifier, ModifierGroup, Profile, SelectionEntry,
} from '../data/types';
import type { GameData } from '../data/game-data';
import type { SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';
import { applyModifiers, type EffectiveEntry } from './modifiers';

export interface EffectiveSource {
  constraints: Constraint[];
  modifiers: Modifier[];
  modifierGroups: ModifierGroup[];
  costs: Cost[];
  profiles: Profile[];
  categoryIds: Id[];
}

/** The rules-bearing fields of a selection: its entry, or an entryLink merged with its target (R10). */
export function effectiveSource(data: GameData, sel: SelectionInstance): EffectiveSource {
  const node = data.node(sel.entryId) as SelectionEntry | undefined;
  if (node) {
    return {
      constraints: node.constraints, modifiers: node.modifiers, modifierGroups: node.modifierGroups,
      costs: (node.costs ?? []).map(c => ({ ...c })), profiles: node.profiles ?? [],
      categoryIds: [...new Set((node.categoryLinks ?? []).map(c => c.targetId))],
    };
  }
  const link = data.entryLink(sel.entryId);
  if (link) {
    const target = data.resolveEntryLink(link) as SelectionEntry | undefined;
    const byType = new Map<Id, Cost>();
    for (const c of [...(target?.costs ?? []), ...link.costs]) byType.set(c.typeId, { ...c });
    const cats = [...(target?.categoryLinks ?? []), ...link.categoryLinks].map(c => c.targetId);
    return {
      constraints: [...(target?.constraints ?? []), ...link.constraints],
      modifiers: [...(target?.modifiers ?? []), ...link.modifiers],
      modifierGroups: [...(target?.modifierGroups ?? []), ...link.modifierGroups],
      costs: [...byType.values()], profiles: target?.profiles ?? [],
      categoryIds: [...new Set(cats)],
    };
  }
  return {
    constraints: [], modifiers: [], modifierGroups: [], costs: sel.baseCosts.map(c => ({ ...c })),
    profiles: [], categoryIds: [],
  };
}

/** The selection fully resolved: modifier-applied costs and profiles, name and categories. */
export function effectiveEntry(ctx: EvalContext, sel: SelectionInstance): EffectiveEntry {
  const src = effectiveSource(ctx.data, sel);
  const base: EffectiveEntry = {
    hidden: false, name: sel.name, costs: src.costs.map(c => ({ ...c })),
    categoryIds: [...sel.categoryIds], constraints: [], profiles: src.profiles,
  };
  return applyModifiers(ctx, base, src.modifiers, src.modifierGroups);
}
