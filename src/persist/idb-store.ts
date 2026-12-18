import type { SavedList } from './types';
import { summarize, type ListStore, type SavedListSummary } from './store';

const STORE = 'lists';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** IndexedDB-backed ListStore. Uses the global `indexedDB`. */
export class IdbListStore implements ListStore {
  private db?: Promise<IDBDatabase>;

  constructor(private readonly dbName = 'listmaker') {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        this.db = undefined;
        reject(req.error);
      };
    });
    return this.db;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.open();
    return db.transaction(STORE, mode).objectStore(STORE);
  }

  async save(list: SavedList): Promise<void> {
    await request((await this.store('readwrite')).put(list));
  }

  async get(id: string): Promise<SavedList | undefined> {
    return request<SavedList | undefined>((await this.store('readonly')).get(id));
  }

  async list(): Promise<SavedListSummary[]> {
    const all = await request<SavedList[]>((await this.store('readonly')).getAll());
    return all.map(summarize);
  }

  async delete(id: string): Promise<void> {
    await request((await this.store('readwrite')).delete(id));
  }
}
