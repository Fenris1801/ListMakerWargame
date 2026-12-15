import type { Id } from '../data/types';
import type { SelectionInstance } from '../roster/types';
import type { EvalContext } from './context';

const walk = (list: SelectionInstance[], out: SelectionInstance[]): SelectionInstance[] => {
  for (const s of list) { out.push(s); walk(s.selections, out); }
  return out;
};

/** Container scopes name a set of root selections; the rest name selections whose children are counted. */
const isContainerScope = (scope: string): boolean =>
  scope === 'force' || scope === 'roster' || scope === 'primary-catalogue';

export function resolveScope(ctx: EvalContext, scope: string): SelectionInstance[] {
  switch (scope) {
    case 'self': return ctx.self ? [ctx.self] : [];
    case 'parent': return ctx.ancestors.length > 0 ? [ctx.ancestors[0]] : [];
    case 'ancestor': return [...ctx.ancestors];
    case 'force':
    case 'primary-catalogue': return [...ctx.force.selections];
    case 'roster': return ctx.roster.forces.flatMap(f => f.selections);
    case 'model': {
      const m = [ctx.self, ...ctx.ancestors].find(s => s?.entryType === 'model');
      return m ? [m] : [];
    }
    default: {
      const all = ctx.roster.forces.flatMap(f => walk(f.selections, []));
      return all.filter(s => s.matchIds.includes(scope));
    }
  }
}

/**
 * The distinct selections a scope reaches (optionally only those matching `childId`).
 * Container scopes (force/roster/primary-catalogue): the roots are the direct children; with
 * `includeChildSelections` their descendants count too. Selection scopes: the scope node's
 * children are direct; with `includeChildSelections` all descendants count. The scope node
 * itself is never included for selection scopes.
 */
export function selectionsInScope(
  ctx: EvalContext,
  opts: { scope: string; childId?: Id; includeChildSelections: boolean },
): SelectionInstance[] {
  const nodes = resolveScope(ctx, opts.scope);
  // A Set: nested scope nodes (e.g. several ancestors) reach the same selection more than once.
  const candidates = new Set<SelectionInstance>();
  const children = (list: SelectionInstance[]): void => {
    const picked = opts.includeChildSelections ? walk(list, []) : list;
    for (const s of picked) candidates.add(s);
  };
  if (isContainerScope(opts.scope)) children(nodes);
  else for (const n of nodes) children(n.selections);
  return [...candidates].filter(s => opts.childId === undefined || s.matchIds.includes(opts.childId));
}

/** Sums `number` of the selections {@link selectionsInScope} reaches. */
export function countSelections(
  ctx: EvalContext,
  opts: { scope: string; childId?: Id; includeChildSelections: boolean },
): number {
  return selectionsInScope(ctx, opts).reduce((total, s) => total + s.number, 0);
}
