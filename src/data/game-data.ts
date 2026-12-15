import { loadDocumentBytes, parseXml } from './xml';
import { mapDocument } from './map';
import type {
  Catalogue, CategoryEntry, EntryLink, GameSystem, Id, Rule, SelectionEntry, SelectionEntryGroup,
} from './types';

export type GameDocument = GameSystem | Catalogue;
type Node = SelectionEntry | SelectionEntryGroup;
export interface Unresolved { fromId: Id; targetId: Id; kind: string }

export const TRENCH_CRUSADE_FILES = [
  'Trench Crusade.gst',
  'Black Grail.cat',
  'Campaign Rules.cat',
  'Court of the Seven-Headed Serpent.cat',
  'Equipment.cat',
  'Heretic Legion.cat',
  'Iron Sultanate.cat',
  'Melee Weapons.cat',
  'Mercenaries.cat',
  'New Antioch.cat',
  'Ranged Weapons.cat',
  'Trench Pilgrims.cat',
] as const;

export class GameData {
  readonly system: GameSystem;
  readonly catalogues: Catalogue[];
  readonly unresolved: Unresolved[] = [];
  private readonly nodes = new Map<Id, Node>();
  private readonly links = new Map<Id, EntryLink>();
  private readonly categories = new Map<Id, CategoryEntry>();
  private readonly rules = new Map<Id, Rule>();
  private readonly seenUnresolved = new Set<string>();
  private readonly docIds: Set<Id>;

  private constructor(docs: GameDocument[]) {
    const system = docs.find((d): d is GameSystem => d.docType === 'gameSystem');
    if (!system) throw new Error('GameData requires a game system document');
    this.system = system;
    this.catalogues = docs.filter((d): d is Catalogue => d.docType === 'catalogue' && !d.library);
    this.docIds = new Set(docs.map(d => d.id));
    for (const doc of docs) this.indexDocument(doc);
    // Second pass: all ids are known, so dangling links can be reported.
    for (const doc of docs) this.checkLinks(doc);
    for (const doc of docs) this.indexLinks(doc);
  }

  static fromDocuments(docs: GameDocument[]): GameData {
    return new GameData(docs);
  }

  static async loadTrenchCrusade(
    readFile: (relPath: string) => Promise<Uint8Array>,
  ): Promise<GameData> {
    const docs = await Promise.all(TRENCH_CRUSADE_FILES.map(async name =>
      mapDocument(parseXml(loadDocumentBytes(await readFile(name))))));
    return new GameData(docs);
  }

  node(id: Id): Node | undefined { return this.nodes.get(id); }
  categoryEntry(id: Id): CategoryEntry | undefined { return this.categories.get(id); }
  rule(id: Id): Rule | undefined { return this.rules.get(id); }
  entryLink(id: Id): EntryLink | undefined { return this.links.get(id); }

  resolveEntryLink(link: EntryLink): Node | undefined {
    const target = this.nodes.get(link.targetId);
    if (!target) this.recordUnresolved(link.id, link.targetId, 'entryLink');
    return target;
  }

  private recordUnresolved(fromId: Id, targetId: Id, kind: string): void {
    const key = `${kind}|${fromId}|${targetId}`;
    if (this.seenUnresolved.has(key)) return;
    this.seenUnresolved.add(key);
    this.unresolved.push({ fromId, targetId, kind });
  }

  private indexDocument(doc: GameDocument): void {
    for (const c of doc.categoryEntries) this.categories.set(c.id, c);
    for (const r of doc.sharedRules) this.rules.set(r.id, r);
    const roots: Node[] = [
      ...doc.sharedSelectionEntries, ...doc.sharedSelectionEntryGroups,
      ...doc.selectionEntries, ...doc.selectionEntryGroups,
    ];
    for (const n of roots) this.indexNode(n);
  }

  private indexNode(n: Node): void {
    this.nodes.set(n.id, n);
    for (const child of [...n.selectionEntries, ...n.selectionEntryGroups]) this.indexNode(child);
  }

  private indexLinks(doc: GameDocument): void {
    const visit = (n: { entryLinks: EntryLink[]; selectionEntries: SelectionEntry[];
      selectionEntryGroups: SelectionEntryGroup[] }): void => {
      for (const l of n.entryLinks) this.links.set(l.id, l);
      for (const c of [...n.selectionEntries, ...n.selectionEntryGroups]) visit(c);
    };
    visit(doc);
    for (const n of [...doc.sharedSelectionEntries, ...doc.sharedSelectionEntryGroups]) visit(n);
  }

  private checkLinks(doc: GameDocument): void {
    if (doc.docType === 'catalogue') {
      for (const cl of doc.catalogueLinks) {
        if (!this.docIds.has(cl.targetId)) this.recordUnresolved(cl.id, cl.targetId, 'catalogueLink');
      }
    }
    const visit = (n: { entryLinks: EntryLink[]; selectionEntries: SelectionEntry[];
      selectionEntryGroups: SelectionEntryGroup[] }): void => {
      for (const l of n.entryLinks) this.resolveEntryLink(l);
      for (const c of [...n.selectionEntries, ...n.selectionEntryGroups]) visit(c);
    };
    visit(doc);
    for (const n of [...doc.sharedSelectionEntries, ...doc.sharedSelectionEntryGroups]) visit(n);
  }

}
