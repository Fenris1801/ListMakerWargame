import type { GameData } from '../data/game-data';
import type { EntryLink, SelectionEntry, SelectionEntryGroup } from '../data/types';
import type { Force, Roster, SelectionInstance } from './types';

const DUCATS_ID = '8d43-33fd-332d-17a6';
const uuid = (): string => globalThis.crypto.randomUUID();

export function createRoster(data: GameData, name: string, ducatLimit: number): Roster {
  const forceEntry = data.system.forceEntries.find(f => f.name === 'Warband');
  if (!forceEntry) throw new Error('Game system has no Warband force entry');
  return {
    rosterId: uuid(),
    name,
    gameSystemId: data.system.id,
    costLimits: { [DUCATS_ID]: ducatLimit },
    // The faction catalogue is chosen later; until then the force points at the game system.
    forces: [{ forceId: uuid(), name: forceEntry.name, catalogueId: data.system.id,
      forceEntryId: forceEntry.id, selections: [] }],
  };
}

export function addSelection(
  parent: Force | SelectionInstance,
  entry: SelectionEntry | SelectionEntryGroup | EntryLink,
  number = 1,
): SelectionInstance {
  const isGroup = 'kind' in entry && entry.kind === 'group';
  const costs = isGroup ? [] : (entry as SelectionEntry | EntryLink).costs;
  const categoryLinks = isGroup ? [] : (entry as SelectionEntry | EntryLink).categoryLinks;
  const entryType = 'kind' in entry
    ? (entry.kind === 'group' ? 'group' : entry.entryType)
    : 'upgrade'; // an unresolved EntryLink carries no entryType
  const instance: SelectionInstance = {
    instanceId: uuid(),
    entryId: entry.id,
    matchIds: 'targetId' in entry ? [entry.id, entry.targetId] : [entry.id],
    name: entry.name,
    entryType,
    number,
    baseCosts: costs.map(c => ({ ...c })),
    categoryIds: categoryLinks.map(c => c.targetId),
    selections: [],
  };
  parent.selections.push(instance);
  return instance;
}

export function removeSelection(parent: Force | SelectionInstance, instanceId: string): void {
  const i = parent.selections.findIndex(s => s.instanceId === instanceId);
  if (i >= 0) parent.selections.splice(i, 1);
}

export function allSelections(roster: Roster): SelectionInstance[] {
  const out: SelectionInstance[] = [];
  const walk = (list: SelectionInstance[]): void => {
    for (const s of list) { out.push(s); walk(s.selections); }
  };
  for (const f of roster.forces) walk(f.selections);
  return out;
}
