import type { SavedList } from './types';

export const CURRENT_SCHEMA_VERSION = 1;

export class ImportParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportParseError';
  }
}

export function exportList(list: SavedList): string {
  return JSON.stringify(list);
}

const STRING_FIELDS = ['id', 'modifiedAt', 'gameId', 'dataVersion', 'name', 'factionId'] as const;

export function migrate(raw: unknown): SavedList {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ImportParseError('Import is not a list object');
  }
  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ImportParseError(`Invalid or missing schemaVersion: ${String(version)}`);
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new ImportParseError(
      `List schemaVersion ${version} is newer than supported (${CURRENT_SCHEMA_VERSION}); it was made by a newer app`,
    );
  }
  // Future version->version upgrade steps attach here (none exist at v1).

  for (const field of STRING_FIELDS) {
    const v = obj[field];
    if (typeof v !== 'string' || v === '') {
      throw new ImportParseError(`Missing or invalid field: ${field}`);
    }
  }
  if (obj.mode !== 'campagne' && obj.mode !== 'serie') {
    throw new ImportParseError(`Invalid mode: ${String(obj.mode)}`);
  }
  const roster = obj.roster as Record<string, unknown> | null | undefined;
  if (
    typeof roster !== 'object' || roster === null ||
    typeof roster.rosterId !== 'string' || !Array.isArray(roster.forces)
  ) {
    throw new ImportParseError('Invalid roster: needs a string rosterId and a forces array');
  }
  return obj as unknown as SavedList;
}

export function parseImport(text: string): SavedList {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new ImportParseError(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  return migrate(raw);
}
