# Piste back end — B2 : Résolveur liste → modèle d'affichage — Conception

**Statut :** proposé, en attente d'approbation. Aucun code tant que non approuvé.

## Intention & pourquoi

Transformer une liste stockée (`SavedList` de B1) + les données du jeu en un **modèle
d'affichage prêt à l'écran** : pour chaque sélection, son nom, ses caractéristiques (profils),
son équipement, ses coûts et ses catégories — **noms et valeurs résolus**, modificateurs
appliqués — plus les totaux de coût (avec limites) et les erreurs/avertissements de validation.

C'est la **vue unique** que consommeront ensuite l'UI Svelte **et** l'export HTML/PDF « comme si
on jouait ». Toujours en local, aucun serveur. B2 ne fait que lire : il ne modifie jamais le
roster ni les données.

Second volet, indissociable : un **chargeur de données navigateur** (lire les `.cat`/`.gst`
depuis `public/` via `fetch`) pour alimenter `GameData.loadTrenchCrusade` — sans quoi l'app n'a
pas de `GameData` à passer au résolveur.

## Ce que le moteur fournit déjà (réutilisé, non redéveloppé)

- `effectiveSource(data, sel)` → entrée fusionnée (profils, coûts, modificateurs, catégories).
- `applyModifiers(ctx, entry, mods, groups)` → applique les modificateurs, **y compris aux
  caractéristiques des profils** (`modifiers.ts:73-74`) et aux coûts.
