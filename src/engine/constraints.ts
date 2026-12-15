import type { Id } from '../data/types';
import type { GameData } from '../data/game-data';
import type { Roster, SelectionInstance } from '../roster/types';
import { eachSelectionContext } from './context';
import { effectiveSource } from './source';
import { applyModifiers } from './modifiers';
import { countSelections, resolveScope, selectionsInScope } from './scope';

export interface ConstraintViolation {
  instanceId: string; constraintId: Id; type: 'min' | 'max';
  field: string; limit: number; actual: number; entryName: string;
}

/** Min/max violations over every selection's post-modifier constraints, deduped per constraint+scope anchor. */
export function evaluateConstraints(data: GameData, roster: Roster): ConstraintViolation[] {
  const found = new Map<string, ConstraintViolation>();
  for (const { sel, ctx } of eachSelectionContext(data, roster)) {
    const src = effectiveSource(data, sel);
    const eff = applyModifiers(ctx, {
      hidden: false, name: sel.name, costs: src.costs, categoryIds: src.categoryIds,
      constraints: src.constraints, profiles: src.profiles,
    }, src.modifiers, src.modifierGroups);
    for (const c of eff.constraints) {
      const childId = c.scope === 'self' ? undefined : sel.entryId;
      const opts = { scope: c.scope, childId, includeChildSelections: c.includeChildSelections };
      let actual: number;
      let limit = c.value;
      if (c.field === 'selections') {
        actual = countSelections(ctx, opts);
      } else {
        const sum = (list: SelectionInstance[]): number => list.reduce((t, s) =>
          t + s.baseCosts.reduce((u, cost) => u + (cost.typeId === c.field ? cost.value * s.number : 0), 0), 0);
        actual = sum(selectionsInScope(ctx, opts));
        if (c.percentValue) limit = (c.value / 100) * sum(selectionsInScope(ctx, { ...opts, childId: undefined }));
      }
      const violated = c.type === 'max' ? actual > limit : actual < limit;
      if (!violated) continue;
      const anchor =
        c.scope === 'roster' ? 'roster'
        : c.scope === 'force' ? ctx.force.forceId
        : c.scope === 'self' ? sel.instanceId
        : ['parent', 'model', 'ancestor'].includes(c.scope) ? (resolveScope(ctx, c.scope)[0]?.instanceId ?? ctx.force.forceId)
        : c.scope;
      const key = `${c.id}|${anchor}`;
      if (!found.has(key))
        found.set(key, { instanceId: sel.instanceId, constraintId: c.id, type: c.type, field: c.field, limit, actual, entryName: sel.name });
    }
  }
  return [...found.values()];
}
