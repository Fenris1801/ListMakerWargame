import { GameData } from '../data/game-data';

export type DataReader = (relPath: string) => Promise<Uint8Array>;

export function browserDataReader(
  gameId: string,
  opts?: { baseUrl?: string; fetch?: typeof fetch },
): DataReader {
  const base = opts?.baseUrl ?? '';
  const f = opts?.fetch ?? fetch;
  return async relPath => {
    const res = await f(`${base}/games/${gameId}/bsdata/${relPath}`);
    if (!res.ok) throw new Error(`failed to load ${relPath}: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
}

const cache = new Map<string, Promise<GameData>>();

export function loadGameData(gameId: string, reader: DataReader): Promise<GameData> {
  const hit = cache.get(gameId);
  if (hit) return hit;
  const p = GameData.loadTrenchCrusade(reader);
  cache.set(gameId, p);
  p.catch(() => { if (cache.get(gameId) === p) cache.delete(gameId); });
  return p;
}
