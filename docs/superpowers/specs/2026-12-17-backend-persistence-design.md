# Piste back end — B1 : Persistance & schéma — Conception

**Statut :** approuvé (portée B1 seule). B2 (résolveur d'affichage) différé.

## Intention & pourquoi

Terminer la couche logique non-visuelle (le « faux back end » : aucun serveur, tout tourne en
local) **avant** de construire le front. Cette pièce (B1) livre, en TypeScript pur et testé, de
quoi **persister** les listes localement et les faire voyager en JSON : sauvegarde, transfert
entre appareils, envoi à un autre joueur (import). Le **résolveur d'affichage** (B2) — qui
transforme une liste stockée + les données du jeu en vue prête à l'écran — est une pièce
suivante, hors de cette portée.

Le moteur du Plan 1 (`src/index.ts` : `GameData`, `createRoster`/`addSelection`/…,
`validateRoster`, type `Roster`) fournit déjà le modèle de roster, la validation et les coûts.
B1 l'emballe dans une couche de persistance, sans serveur ni réseau.

## Objectifs

- **Schéma JSON versionné** (« fin ») : un document par liste, contenant des ids + les saisies
  utilisateur, pas d'objets du jeu dupliqués. Champ `schemaVersion` + crochet de migration.
- **Store IndexedDB** : créer / charger / lister / dupliquer / supprimer des listes ; hors-ligne.
- **Export** : sérialiser une liste en texte JSON (le menu de partage Android est côté front).
- **Import** : parser + valider la forme + **résolution de conflit** par `id` + `modifiedAt`
  (écraser / garder-les-deux / annuler) — en **fonctions pures** renvoyant une décision ;
  la fenêtre de dialogue est côté front. Un écart de `dataVersion` (données BSData différentes
  chez l'expéditeur) produit un **avertissement**, pas un refus.

## Non-objectifs (cette piste B1)

- **B2 — résolveur liste → modèle d'affichage** : `resolveListView(data, saved)` produisant
  noms, caractéristiques, équipement, coûts, catégories + erreurs/avertissements de
  `validateRoster`. Pièce suivante de la piste back end ; nécessite le chargeur de données
  navigateur (`fetch` `public/` → `GameData.loadTrenchCrusade`), donc les deux vont ensemble.
- Aucun Svelte / écran / interaction (piste front).
- Configuration du service worker & manifest PWA (piste front).
- Compression/redimensionnement des photos (piste front, au moment de l'import d'image).
- Le rendu HTML/PDF lui-même et le menu de partage Android (piste front / Plan 6).
- **B3** : valeurs de campagne TC (progression XP, glorious deeds, règles de campagne),
  moteur d'étapes de fin de partie, recalcul « série ». Bloqué sur les documents de règles TC.
  Le schéma **réserve** des emplacements (`mode`, `perCharacter`, `campaign`) pour les y
  accueillir plus tard sans changement cassant.

## Anti-objectifs

- Aucun serveur, aucune API réseau (B1 ne touche ni le réseau ni le `fetch`).
- Ne pas « épaissir » le JSON avec un instantané résolu (noms/coûts gelés) : l'autonomie
  « lisible sans l'app » est couverte par l'export HTML/PDF, pas par le JSON de transfert.
- Pas d'usine à gaz : pas de dépendance de stockage lourde si un petit wrapper suffit.

## Contraintes

- TypeScript `strict`. La logique pure reste testable sans navigateur : l'API navigateur
  IndexedDB est isolée derrière un **port** (interface) injecté, avec une implémentation
  factice en test — même discipline que le `reader` injecté du Plan 1.
- Réutiliser le type `Roster` et la surface publique du moteur (`src/index.ts`) ; ne rien
  dupliquer. B1 traite le `roster` comme une donnée opaque sérialisable (il ne le résout pas).
- Vitest ; fonctions pures (schéma, migration, import) testées sans navigateur ; le store
  IndexedDB testé via son faux en mémoire.

## Approches considérées

**Modèle de données (le choix pivot) :**
1. **JSON fin + re-résolution par l'app** *(retenu)*. Léger ; toujours aligné sur les règles
   courantes ; l'app porte les données embarquées, donc les 3 exports fonctionnent. Risque :
   dérive si les données BSData d'un destinataire diffèrent → atténué par un champ `dataVersion`
   stocké + un **avertissement** à l'import.
2. **Instantané gras** (noms/coûts gelés dans le JSON). S'ouvre sans l'app et survit aux mises à
   jour, mais plus gros, redondant, et peut diverger des règles courantes. Rejeté : l'export
   HTML/PDF couvre déjà le besoin « autonome ».
3. **Hybride** (fin canonique + instantané uniquement dans les exports). Rejeté pour l'instant :
   complexité en trop ; l'export HTML/PDF jouera ce rôle au Plan 6.

**Stockage :**
- IndexedDB brut derrière un port `ListStore` *(retenu)* — pas de dépendance, et un faux
  en mémoire rend la logique testable. (Une lib type `idb` reste possible si le brut devient
  pénible ; décision laissée au plan.)

## Comment (décisions prises)

- **Schéma** (`SavedList`), fin et versionné :
  ```ts
  interface SavedList {
    schemaVersion: number;            // constante; crochet de migration à l'ouverture
    id: string;                       // uuid; identité stable pour la fusion à l'import
    modifiedAt: string;               // ISO; départage les conflits
    gameId: string;                   // ex. le game system TC
    dataVersion: string;              // version des données BSData au moment de la sauvegarde
    name: string;
    factionId: string;
    mode: 'campagne' | 'serie';
    roster: Roster;                   // le Roster du moteur (ids + quantités), re-résolu à l'ouverture
    perCharacter?: Record<string, CharacterExtras>;  // réservé Plans 4-5 (notes, photo, xp, blessures)
    campaign?: CampaignState;         // réservé Plans 4-5
  }
  ```
- **Port injecté** : `ListStore` (save/get/list/delete) sur IndexedDB ; faux en mémoire en test.
- **Sérialisation** : `exportList(saved): string` et `parseImport(text): SavedList` purs,
  avec validation de forme + de `schemaVersion` (migration si plus ancien, refus si plus récent
  que connu).
- **Import** : `resolveImport(incoming, existingById, currentDataVersion): ImportDecision` pur —
  `action: 'new' | 'conflict'`, le conflit portant les deux `modifiedAt` pour départage ;
  l'appelant (front) choisit écraser / garder-les-deux (nouvel `id`) / annuler. Un écart de
  `dataVersion` ajoute un champ d'avertissement à la décision.

## Laissé au constructeur (plan)

- Noms/index exacts des object stores IndexedDB derrière `ListStore`.
- Disposition des fichiers sous `src/` (p. ex. `src/persist/`).
- Forme précise du type `ImportDecision` (champs exacts du cas conflit/avertissement).
- Forme précise de `CharacterExtras`/`CampaignState` (ébauche réservée ; détail au Plan B3).
