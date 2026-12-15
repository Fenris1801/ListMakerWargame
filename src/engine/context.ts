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
