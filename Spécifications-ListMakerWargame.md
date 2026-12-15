# Spécifications – Remplaçant de New Recruit

## Objectif

Créer une application de création et de suivi de listes d'armée pour jeux de figurines, sur le modèle de New Recruit, sans back-end, avec des fonctions de suivi de campagne et de partie en plus.

## Plateforme et technique

- Application web progressive (PWA), installable sur tablette Android (Chrome) et utilisable sur PC.
- Fonctionne entièrement hors ligne, sans serveur.
- Stack : Svelte + TypeScript + Vite, avec le plugin PWA de Vite.
- Stockage local : IndexedDB dans le navigateur.
- Objectif : un projet simple, sans usine à gaz, et typé pour limiter les bugs.

## Données des jeux

- Source principale : les fichiers BSData (format BattleScribe).
- Fichiers complémentaires maison pour ce qui manque à BSData (progression XP, glorious deeds, règles de campagne).
- Les documents de règles seront ajoutés au fur et à mesure qu'ils sont disponibles.

## Jeux pris en charge

- Avec BSData, première version : Trench Crusade, Warhammer 8e édition, Warhammer 11e édition, Kill Team V2, Kill Team V3.
- Fichiers maison, mise à jour ultérieure : Old West, Empire of the Dead, Warhammer Epic, et tout jeu absent de BSData.

## Navigation

1. Choix du jeu.
2. Liste des listes de l'utilisateur pour ce jeu, regroupées par légion ou faction.
3. Ouverture d'une liste en mode édition ou en mode partie.

## Validation automatique des règles

- Les règles s'appliquent automatiquement pendant l'édition.
- Indicateurs visuels rouges en cas d'impossibilité, par exemple :
  - Trench Crusade : un personnage qui prend une troisième blessure passe en rouge.
  - Trench Crusade : une liste à 700 ducats remplie à 705 affiche un avertissement rouge.

## Mode édition

- Photos à côté de chaque personnage, compressées et redimensionnées automatiquement à l'import.
- Panneau de notes par liste (zone de texte libre).
- Panneau de notes par personnage (zone de texte libre).
- Panneau XP par personnage : ronds pour les XP normaux, carrés pour les montées de niveau, selon la progression définie dans les règles de chaque jeu.

## Mode partie

- Cases à cocher pendant la partie, par exemple les glorious deeds accomplis selon le scénario.
- En fin de partie, mise à jour simplifiée de la liste pour la partie suivante (XP, blessures, etc.).

## Fin de partie et modes de jeu

La mise à jour de fin de partie est une suite d'étapes définie par jeu, dans son fichier de règles.

- Trench Crusade : dégâts des personnages, fouille ou recrutement, expérience, fouille du terrain.
- Old West : blessures, expérience, butin, argent du scénario, achats. Pas de fouille.

Deux modes de jeu, choisis à la création de la liste :

- Campagne (ex. Trench Crusade) : la liste évolue de partie en partie selon les règles de campagne.
- Série de parties (ex. Old West) : la puissance de la bande est recalculée avant chaque nouvelle partie.

## Stockage et transfert

- Les listes sont stockées localement, photos comprises (encodées dans le JSON).
- Format JSON normalisé et versionné, pour permettre de faire évoluer le format.
- Bouton Exporter : génère le fichier JSON et ouvre le menu de partage d'Android (Drive, mail, USB…).
- Bouton Importer : charge un fichier JSON sur la tablette ou le PC. Chaque liste porte un identifiant unique et une date de modification ; si elle existe déjà, une fenêtre propose d'écraser, de garder les deux ou d'annuler.
- Option : export en page HTML pour une consultation ou une impression.

## Points ouverts

- Progression XP exacte de Trench Crusade, à vérifier dans les règles officielles.
- Liste et fonctionnement des glorious deeds par scénario, à partir des documents de règles.
- Schéma détaillé du fichier JSON, à définir ensemble.
- Édition exacte des jeux Warhammer (40 000 ou Battle pour la 8e, 11e édition), du jeu derrière Old West (Legends of the Old West ?) et d'Epic (Space Marine 1989 ou Epic 40 000 1997).
- Détail des étapes de fin de partie de chaque jeu, à partir des documents de règles.

