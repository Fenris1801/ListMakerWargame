import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { GameData } from '../data/game-data';
import type { SelectionEntry } from '../data/types';
import { addSelection, createRoster } from '../roster/roster';
import { costLimitStatus } from './cost';
import { validateRoster } from './validate';

const DIR = join(process.cwd(), 'public/games/trench-crusade/bsdata');
const DUCATS = '8d43-33fd-332d-17a6';
let data: GameData;
beforeAll(async () => {
  data = await GameData.loadTrenchCrusade(name => readFile(join(DIR, name)));
});

const sharedEntries = (): SelectionEntry[] =>
  data.catalogues.flatMap(c => c.sharedSelectionEntries);

describe('validateRoster (real Trench Crusade data)', () => {
  test('data loads with every link resolved', () => {
    expect(data.unresolved).toHaveLength(0);
  });

  test('a legal empty roster validates ok', () => {
    const res = validateRoster(data, createRoster(data, 'x', 700));
    expect(res.ok).toBe(true);
    expect(res.warnings).toEqual([]);
  });

  test('cost exactly at the limit is no warning; one over is a warning', () => {
    const entry = sharedEntries().find(e =>
      (e.entryType === 'model' || e.entryType === 'unit')
      && e.costs.some(c => c.typeId === DUCATS && c.value > 0));
    expect(entry).toBeDefined();
    const build = (limit: number) => {
      const r = createRoster(data, 'x', limit);
      addSelection(r.forces[0], entry!);
      return r;
    };
    const total = costLimitStatus(data, build(1_000_000))[0].total;
    expect(total).toBeGreaterThan(0);
    const atLimit = validateRoster(data, build(total));
    expect(atLimit.warnings.some(w => w.code === 'cost-over-limit')).toBe(false);
    const over = validateRoster(data, build(total - 1));
    const w = over.warnings.find(x => x.code === 'cost-over-limit');
    expect(w).toBeDefined();
    expect(w!.message).toBe(`Dépassement : ${total}/${total - 1} ducats`);
    expect(over.ok).toBe(true); // cost overrun is a warning, not an error
  });

  test('a max-1 breach is an error and sets ok=false', () => {
    const entry = sharedEntries().find(e =>
      e.constraints.some(c => c.type === 'max' && c.value === 1 && c.field === 'selections'
        && (c.scope === 'roster' || c.scope === 'parent' || c.scope === 'force')));
    expect(entry).toBeDefined();
    const r = createRoster(data, 'x', 700);
    addSelection(r.forces[0], entry!);
    addSelection(r.forces[0], entry!);
    const res = validateRoster(data, r);
    expect(res.errors.some(e => e.code === 'constraint-max' && e.instanceId)).toBe(true);
    expect(res.ok).toBe(false);
  });
});
