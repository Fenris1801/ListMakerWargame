import type { Cost, Id } from '../data/types';

export interface SelectionInstance {
  instanceId: string;
  entryId: Id;
  /** Ids a condition/constraint childId may match: the entry id, plus an EntryLink's targetId. */
  matchIds: Id[];
  name: string;
  entryType: 'model' | 'unit' | 'upgrade' | 'group';
  number: number;
  baseCosts: Cost[];
  categoryIds: Id[];
  selections: SelectionInstance[];
}
export interface Force {
  forceId: string; name: string; catalogueId: Id; forceEntryId: Id;
  selections: SelectionInstance[];
}
export interface Roster {
  rosterId: string; name: string; gameSystemId: Id;
  costLimits: Record<Id, number>;
  forces: Force[];
}
