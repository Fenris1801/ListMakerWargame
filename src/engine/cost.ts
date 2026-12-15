import type { Cost, Id } from '../data/types';
import type { GameData } from '../data/game-data';
import type { Roster, SelectionInstance } from '../roster/types';
import { eachSelectionContext, type EvalContext } from './context';
import { applyModifiers, type EffectiveEntry } from './modifiers';

/** A selection's base costs after its entry's modifiers; NOT multiplied by `number`. */
export function effectiveCosts(ctx: EvalContext, sel: SelectionInstance): Cost[] {
  const base: EffectiveEntry = {
    hidden: false, name: sel.name, costs: sel.baseCosts.map(c => ({ ...c })),
    categoryIds: [...sel.categoryIds], constraints: [], profiles: [],
  };
  const node = ctx.data.node(sel.entryId);
  if (!node) return base.costs;
  return applyModifiers(ctx, base, node.modifiers, node.modifierGroups).costs;
}

/** Total per cost-type id over the whole roster: effective cost × number, summed over all nesting. */
export function computeCosts(data: GameData, roster: Roster): Record<Id, number> {
  const totals: Record<Id, number> = {};
  for (const { sel, ctx } of eachSelectionContext(data, roster))
    for (const c of effectiveCosts(ctx, sel)) totals[c.typeId] = (totals[c.typeId] ?? 0) + c.value * sel.number;
  return totals;
}

/** One row per cost type that has a limit (roster override, else a default >= 0); over is strict. */
export function costLimitStatus(data: GameData, roster: Roster):
  { typeId: Id; total: number; limit: number; over: boolean }[] {
  const totals = computeCosts(data, roster);
  const rows: { typeId: Id; total: number; limit: number; over: boolean }[] = [];
  for (const t of data.system.costTypes) {
    const limit = roster.costLimits[t.id] ?? (t.defaultCostLimit >= 0 ? t.defaultCostLimit : undefined);
    if (limit === undefined) continue;
    const total = totals[t.id] ?? 0;
    rows.push({ typeId: t.id, total, limit, over: total > limit });
  }
  return rows;
}
