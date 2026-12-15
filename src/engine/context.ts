import type { GameData } from '../data/game-data';
import type { Force, Roster, SelectionInstance } from '../roster/types';

/** Where a condition/constraint is evaluated. `ancestors` is ordered nearest-first. */
export interface EvalContext {
  data: GameData;
  roster: Roster;
  force: Force;
  /** The selection the condition/constraint is attached to; null at force/roster root. */
  self: SelectionInstance | null;
  ancestors: SelectionInstance[];
}

/**
 * Every selection in the roster (depth-first) paired with the context it is evaluated in:
 * `self` is the selection, `ancestors` runs nearest-first up to (not including) the force.
 */
export function eachSelectionContext(data: GameData, roster: Roster): { sel: SelectionInstance; ctx: EvalContext }[] {
  const out: { sel: SelectionInstance; ctx: EvalContext }[] = [];
  const walk = (force: Force, list: SelectionInstance[], ancestors: SelectionInstance[]): void => {
    for (const sel of list) {
      out.push({ sel, ctx: { data, roster, force, self: sel, ancestors } });
      walk(force, sel.selections, [sel, ...ancestors]);
    }
  };
  for (const force of roster.forces) walk(force, force.selections, []);
  return out;
}
