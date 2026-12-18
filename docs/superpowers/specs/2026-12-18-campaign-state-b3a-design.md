# B3a — État de campagne, double monnaie, seuil & force déployée (design)

**Statut :** proposé — en attente de validation.
**Date :** 2026-12-18.
**Sous-phase de :** B3 (moteur de progression de campagne Trench Crusade), 1ʳᵉ des 4 sous-phases (B3a état/seuil, B3b progression figurine, B3c exploration/intendance, B3d re-pricing série + exploits/gloire).
**S'appuie sur :** B1 (persistance `SavedList`), B2 (`resolveListView` / `ListView`), moteur de coûts & validation existant.

---

## Intention et pourquoi

Trench Crusade se joue en campagne : une suite de parties reliées où la bande
grossit à un rythme imposé par une **table de seuil** (p.98 des règles). L'app
est un constructeur de listes façon New Recruit : elle **ne simule pas les dés**,
elle **suit l'état** entre les parties et **valide les règles structurelles**.

B3a pose le socle de cette mécanique : l'état de campagne persistant d'une bande,
sa comptabilité à **deux monnaies** (Ducats ☾ pour le Coffre-fort, Points de
gloire ⊛), et les deux contraintes de taille d'une liste de campagne —
**valeur de seuil** (coût total ≤ budget de la partie) et **force déployée**
(nombre de figurines ≤ plafond de la partie). Les sous-phases suivantes
(progression par figurine, économie d'intendance, re-pricing de série)
s'appuieront toutes sur cet état.

Pourquoi maintenant : sans l'état de campagne et la table de seuil, aucune des
étapes de la Phase de Campagne ne peut être suivie ni validée. C'est la racine
de B3.

## Objectifs

- Remplir le placeholder `CampaignState` avec l'état de campagne au niveau bande.
- Encoder la table de seuil (p.98) en données, avec un accès par numéro de partie.
- Valider deux nouvelles règles de campagne, en **warnings** (comme l'actuel
  `cost-over-limit`) : `seuil-over-limit` et `force-over-limit`.
- Exposer ces validations + un résumé de campagne affichable via
  `resolveListView` quand la liste est en mode campagne.
- Comptabilité à deux monnaies : la valeur de seuil ne compte **que les Ducats**
  (les Objets de gloire, coûtés en Points de gloire, en sont exclus de fait).
- Tout en TS pur, testé (Vitest), sans backend ni serveur.

## Non-objectifs (couverts par d'autres sous-phases ou hors B3)

- État **par figurine** : PX, promotions, compétences, séquelles, cicatrices,
  inapte au service → **B3b**.
- Journal des lieux, armurerie, étapes d'Exploration et d'Intendance, achats /
  ventes / recrutement, Objets de gloire → **B3c**.
- Re-pricing de série (autorité des coûts à l'import), exploits glorieux,
  gain/dépense de Points de gloire par partie, VP de campagne calculés → **B3d**
  (B3a ne fait que **stocker** `pointsDeGloire` et `vpCampagne`, sans logique de
  gain/dépense).
- Simulation de dés (traumatismes, promotion, exploration) — jamais : le joueur
  saisit ses résultats.
- Toute UI / front-end.

## Anti-objectifs (ce qui ferait échouer B3a même en « marchant »)

- Compter les Objets de gloire dans la valeur de seuil : fausse la règle p.97.
- Transformer un dépassement de seuil en **erreur bloquante** : New Recruit
  signale, ne bloque pas ; ça doit rester un warning.
- Changer la signature ou le comportement de `validateRoster` : le cœur reste
  intact, la campagne est une couche à part.
- Introduire un nouveau `schemaVersion` alors que l'ajout est rétro-compatible.

## Contraintes

- TS strict, Vitest ; moteur pur (pas de DOM/Node au-delà de ce que B1/B2 utilisent).
- Messages de validation en **français** (comme l'existant dans `validate.ts`).
- Rétro-compatibilité de la persistance : les listes existantes
  (`schemaVersion: 1`) n'ont pas de `campaign` → doivent rester valides et
  lisibles. Pas de bump de `schemaVersion`.
- `validateRoster` inchangé ; `Violation`/`ValidationResult` restent la monnaie
  d'échange des violations.

## Approches envisagées

Le modèle de données (`CampaignState`), la table de seuil en dur et la règle
« valeur de seuil = total Ducats » n'ont qu'une forme sensée et ne sont pas des
points de débat. Le seul vrai choix est **l'intégration de la validation de
campagne** :

- **A — Fonction pure dédiée `validateCampaign`, surfacée via `resolveListView`
  (choisie).** Un petit module pur `validateCampaign(data, saved): Violation[]`,
  l'union `Violation.code` étendue, et `resolveListView` qui l'appelle et fusionne
  le résultat quand la liste est en campagne. Calque exact de B1/B2 : petits
  modules purs, union étendue, assemblage dans le resolver. Testable isolément,
  `validateRoster` intact.

- **B — Étendre `validateRoster(data, roster, campaign?)`.** Moins de fonctions,
  mais mélange les responsabilités roster/campagne et change une signature du
  cœur du moteur. Rejetée : couplage inutile du cœur à la campagne.

- **C — Tout calculer dans `resolveListView`.** Pas de fonction autonome : la vue
  couple la logique de campagne à l'assemblage d'affichage, difficile à tester
  seule. Rejetée.

**Retenue : A.**

## Le « comment » décidé

### Modèle de données — `CampaignState` (src/persist/types.ts)

Remplace le placeholder vide par :

```ts
export interface CampaignState {
  /** Numéro de la partie qu'on prépare (pilote la table de seuil). Entier >= 1. */
  partieCourante: number;
  /** Ducats en Coffre-fort (épargne). Entier >= 0. */
  coffreFort: number;
  /** Points de gloire conservés. Entier >= 0. */
  pointsDeGloire: number;
  /** Points de victoire de campagne cumulés. Entier >= 0. */
  vpCampagne: number;
}
```

`CharacterExtras` reste un placeholder vide (rempli en B3b). `SavedList.campaign`
reste **optionnel** : une liste sans campagne (ou en mode `serie`) n'a pas d'état
de campagne.

### Table de seuil (p.98) — nouveau module src/engine/campaign/seuil.ts

Constante en dur, 12 lignes :

| partie | valeur de seuil | force déployée |
|---|---|---|
| 1 | 700 | 10 |
| 2 | 800 | 11 |
| 3 | 900 | 12 |
| 4 | 1000 | 13 |
| 5 | 1100 | 14 |
| 6 | 1200 | 15 |
| 7 | 1300 | 16 |
| 8 | 1400 | 17 |
| 9 | 1500 | 18 |
| 10 | 1600 | 19 |
| 11 | 1700 | 20 |
| 12 | 1800 | 22 |

```ts
export interface SeuilBande { valeurSeuil: number; forceDeployee: number; }
export function seuilPourPartie(partie: number): SeuilBande;
```

`seuilPourPartie` **clampe** le numéro de partie dans [1, 12] : `n < 1` → ligne 1,
`n > 12` → ligne 12 (la finale « La Grande Guerre » et les parties au-delà
réutilisent le dernier palier ; les règles n'étendent pas la table au-delà de 12,
et la ligne 12 casse le motif +1 force — c'est donc une table de lookup, pas une
formule).

### Comptage des figurines — src/engine/campaign/figures.ts (ou dans seuil/validate)

Une **figurine** = `SelectionInstance` dont `entryType` est `'model'` ou
`'unit'`. L'équipement et les compétences sont `'upgrade'`, les groupes `'group'`.
Précédent : un vrai combattant TC (`homunculus`) est `entryType: 'model'`, et
`validate.test.ts` traite déjà `model | unit` comme la notion de combattant.

```ts
export function compterFigurines(roster: Roster): number;
```

Parcourt toutes les forces du roster. Dès qu'une sélection est `model`/`unit`,
elle compte pour **1 figurine et on ne descend pas dedans** (ses sous-sélections
sont son équipement/ses améliorations, ou les models qui la composent — ne pas
les recompter). On ne descend que dans les conteneurs `group`/`upgrade` pour y
trouver d'autres figurines. TC est en escarmouche : 1 model = 1 figurine, les
combattants sont au premier niveau, ce qui rend la règle sûre contre le double
comptage `unit`+`model`.

### Validation de campagne — src/engine/campaign/validate.ts

```ts
export function validateCampaign(data: GameData, saved: SavedList): Violation[];
```

- Si `saved.campaign` est absent → retourne `[]` (rien à valider sans partie
  courante).
- Résout l'id du type de coût **Ducats** via `data.system.costTypes` (nom
  `'Ducats'`, insensible à la casse ; la data BSData est en anglais). Si absent,
  pas de violation de seuil.
- `ducatsTotal = computeCosts(data, saved.roster)[ducatsTypeId] ?? 0`.
  Les Objets de gloire (coût en Glory Points) sont exclus de fait.
- `{ valeurSeuil, forceDeployee } = seuilPourPartie(saved.campaign.partieCourante)`.
- Si `ducatsTotal > valeurSeuil` → warning `seuil-over-limit`, message FR type
  `Valeur de seuil : ${ducatsTotal}/${valeurSeuil} ducats (partie ${partie})`.
- `nbFigurines = compterFigurines(saved.roster)`. Si `nbFigurines > forceDeployee`
  → warning `force-over-limit`, message FR type
  `Force déployée : ${nbFigurines}/${forceDeployee} figurines`.

### Extension de `Violation.code` (src/engine/validate.ts)

```ts
code: 'cost-over-limit' | 'constraint-max' | 'constraint-min'
    | 'seuil-over-limit' | 'force-over-limit';
```

`validateRoster` lui-même est **inchangé**.

### Surfaçage via `resolveListView` (src/view/resolve.ts)

Quand `saved.campaign` est présent :
- appeler `validateCampaign(data, saved)` et **fusionner** ses violations
  (toutes `warning`) dans le flux de warnings de la `ListView` existante, en
  réutilisant le mécanisme d'attache par `instanceId` là où c'est pertinent
  (seuil/force sont au niveau liste, donc sans `instanceId`).
- ajouter un petit résumé de campagne affichable à la `ListView` :

```ts
export interface CampaignView {
  partieCourante: number;
  valeurSeuil: number;    // plafond de la partie
  forceDeployee: number;  // plafond de la partie
  ducatsTotal: number;    // valeur de seuil effective
  nbFigurines: number;
  coffreFort: number;
  pointsDeGloire: number;
  vpCampagne: number;
}
```

La `ListView` gagne un champ `campaign?: CampaignView` (présent seulement en
mode campagne avec état). Les listes hors campagne sont inchangées.

### Validation de schéma à l'import (src/persist/schema.ts)

`parseImport` doit, **quand `campaign` est présent**, vérifier que les 4 champs
sont des entiers finis (`partieCourante >= 1`, les trois autres `>= 0`), et lever
`ImportParseError` sinon. Un `campaign` absent reste valide. Pas de changement de
`schemaVersion` ni de `migrate` (ajout rétro-compatible).

## Surface publique (src/index.ts)

Nouveaux exports : `validateCampaign`, `seuilPourPartie`, `compterFigurines`,
et les types `SeuilBande`, `CampaignView`, `CampaignState` (re-export). Les
fonctions internes restent internes.

## Ce qui est laissé au constructeur

- Nom exact du sous-dossier (`src/engine/campaign/`) et répartition fichiers
  (un fichier par responsabilité : seuil, figures, validate).
- Formulation finale des messages FR (celle ci-dessus est indicative).
- Mécanique précise de fusion des warnings dans `resolveListView` (suivre le
  patron existant de B2).
- Tests : au minimum table de seuil (bornes 1/12 + clamp hors bornes), comptage
  de figurines sur data réelle, `validateCampaign` (sous/au-dessus du seuil, sous/
  au-dessus de la force, campagne absente → `[]`, Objets de gloire exclus du total),
  rejet d'un `campaign` mal typé à l'import, et `resolveListView` qui expose
  `campaign` + les warnings en mode campagne.
```
