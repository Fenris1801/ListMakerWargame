import type { SavedList } from './types';
import { withFreshId } from './import';

export interface SavedListSummary {
  id: string;
  name: string;
  modifiedAt: string;
  gameId: string;
  factionId: string;
  mode: 'campagne' | 'serie';
}

export interface ListStore {
  save(list: SavedList): Promise<void>;
  get(id: string): Promise<SavedList | undefined>;
  list(): Promise<SavedListSummary[]>;
  delete(id: string): Promise<void>;
}

export function summarize(list: SavedList): SavedListSummary {
  return {
    id: list.id,
    name: list.name,
    modifiedAt: list.modifiedAt,
    gameId: list.gameId,
    factionId: list.factionId,
    mode: list.mode,
  };
}

/** Copies in on save and out on get so callers can never mutate stored state. */
export class InMemoryListStore implements ListStore {
  private readonly lists = new Map<string, SavedList>();

  async save(list: SavedList): Promise<void> {
    this.lists.set(list.id, structuredClone(list));
  }

  async get(id: string): Promise<SavedList | undefined> {
    const found = this.lists.get(id);
    return found === undefined ? undefined : structuredClone(found);
  }

  async list(): Promise<SavedListSummary[]> {
    return [...this.lists.values()].map(summarize);
  }

  async delete(id: string): Promise<void> {
    this.lists.delete(id);
  }
}

export async function duplicateList(store: ListStore, id: string): Promise<SavedList> {
  const original = await store.get(id);
  if (!original) throw new Error(`No saved list with id "${id}"`);
  const copy = withFreshId(original);
  await store.save(copy);
  return copy;
}