- `eachSelectionContext(data, roster)` → chaque sélection (profondeur d'abord) avec son contexte.
- `computeCosts` / `costLimitStatus` → totaux par type de coût et statut vs limite.
- `validateRoster(data, roster)` → `{ ok, errors, warnings }`, chaque `Violation` portant un
  `instanceId?`.
- `Profile { name, typeName, characteristics: {typeId,name,text}[] }` ; `ProfileType
  { characteristicTypes: {id,name}[] }` donne l'ordre des colonnes ; `CategoryEntry.name` pour
  les catégories.

`effectiveCosts` fait déjà « resolve + applyModifiers » mais jette les profils résolus. B2
extrait donc un petit helper moteur **`effectiveEntry(ctx, sel): EffectiveEntry`** (entrée
pleinement résolue : nom, coûts, profils modifiés, catégories), et `effectiveCosts` est
réécrit pour renvoyer `effectiveEntry(...).costs` (refactor DRY, comportement inchangé, tests
existants verts).

## Objectifs

- `resolveListView(data: GameData, saved: SavedList): ListView` — fonction **pure**, produisant
  l'arbre d'affichage ci-dessous : forces → sélections (récursif) avec nom, type, quantité,
  catégories (noms), profils (caractéristiques ordonnées, modificateurs appliqués), coûts
  unitaires effectifs ; plus totaux de coût (avec limites), et erreurs/avertissements —
  rattachés à chaque sélection par `instanceId` et aussi listés au niveau liste.
- Chargeur navigateur : `browserDataReader(baseUrl?)` renvoyant un reader
  `(name) => Promise<Uint8Array>` qui `fetch` depuis `public/games/<gameId>/bsdata/`, + un
  `loadGameData(gameId, reader)` avec cache mémoire (ne recharge pas à chaque appel).

## Modèle d'affichage (forme proposée, ajustable)

```ts
interface CharacteristicView { name: string; value: string }          // text résolu
interface ProfileView { name: string; typeName: string; characteristics: CharacteristicView[] }
interface CostView { name: string; value: number }                    // par type de coût
interface SelectionView {
  instanceId: string;
  name: string;
  entryType: 'model' | 'unit' | 'upgrade' | 'group';
  number: number;                                                     // quantité
  categoryNames: string[];
  profiles: ProfileView[];                                            // caractéristiques modifiées
  costs: CostView[];                                                  // coût unitaire effectif (PAS ×number)
  violations: Violation[];                                            // celles dont instanceId === cette sélection
  selections: SelectionView[];                                        // enfants
}
interface ForceView { forceId: string; name: string; catalogueName: string; selections: SelectionView[] }
interface CostTotalView { typeId: string; name: string; total: number; limit?: number; over: boolean }
interface ListView {
  name: string; gameId: string; factionId: string; mode: 'campagne' | 'serie';
  forces: ForceView[];
  totals: CostTotalView[];                                            // depuis costLimitStatus
  errors: Violation[]; warnings: Violation[];                         // listes complètes
  ok: boolean;
}
```

## Non-objectifs

- Aucun Svelte / écran / interaction ; aucun rendu HTML/PDF (piste front / Plan 6).
- **État de jeu interactif** (PV, blessures, consommables de l'export « jouable ») : c'est le
  front/Plan 6 ; B2 expose fidèlement toutes les caractéristiques, le front décide lesquelles
  sont des PV, etc.
- Service worker / manifest, compression photo (front).
- **B3** (campagne/XP/deeds, recalcul « série ») — bloqué sur les docs de règles TC.
- Aucune ré-tarification : B2 affiche les coûts que le moteur calcule à partir des données
  **courantes** (décision « baseCosts autorité à l'import » reste pour le plan export/série).

## Anti-objectifs

- Ne pas dupliquer la résolution du moteur : B2 passe par `effectiveEntry` / `eachSelectionContext`
  / `validateRoster`, il ne réimplémente ni coûts ni modificateurs.
- Ne pas muter le roster ni `GameData`.
- Pas de réseau hors du `fetch` des données statiques embarquées.

## Approches considérées

**Résolution des stats affichées :**
1. **Profils résolus + modificateurs appliqués via `effectiveEntry`** *(retenu)*. Affiche les
   vraies valeurs de jeu (une amélioration qui change une caractéristique se voit). DRY avec
   `effectiveCosts`.
2. Profils bruts de `effectiveSource` sans modificateurs. Rejeté : afficherait des stats fausses
   quand un upgrade modifie une caractéristique.

**Place du chargeur de données :**
- Dans B2, à côté du résolveur *(retenu)* — l'app a besoin des deux ensemble pour afficher une
  liste ; le reader reste injectable (fake `fetch` en test), donc la logique reste testable.
- Repoussé au front : rejeté — laisserait B2 inutilisable sans code front.

## Comment (décisions prises, modifiables)

- Fichiers : `src/view/resolve.ts` (types `ListView` & co. + `resolveListView`),
  `src/view/data-loader.ts` (`browserDataReader`, `loadGameData`). Helper moteur `effectiveEntry`
  dans `src/engine/source.ts` (ou `cost.ts`), réutilisé par `effectiveCosts`.
- Re-exports publics depuis `src/index.ts` : `resolveListView`, `loadGameData`,
  `browserDataReader`, et les types `ListView`/`ForceView`/`SelectionView`/`ProfileView`/
  `CharacteristicView`/`CostView`/`CostTotalView`.
- Coût par sélection = coût **unitaire** effectif (pas ×`number`), cohérent avec le moteur ; le
  consommateur multiplie si besoin. Totaux liste = `costLimitStatus` (nom via `CostType.name`).
- Caractéristiques ordonnées selon `ProfileType.characteristicTypes` ; profils groupés par
  `typeName`. Noms de catégories résolus via `CategoryEntry` (système + catalogue).
- `catalogueName` = nom du catalogue de la force (ou nom du système si faction pas encore choisie).
- Violations rattachées par `instanceId` ; celles sans `instanceId` restent au niveau liste
  (`errors`/`warnings`).
- Tests (Vitest) : `resolveListView` contre les **vraies** données TC (comme l'intégration B1) —
  un roster avec une unité connue : vérifier nom, une caractéristique attendue, coût, catégorie,
  et qu'un roster au-dessus de la limite fait apparaître l'avertissement dans `totals`+`warnings`.
  Le reader navigateur testé avec un `fetch` factice injecté.

## Laissé au constructeur (plan)

- Signature exacte et emplacement de `effectiveEntry` (moteur), et la réécriture de `effectiveCosts`.
- Regroupement/tri précis des profils en lignes de tableau (par `typeName`, colonnes par
  `characteristicTypes`).
- Détails du cache de `loadGameData` (clé par `gameId`).
