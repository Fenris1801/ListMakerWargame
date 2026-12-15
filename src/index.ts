export { GameData, TRENCH_CRUSADE_FILES } from './data/game-data';
export type { GameDocument, Unresolved } from './data/game-data';
export type {
  Catalogue, Cost, GameSystem, Id, SelectionEntry, SelectionEntryGroup, EntryLink,
} from './data/types';
export { createRoster, addSelection, removeSelection, allSelections } from './roster/roster';
export type { Roster, Force, SelectionInstance } from './roster/types';
export { validateRoster } from './engine/validate';
export type { Violation, ValidationResult } from './engine/validate';
