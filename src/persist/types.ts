import type { Roster } from '../roster/types';

/** Reserved placeholder (later plans); no fields yet. */
export interface CharacterExtras {}

/** Reserved placeholder (later plans); no fields yet. */
export interface CampaignState {}

export interface SavedList {
  schemaVersion: number;
  id: string;
  modifiedAt: string;
  gameId: string;
  dataVersion: string;
  /** Authoritative display name; roster.name may mirror it. */
  name: string;
  factionId: string;
  mode: 'campagne' | 'serie';
  /** Opaque, serializable engine roster. */
  roster: Roster;
  perCharacter?: Record<string, CharacterExtras>;
  campaign?: CampaignState;
}
