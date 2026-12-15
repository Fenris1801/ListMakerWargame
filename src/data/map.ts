import type { XmlNode } from './xml';
import type {
  Catalogue, CatalogueLink, CategoryEntry, CategoryLink, Characteristic, Comparator, Condition,
  ConditionGroup, Constraint, Cost, CostType, EntryLink, ForceEntry, GameSystem, InfoLink,
  Modifier, ModifierGroup, Profile, ProfileType, Repeat, Rule, SelectionEntry, SelectionEntryGroup,
} from './types';

const str = (n: XmlNode, k: string): string => n.attrs[k] ?? '';
const num = (n: XmlNode, k: string): number => Number(n.attrs[k] ?? 0);
const bool = (n: XmlNode, k: string): boolean => n.attrs[k] === 'true';
const optStr = (n: XmlNode, k: string): string | undefined => n.attrs[k];

/** Children named `tag` inside the wrapper element named `wrapper` (e.g. <costs><cost/></costs>). */
function list<T>(n: XmlNode, wrapper: string, tag: string, fn: (c: XmlNode) => T): T[] {
  const out: T[] = [];
  for (const w of n.children) {
    if (w.tag !== wrapper) continue;
    for (const c of w.children) if (c.tag === tag) out.push(fn(c));
  }
  return out;
}

function description(n: XmlNode): string | undefined {
  const d = n.children.find(c => c.tag === 'description');
  return d ? d.text : undefined;
}

const mapCharacteristic = (n: XmlNode): Characteristic => ({
  typeId: str(n, 'typeId'), name: str(n, 'name'), text: n.text,
});

const mapCost = (n: XmlNode): Cost => ({ typeId: str(n, 'typeId'), name: str(n, 'name'), value: num(n, 'value') });

const mapCategoryLink = (n: XmlNode): CategoryLink => ({
  id: str(n, 'id'), targetId: str(n, 'targetId'), name: str(n, 'name'), primary: bool(n, 'primary'),
});

const mapInfoLink = (n: XmlNode): InfoLink => ({
  id: str(n, 'id'), targetId: str(n, 'targetId'), name: str(n, 'name'),
  linkType: str(n, 'type') as InfoLink['linkType'], hidden: bool(n, 'hidden'),
});

const mapConstraint = (n: XmlNode): Constraint => ({
  id: str(n, 'id'), type: str(n, 'type') as Constraint['type'], field: str(n, 'field'), scope: str(n, 'scope'),
  value: num(n, 'value'), percentValue: bool(n, 'percentValue'),
  includeChildSelections: bool(n, 'includeChildSelections'), shared: bool(n, 'shared'),
});

const mapCondition = (n: XmlNode): Condition => ({
  type: str(n, 'type') as Comparator, field: str(n, 'field'), scope: str(n, 'scope'), value: num(n, 'value'),
  childId: optStr(n, 'childId'), percentValue: bool(n, 'percentValue'),
  includeChildSelections: bool(n, 'includeChildSelections'), shared: bool(n, 'shared'),
});

const mapConditionGroup = (n: XmlNode): ConditionGroup => ({
  type: str(n, 'type') as ConditionGroup['type'],
  conditions: list(n, 'conditions', 'condition', mapCondition),
  conditionGroups: list(n, 'conditionGroups', 'conditionGroup', mapConditionGroup),
});

const mapRepeat = (n: XmlNode): Repeat => ({
  repeats: num(n, 'repeats'), field: str(n, 'field'), scope: str(n, 'scope'), value: num(n, 'value'),
  childId: optStr(n, 'childId'), percentValue: bool(n, 'percentValue'),
  includeChildSelections: bool(n, 'includeChildSelections'), roundUp: bool(n, 'roundUp'), shared: bool(n, 'shared'),
});

const mapModifier = (n: XmlNode): Modifier => ({
  type: str(n, 'type') as Modifier['type'], field: str(n, 'field'), value: str(n, 'value'),
  affects: optStr(n, 'affects'),
  conditions: list(n, 'conditions', 'condition', mapCondition),
  conditionGroups: list(n, 'conditionGroups', 'conditionGroup', mapConditionGroup),
  repeats: list(n, 'repeats', 'repeat', mapRepeat),
});

const mapModifierGroup = (n: XmlNode): ModifierGroup => ({
  type: 'and',
  conditions: list(n, 'conditions', 'condition', mapCondition),
  conditionGroups: list(n, 'conditionGroups', 'conditionGroup', mapConditionGroup),
  modifiers: list(n, 'modifiers', 'modifier', mapModifier),
  modifierGroups: list(n, 'modifierGroups', 'modifierGroup', mapModifierGroup),
  repeats: list(n, 'repeats', 'repeat', mapRepeat),
});

const mapProfile = (n: XmlNode): Profile => ({
  id: str(n, 'id'), name: str(n, 'name'), typeId: str(n, 'typeId'), typeName: str(n, 'typeName'),
  hidden: bool(n, 'hidden'),
  characteristics: list(n, 'characteristics', 'characteristic', mapCharacteristic),
  modifiers: list(n, 'modifiers', 'modifier', mapModifier),
});

const mapEntryLink = (n: XmlNode): EntryLink => ({
  id: str(n, 'id'), targetId: str(n, 'targetId'), name: str(n, 'name'),
  linkType: str(n, 'type') as EntryLink['linkType'], hidden: bool(n, 'hidden'),
  costs: list(n, 'costs', 'cost', mapCost),
  constraints: list(n, 'constraints', 'constraint', mapConstraint),
  modifiers: list(n, 'modifiers', 'modifier', mapModifier),
  modifierGroups: list(n, 'modifierGroups', 'modifierGroup', mapModifierGroup),
  categoryLinks: list(n, 'categoryLinks', 'categoryLink', mapCategoryLink),
  infoLinks: list(n, 'infoLinks', 'infoLink', mapInfoLink),
});

