import type { Constraint, Cost, Id, Modifier, ModifierGroup, Profile, Repeat } from '../data/types';
import type { EvalContext } from './context';
import { conditionsPass } from './conditions';
import { countSelections } from './scope';

/** An entry's state after modifiers have been applied. */
export interface EffectiveEntry {
  hidden: boolean;
  name: string;
  costs: Cost[];
  categoryIds: Id[];
  constraints: Constraint[];
  profiles: Profile[];
}

/**
 * How many times a modifier applies: 1 with no repeats, otherwise the product of each repeat's
 * `floor(count / value) * repeats` (`ceil` when `roundUp`). Only `selections` repeats are measured;
 * other repeat fields count as 0 selections.
 */
export function repeatCount(ctx: EvalContext, repeats: Repeat[]): number {
  return repeats.reduce((product, r) => {
    const count = r.field === 'selections'
      ? countSelections(ctx, { scope: r.scope, childId: r.childId, includeChildSelections: r.includeChildSelections })
      : 0;
    const ratio = count / r.value;
    return product * (r.roundUp ? Math.ceil(ratio) : Math.floor(ratio)) * r.repeats;
  }, 1);
}

const copyEntry = (e: EffectiveEntry): EffectiveEntry => ({
  hidden: e.hidden,
  name: e.name,
  costs: e.costs.map(c => ({ ...c })),
  categoryIds: [...e.categoryIds],
  constraints: e.constraints.map(c => ({ ...c })),
  profiles: e.profiles.map(p => ({ ...p, characteristics: p.characteristics.map(c => ({ ...c })) })),
});

function applyNumeric(current: number, m: Modifier, n: number): number {
  const v = Number(m.value);
  if (m.type === 'set') return n > 0 ? v : current;
  if (m.type === 'increment') return current + v * n;
  if (m.type === 'decrement') return current - v * n;
  return current;
}

function applyText(current: string, m: Modifier, n: number): string {
  if (n <= 0) return current;
  switch (m.type) {
    case 'set': return m.value;
    case 'append': return current + m.value.repeat(n);
    case 'prepend': return m.value.repeat(n) + current;
    case 'replace': return m.affects ? current.split(m.affects).join(m.value) : m.value;
    default: return current;
  }
}

function applyOne(entry: EffectiveEntry, m: Modifier, n: number): void {
  if (m.field === 'hidden') {
    if (m.type === 'set' && n > 0) entry.hidden = m.value === 'true';
  } else if (m.field === 'name') {
    entry.name = applyText(entry.name, m, n);
  } else if (m.field === 'category') {
    if (n <= 0) return;
    if (m.type === 'add' && !entry.categoryIds.includes(m.value)) entry.categoryIds.push(m.value);
    else if (m.type === 'remove') entry.categoryIds = entry.categoryIds.filter(id => id !== m.value);
  } else {
    const cost = entry.costs.find(c => c.typeId === m.field);
    if (cost) { cost.value = applyNumeric(cost.value, m, n); return; }
    const constraint = entry.constraints.find(c => c.id === m.field);
    if (constraint) { constraint.value = applyNumeric(constraint.value, m, n); return; }
    for (const p of entry.profiles) {
      for (const ch of p.characteristics) {
        if (ch.typeId === m.field) ch.text = applyText(ch.text, m, n);
      }
    }
    // Unknown fields (including a cost type the entry lacks) are deliberately a no-op.
  }
}

function applyAll(ctx: EvalContext, entry: EffectiveEntry, modifiers: Modifier[], groups: ModifierGroup[]): void {
  for (const m of modifiers) {
    if (!conditionsPass(ctx, m.conditions, m.conditionGroups)) continue;
    applyOne(entry, m, repeatCount(ctx, m.repeats));
  }
  for (const g of groups) {
    if (!conditionsPass(ctx, g.conditions, g.conditionGroups)) continue;
    applyAll(ctx, entry, g.modifiers, g.modifierGroups);
  }
}

/** Applies modifiers (then groups) in order to a copy of `base`; `base` is never mutated. */
export function applyModifiers(
  ctx: EvalContext,
  base: EffectiveEntry,
  modifiers: Modifier[],
  modifierGroups: ModifierGroup[],
): EffectiveEntry {
  const entry = copyEntry(base);
  applyAll(ctx, entry, modifiers, modifierGroups);
  return entry;
}
