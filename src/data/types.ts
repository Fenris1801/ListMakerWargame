export type Id = string;
export interface Characteristic { typeId: Id; name: string; text: string }
export interface Profile { id: Id; name: string; typeId: Id; typeName: string; hidden: boolean;
  characteristics: Characteristic[]; modifiers: Modifier[] }
export interface Cost { typeId: Id; name: string; value: number }
export interface CategoryLink { id: Id; targetId: Id; name: string; primary: boolean }
export interface InfoLink { id: Id; targetId: Id; name: string;
  linkType: 'rule' | 'profile' | 'infoGroup'; hidden: boolean }
export type ConstraintField = 'selections' | Id;      // Id = a cost type id
export interface Constraint { id: Id; type: 'min' | 'max'; field: ConstraintField; scope: string;
  value: number; percentValue: boolean; includeChildSelections: boolean; shared: boolean }
export type Comparator =
  'atLeast' | 'atMost' | 'equalTo' | 'notEqualTo' | 'greaterThan' | 'lessThan'
  | 'instanceOf' | 'notInstanceOf' | 'never';
export interface Condition { type: Comparator; field: string; scope: string; value: number;
  childId?: Id; percentValue: boolean; includeChildSelections: boolean; shared: boolean }
export interface ConditionGroup { type: 'and' | 'or' | 'not';
  conditions: Condition[]; conditionGroups: ConditionGroup[] }
export interface Repeat { repeats: number; field: string; scope: string; value: number;
  childId?: Id; percentValue: boolean; includeChildSelections: boolean; roundUp: boolean; shared: boolean }
export interface Modifier { type: 'set'|'increment'|'decrement'|'add'|'remove'|'append'|'prepend'|'replace';
  field: string; value: string; affects?: string;
  conditions: Condition[]; conditionGroups: ConditionGroup[]; repeats: Repeat[] }
export interface ModifierGroup { type: 'and';
  conditions: Condition[]; conditionGroups: ConditionGroup[];
  modifiers: Modifier[]; modifierGroups: ModifierGroup[]; repeats: Repeat[] }

export interface EntryLink { id: Id; targetId: Id; name: string;
  linkType: 'selectionEntry' | 'selectionEntryGroup'; hidden: boolean;
  costs: Cost[]; constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  categoryLinks: CategoryLink[]; infoLinks: InfoLink[] }
export interface SelectionEntry {
  kind: 'entry'; id: Id; name: string; entryType: 'model'|'unit'|'upgrade'; hidden: boolean;
  costs: Cost[]; profiles: Profile[]; infoLinks: InfoLink[]; categoryLinks: CategoryLink[];
  constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface SelectionEntryGroup {
  kind: 'group'; id: Id; name: string; hidden: boolean; defaultSelectionEntryId?: Id;
  constraints: Constraint[]; modifiers: Modifier[]; modifierGroups: ModifierGroup[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface CategoryEntry { id: Id; name: string; hidden: boolean; description?: string }
export interface Rule { id: Id; name: string; description?: string }
export interface CatalogueLink { id: Id; targetId: Id; importRootEntries: boolean }
export interface ForceEntry { id: Id; name: string; hidden: boolean;
  categoryLinks: CategoryLink[]; forceEntries: ForceEntry[] }
export interface CostType { id: Id; name: string; defaultCostLimit: number }
export interface ProfileType { id: Id; name: string; characteristicTypes: { id: Id; name: string }[] }

export interface Catalogue {
  docType: 'catalogue'; id: Id; name: string; gameSystemId: Id; library: boolean; revision: number;
  catalogueLinks: CatalogueLink[]; categoryEntries: CategoryEntry[];
  sharedSelectionEntries: SelectionEntry[]; sharedSelectionEntryGroups: SelectionEntryGroup[];
  sharedProfiles: Profile[]; sharedRules: Rule[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
export interface GameSystem {
  docType: 'gameSystem'; id: Id; name: string; revision: number;
  costTypes: CostType[]; profileTypes: ProfileType[]; categoryEntries: CategoryEntry[];
  forceEntries: ForceEntry[];
  sharedSelectionEntries: SelectionEntry[]; sharedSelectionEntryGroups: SelectionEntryGroup[];
  sharedProfiles: Profile[]; sharedRules: Rule[];
  selectionEntries: SelectionEntry[]; selectionEntryGroups: SelectionEntryGroup[]; entryLinks: EntryLink[] }