const mapSelectionEntry = (n: XmlNode): SelectionEntry => ({
  kind: 'entry', id: str(n, 'id'), name: str(n, 'name'),
  entryType: str(n, 'type') as SelectionEntry['entryType'], hidden: bool(n, 'hidden'),
  costs: list(n, 'costs', 'cost', mapCost),
  profiles: list(n, 'profiles', 'profile', mapProfile),
  infoLinks: list(n, 'infoLinks', 'infoLink', mapInfoLink),
  categoryLinks: list(n, 'categoryLinks', 'categoryLink', mapCategoryLink),
  constraints: list(n, 'constraints', 'constraint', mapConstraint),
  modifiers: list(n, 'modifiers', 'modifier', mapModifier),
  modifierGroups: list(n, 'modifierGroups', 'modifierGroup', mapModifierGroup),
  selectionEntries: list(n, 'selectionEntries', 'selectionEntry', mapSelectionEntry),
  selectionEntryGroups: list(n, 'selectionEntryGroups', 'selectionEntryGroup', mapSelectionEntryGroup),
  entryLinks: list(n, 'entryLinks', 'entryLink', mapEntryLink),
});

function mapSelectionEntryGroup(n: XmlNode): SelectionEntryGroup {
  return {
    kind: 'group', id: str(n, 'id'), name: str(n, 'name'), hidden: bool(n, 'hidden'),
    defaultSelectionEntryId: optStr(n, 'defaultSelectionEntryId'),
    constraints: list(n, 'constraints', 'constraint', mapConstraint),
    modifiers: list(n, 'modifiers', 'modifier', mapModifier),
    modifierGroups: list(n, 'modifierGroups', 'modifierGroup', mapModifierGroup),
    selectionEntries: list(n, 'selectionEntries', 'selectionEntry', mapSelectionEntry),
    selectionEntryGroups: list(n, 'selectionEntryGroups', 'selectionEntryGroup', mapSelectionEntryGroup),
    entryLinks: list(n, 'entryLinks', 'entryLink', mapEntryLink),
  };
}

const mapCategoryEntry = (n: XmlNode): CategoryEntry => ({
  id: str(n, 'id'), name: str(n, 'name'), hidden: bool(n, 'hidden'), description: description(n),
});

const mapRule = (n: XmlNode): Rule => ({ id: str(n, 'id'), name: str(n, 'name'), description: description(n) });

const mapCatalogueLink = (n: XmlNode): CatalogueLink => ({
  id: str(n, 'id'), targetId: str(n, 'targetId'), importRootEntries: bool(n, 'importRootEntries'),
});

const mapForceEntry = (n: XmlNode): ForceEntry => ({
  id: str(n, 'id'), name: str(n, 'name'), hidden: bool(n, 'hidden'),
  categoryLinks: list(n, 'categoryLinks', 'categoryLink', mapCategoryLink),
  forceEntries: list(n, 'forceEntries', 'forceEntry', mapForceEntry),
});

const mapCostType = (n: XmlNode): CostType => ({
  id: str(n, 'id'), name: str(n, 'name'), defaultCostLimit: num(n, 'defaultCostLimit'),
});

const mapProfileType = (n: XmlNode): ProfileType => ({
  id: str(n, 'id'), name: str(n, 'name'),
  characteristicTypes: list(n, 'characteristicTypes', 'characteristicType', c => ({
    id: str(c, 'id'), name: str(c, 'name'),
  })),
});

/** Fields shared by gameSystem and catalogue roots. */
function mapCommon(n: XmlNode) {
  return {
    id: str(n, 'id'), name: str(n, 'name'), revision: num(n, 'revision'),
    categoryEntries: list(n, 'categoryEntries', 'categoryEntry', mapCategoryEntry),
    sharedSelectionEntries: list(n, 'sharedSelectionEntries', 'selectionEntry', mapSelectionEntry),
    sharedSelectionEntryGroups: list(n, 'sharedSelectionEntryGroups', 'selectionEntryGroup', mapSelectionEntryGroup),
    sharedProfiles: list(n, 'sharedProfiles', 'profile', mapProfile),
    sharedRules: list(n, 'sharedRules', 'rule', mapRule),
    selectionEntries: list(n, 'selectionEntries', 'selectionEntry', mapSelectionEntry),
    selectionEntryGroups: list(n, 'selectionEntryGroups', 'selectionEntryGroup', mapSelectionEntryGroup),
    entryLinks: list(n, 'entryLinks', 'entryLink', mapEntryLink),
  };
}

export function mapDocument(root: XmlNode): GameSystem | Catalogue {
  switch (root.tag) {
    case 'gameSystem':
      return {
        docType: 'gameSystem', ...mapCommon(root),
        costTypes: list(root, 'costTypes', 'costType', mapCostType),
        profileTypes: list(root, 'profileTypes', 'profileType', mapProfileType),
        forceEntries: list(root, 'forceEntries', 'forceEntry', mapForceEntry),
      };
    case 'catalogue':
      return {
        docType: 'catalogue', ...mapCommon(root),
        gameSystemId: str(root, 'gameSystemId'), library: bool(root, 'library'),
        catalogueLinks: list(root, 'catalogueLinks', 'catalogueLink', mapCatalogueLink),
      };
    default:
      throw new Error(`Unsupported document root <${root.tag}>`);
  }
}
