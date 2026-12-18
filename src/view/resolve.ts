import { eachSelectionContext } from '../engine/context';
import { costLimitStatus } from '../engine/cost';
import { effectiveEntry } from '../engine/source';
import { validateRoster } from '../engine/validate';
import type { Violation } from '../engine/validate';
import type { GameData } from '../data/game-data';
import type { SavedList } from '../persist/types';
import type { SelectionInstance } from '../roster/types';

export interface CharacteristicView { name: string; value: string }
export interface ProfileView { name: string; typeName: string; characteristics: CharacteristicView[] }
export interface CostView { name: string; value: number }
export interface SelectionView {
  instanceId: string; name: string; entryType: 'model' | 'unit' | 'upgrade' | 'group';
  number: number; categoryNames: string[]; profiles: ProfileView[]; costs: CostView[];
  violations: Violation[]; selections: SelectionView[];
}
export interface ForceView { forceId: string; name: string; catalogueName: string; selections: SelectionView[] }
export interface CostTotalView { typeId: string; name: string; total: number; limit?: number; over: boolean }
export interface ListView {
  name: string; gameId: string; factionId: string; mode: 'campagne' | 'serie';
  forces: ForceView[]; totals: CostTotalView[]; errors: Violation[]; warnings: Violation[]; ok: boolean;
}

export function resolveListView(data: GameData, saved: SavedList): ListView {
  const { roster } = saved;
  const byInstance = new Map(eachSelectionContext(data, roster).map(x => [x.sel.instanceId, x.ctx]));
  const validation = validateRoster(data, roster);
  const violations = [...validation.errors, ...validation.warnings];

  const build = (sel: SelectionInstance): SelectionView => {
    const eff = effectiveEntry(byInstance.get(sel.instanceId)!, sel);
    return {
      instanceId: sel.instanceId,
      name: sel.name,
      entryType: sel.entryType,
      number: sel.number,
      categoryNames: sel.categoryIds
        .map(id => data.categoryEntry(id)?.name)
        .filter((n): n is string => Boolean(n)),
      profiles: eff.profiles.map(p => ({
        name: p.name,
        typeName: p.typeName,
        characteristics: p.characteristics.map(c => ({ name: c.name, value: c.text })),
      })),
      costs: eff.costs.map(c => ({ name: c.name, value: c.value })),
      violations: violations.filter(v => v.instanceId === sel.instanceId),
      selections: sel.selections.map(build),
    };
  };

  return {
    name: saved.name,
    gameId: saved.gameId,
    factionId: saved.factionId,
    mode: saved.mode,
    forces: roster.forces.map(f => ({
      forceId: f.forceId,
      name: f.name,
      catalogueName: data.catalogues.find(c => c.id === f.catalogueId)?.name ?? data.system.name,
      selections: f.selections.map(build),
    })),
    totals: costLimitStatus(data, roster).map(r => ({
      typeId: r.typeId,
      name: data.system.costTypes.find(t => t.id === r.typeId)!.name,
      total: r.total,
      limit: r.limit,
      over: r.over,
    })),
    errors: validation.errors,
    warnings: validation.warnings,
    ok: validation.ok,
  };
}
