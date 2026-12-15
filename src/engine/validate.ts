import type { GameData } from '../data/game-data';
import type { Roster } from '../roster/types';
import { evaluateConstraints } from './constraints';
import { costLimitStatus } from './cost';

export interface Violation {
  severity: 'error' | 'warning';
  code: 'cost-over-limit' | 'constraint-max' | 'constraint-min';
  message: string;
  instanceId?: string;
}
export interface ValidationResult { ok: boolean; errors: Violation[]; warnings: Violation[] }

export function validateRoster(data: GameData, roster: Roster): ValidationResult {
  const errors: Violation[] = [];
  const warnings: Violation[] = [];

  for (const row of costLimitStatus(data, roster)) {
    if (!row.over) continue;
    const name = data.system.costTypes.find(t => t.id === row.typeId)?.name ?? row.typeId;
    warnings.push({
      severity: 'warning', code: 'cost-over-limit',
      message: `Dépassement : ${row.total}/${row.limit} ${name.toLowerCase()}`,
    });
  }

  for (const v of evaluateConstraints(data, roster)) {
    errors.push(v.type === 'max'
      ? { severity: 'error', code: 'constraint-max', instanceId: v.instanceId,
          message: `${v.entryName} : maximum ${v.limit}, ${v.actual} sélectionné(s)` }
      : { severity: 'error', code: 'constraint-min', instanceId: v.instanceId,
          message: `${v.entryName} : minimum ${v.limit} requis, ${v.actual} présent(s)` });
  }

  return { ok: errors.length === 0, errors, warnings };
}
