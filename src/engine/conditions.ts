import type { Condition, ConditionGroup, Id } from '../data/types';
import type { SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';
import { countSelections, selectionsInScope } from './scope';

const LIMIT_PREFIX = 'limit::';

const sumCost = (list: SelectionInstance[], typeId: Id): number => {
  let total = 0;
  for (const s of list) {
    for (const c of s.baseCosts) if (c.typeId === typeId) total += c.value * s.number;
    total += sumCost(s.selections, typeId);
  }
  return total;
};

/** Room left under the roster's limit for a cost type; Infinity when the roster sets no limit. */
const remainingRoom = (ctx: EvalContext, typeId: Id): number => {
  const limit = ctx.roster.costLimits[typeId];
  if (limit === undefined) return Infinity;
  return limit - sumCost(ctx.roster.forces.flatMap(f => f.selections), typeId);
};

const measure = (ctx: EvalContext, c: Condition): number => {
  const opts = { scope: c.scope, childId: c.childId, includeChildSelections: c.includeChildSelections };
  if (c.field === 'selections') return countSelections(ctx, opts);
  if (c.field.startsWith(LIMIT_PREFIX)) return remainingRoom(ctx, c.field.slice(LIMIT_PREFIX.length));
  let total = 0;
  for (const s of selectionsInScope(ctx, opts))
    for (const cost of s.baseCosts) if (cost.typeId === c.field) total += cost.value * s.number;
  return total;
};

export function evaluateCondition(ctx: EvalContext, c: Condition): boolean {
  if (c.type === 'never') return false;
  const measured = measure(ctx, c);
  switch (c.type) {
    case 'atLeast': return measured >= c.value;
    case 'atMost': return measured <= c.value;
    case 'equalTo': return measured === c.value;
    case 'notEqualTo': return measured !== c.value;
    case 'greaterThan': return measured > c.value;
    case 'lessThan': return measured < c.value;
    case 'instanceOf': return measured > 0;
    case 'notInstanceOf': return measured === 0;
  }
}

export function evaluateConditionGroup(ctx: EvalContext, g: ConditionGroup): boolean {
  const members = [
    ...g.conditions.map(c => evaluateCondition(ctx, c)),
    ...g.conditionGroups.map(sub => evaluateConditionGroup(ctx, sub)),
  ];
  switch (g.type) {
    case 'and': return members.every(Boolean);
    case 'or': return members.some(Boolean);
    case 'not': return !members.some(Boolean);
  }
}

/** Conditions and groups together are an implicit AND. */
export function conditionsPass(ctx: EvalContext, conditions: Condition[], groups: ConditionGroup[]): boolean {
  return conditions.every(c => evaluateCondition(ctx, c)) && groups.every(g => evaluateConditionGroup(ctx, g));
}
