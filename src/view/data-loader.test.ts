import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { browserDataReader, loadGameData } from './data-loader';

const BASE = 'public/games/trench-crusade/bsdata';
const counting = (base: string) => {
  let c = 0;
  const reader = async (nm: string) => { c++; return new Uint8Array(await readFile(`${base}/${nm}`)); };
  return { reader, count: () => c };
};

test('browserDataReader fetches from the game bsdata path and returns bytes', async () => {
  const calls: string[] = [];
  const fakeFetch = async (url: string) => (calls.push(url),
    { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
  const read = browserDataReader('trench-crusade', { baseUrl: '', fetch: fakeFetch as any });
  expect([...(await read('Trench Crusade.gst'))]).toEqual([1, 2, 3]);
  expect(calls[0]).toContain('/games/trench-crusade/bsdata/Trench Crusade.gst');
});

test('browserDataReader throws a clear error on a non-ok response', async () => {
  const fakeFetch = async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) });
  const read = browserDataReader('trench-crusade', { fetch: fakeFetch as any });
  await expect(read('missing.cat')).rejects.toThrow(/404/);
});

test('loadGameData caches per gameId and does not re-invoke the reader', async () => {
  const { reader, count } = counting(BASE);
  const a = await loadGameData('trench-crusade', reader);
  const first = count();
  const b = await loadGameData('trench-crusade', reader);
  expect(b).toBe(a);
  expect(count()).toBe(first);
});

test('loadGameData does not cache a rejected load', async () => {
  const bad = async () => { throw new Error('boom'); };
  await expect(loadGameData('retry-game', bad)).rejects.toThrow('boom');
  const { reader } = counting(BASE);
  await expect(loadGameData('retry-game', reader)).resolves.toBeDefined();
});
