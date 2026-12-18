import type { SavedList } from './types';

export interface DataVersionWarning { saved: string; current: string }

export interface ImportNew {
  action: 'new';
  list: SavedList;
  dataVersionWarning?: DataVersionWarning;
}

export interface ImportConflict {
  action: 'conflict';
  incoming: SavedList;
  existing: SavedList;
  incomingModifiedAt: string;
  existingModifiedAt: string;
  dataVersionWarning?: DataVersionWarning;
}

export type ImportDecision = ImportNew | ImportConflict;

/** Decide how to import `incoming`; `existing` is the stored list sharing its id, if any. */
export function resolveImport(
  incoming: SavedList,
  existing: SavedList | undefined,
  currentDataVersion: string,
): ImportDecision {
  const warning: { dataVersionWarning?: DataVersionWarning } =
    incoming.dataVersion !== currentDataVersion
      ? { dataVersionWarning: { saved: incoming.dataVersion, current: currentDataVersion } }
      : {};
  if (!existing) return { action: 'new', list: incoming, ...warning };
  return {
    action: 'conflict',
    incoming,
    existing,
    incomingModifiedAt: incoming.modifiedAt,
    existingModifiedAt: existing.modifiedAt,
    ...warning,
  };
}

/** Deep copy with a new id and modifiedAt ("keep both"). Does not mutate the input. */
export function withFreshId(list: SavedList, now?: string): SavedList {
  return {
    ...structuredClone(list),
    id: crypto.randomUUID(),
    modifiedAt: now ?? new Date().toISOString(),
  };
}
