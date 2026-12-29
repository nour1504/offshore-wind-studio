---
title: Fichiers et scripts WPS/WRF
section: Calculs
order: 5
summary: Préparer, exporter, exécuter puis importer les résultats.
related: period, independent-windows, input-data, tslist, results
---

## Préparer

Enregistrer le projet, puis ouvrir **Fichiers WRF**.
Choisir **Cluster (Slurm)** ou **Ordinateur Linux**. Les rubriques sont fermées au départ.

- **Dossiers de WRF et WPS** : chemins Linux de WRF, WPS et WPS_GEOG sur la machine de calcul.
  Un dossier parent est accepté. Les scripts cherchent le sous-dossier qui contient
  `main/wrf.exe`, `geogrid.exe` ou le relief de la résolution choisie (`topo_gmted2010_30s`
  ou `topo_gmted2010_5m`) et l'écrivent dans leur journal. La page affiche « Dossier
  utilisé ».
- **Fichiers d'entrée** : motif de chaque source ; `%Y` représente l'année. ERA5-Land et la SST
  séparée restent des sources distinctes.
- **Processus MPI** : WRF et geogrid/metgrid ; ungrib utilise toujours un seul processus.
- **En-tête Slurm** : ressources du cluster, durée, partition et environnement. Le mode éditeur
  permet de saisir les directives `#SBATCH` ; `{job}` est remplacé par le nom du calcul.
- **Fichiers** : aperçu du contenu exact. Corriger les erreurs avant l'export ; les avertissements
  sur un pas de temps non divisible ne changent pas le pas de temps.

**Extraire tous les fichiers** crée un nouveau sous-dossier dans le dossier choisi.
**Télécharger le zip** produit le même contenu, avec les droits d'exécution des scripts.
Les fichiers texte utilisent ASCII et des fins de ligne LF, y compris depuis Windows.

## Exécuter

Le paquet fonctionne sans Offshore Wind Studio. Il faut WRF/WPS, leurs bibliothèques et les
données d'entrée sur la machine de calcul. Lire d'abord son `LISEZ-MOI.txt` : ses dates,
chemins et noms de scripts correspondent au projet exporté.

1. Préparer les données avec le script fourni dans `donnees/`, ou des fichiers existants.
   Sur un ordinateur Linux, il télécharge dans le dossier des données du moteur, commun à
   tous les calculs ; ungrib lit au même endroit.
   ERA5 utilise `cdsapi` et un accès CDS sur la machine de téléchargement.
2. Depuis `wps/`, lancer `run_wps.sh` : `bash run_wps.sh` sur un ordinateur,
   `sbatch run_wps.sh` sur un cluster. Avant ungrib, il vérifie la place libre (environ 3 fois
   la taille d'un fichier GRIB par instant) ; après, qu'il y a un fichier par instant. Sinon il
   s'arrête avec la raison au lieu de laisser metgrid échouer plus loin.
3. Quand WPS est fini, depuis `wrf/`, lancer `run_wrf.sh` de la même façon. C'est le seul
   script WRF, le même sur un cluster et sur un ordinateur (seul son en-tête change) : toutes
   les fenêtres, les séries rangées par mois (ou trimestre, semaine, fenêtre), puis
   l'assemblage de la période.

S'il s'arrête (échec, coupure), relancer la même commande : il reprend à la fenêtre suivante.
Sur un cluster, avant chaque fenêtre, il vérifie qu'il lui reste le temps de la finir avant la
limite du calcul (`--time`) ; sinon il se soumet de nouveau et le nouveau calcul reprend à la
fenêtre suivante. Rien n'est à découper à la main.

WPS passe une fois par année civile, avec la marge de spin-up. Tous les `met_em` vont
dans `wps/met_em/`. Les fenêtres WRF partent à froid, de la dernière à la première, dans le
même dossier. `plan_fenetres.csv` et `manifest.json` enregistrent le plan.
Un changement de période demande un nouvel export.

## Récupérer les résultats

Garder le paquet et son `manifest.json`. Les `wrfout` couvrent **[début, fin]** ; les séries
de `wrf/tslist_periode/` couvrent **]début, fin]**, en heures depuis le début de l'étude.
Les sorties du spin-up sont mises à part dans `wrf/mise_en_route/`.

Dans **Résultats et énergie > Importer**, choisir le paquet ou son dossier `wrf/`, vérifier
l'aperçu, puis importer par copie ou par lien. Un lien sur le même disque partage les fichiers :
une modification affecte les deux chemins. Pour une référence sans éoliennes, importer de la même
façon un second paquet, produit sans parc simulé, puis le choisir en haut de la page, dans
**Sans éoliennes**.

Les moyennes de dix minutes utilisent des intervalles UTC **]t − 10 min, t]**, datés à leur
fin. Chaque valeur est constante sur le pas qui la précède ; un intervalle incomplet est
écarté. La vitesse est moyennée après calcul de sa norme, la direction depuis les composantes
moyennes.
`POWER` est une puissance par maille ; une valeur par éolienne est une reconstruction.

Ni l'ouverture d'une page ni l'export ne lancent une simulation.
