---
title: Installer le moteur WRF/WPS
section: Calcul
order: 40
summary: Installer WRF/WPS sur un PC Linux, ou sous Windows dans une WSL dédiée.
related: compute, export, getting-started
---

**Calcul > Installer** installe et vérifie WRF/WPS. Rien n'est installé au démarrage. La fenêtre dit
où va le moteur, **Linux** ou **WSL** selon l'ordinateur, ce qui sera installé et sa taille.

## Où

- **Linux** : l'ordinateur qui exécute le logiciel (un PC, ou un serveur ouvert dans un
  navigateur). **Changer** choisit un autre dossier : un dossier Linux absolu, dédié, sans espaces
  ni `..`, avec les droits d'écriture ; il peut se trouver hors du dossier personnel.
- **WSL**, sous Windows : une distribution Linux dédiée, `OffshoreWindStudio-WRF` (Ubuntu 24.04,
  utilisateur `owstudio`), créée la première fois dans le dossier des données du logiciel
  (`engine-wsl`) et réutilisée ensuite. Activer la WSL peut demander une autorisation
  administrateur et un redémarrage ; elle n'est pas toujours permise sur un PC de travail. Les
  autres distributions ne sont pas modifiées.

**Utiliser un moteur existant** : donner le dossier d'un moteur déjà installé par le logiciel ou par
son kit. Il est gardé tel quel, rien n'est recompilé.

Le dossier par défaut est `~/OffshoreWindStudioEngine/wrf4.8.0-wps4.7.0-gnu13-v3` ; un moteur
déjà installé dans le dossier d'une recette précédente (`…-v1`, `…-v2`) y est gardé et amené à
celle-ci.
Un dossier non vide étranger à l'installateur est refusé.

## Contenu

| Composant | Version |
|---|---|
| WRF officiel, em_real, GNU, dmpar | 4.8.0, commit `06d4240ae9` |
| WPS officiel, GNU, dmpar, GRIB1/GRIB2 | 4.7.0, commit `5feccecd63` |
| GNU C/C++/Fortran | 13.3.0 |
| OpenMPI | 4.1.6 |
| NetCDF C / Fortran | 4.9.2 / 4.6.1 |

Les bibliothèques conda-forge sont installées avec le moteur. zlib, libpng et JasPer proviennent
des sources WPS. Le profil conserve les versions effectivement installées et leur manifeste.

## Sorties tslist ajoutées à WRF

WRF est compilé avec `wrf-tslist.patch`, appliqué à ses sources officielles
(`share/wrf_timeseries.F` et `Registry/Registry.EM_COMMON`). Chaque fichier `.TS` reçoit cinq
valeurs de plus par ligne : RMOL (1/L), BR, UST, PBLH et POWER de la maille en kW (0 sans
paramétrisation des parcs). Un profil `.TK` s'ajoute aux autres : la TKE à chaque niveau, QKE/2
avec MYNN, TKE_PBL avec MYJ, QNSE et BouLac, valeur manquante avec les autres schémas. Rien
d'autre ne change dans WRF. Le logiciel y lit la puissance, la turbulence et la stabilité aux
points tslist.

**Calcul** lit dans `wrf.exe` ce que le WRF installé écrit : un moteur plus ancien est signalé, à
réinstaller.

## Géographie et espace

| Choix | Place | À télécharger |
|---|---|---|
| **Haute résolution**, paquet officiel du NCAR | 33 Go | 2,8 Go |
| **Basse résolution**, pour les essais et l'enseignement | 1 Go | 150 Mo |
| **Déjà sur ce PC**, un dossier WPS_GEOG | 0 Go | rien |

WRF et WPS prennent 6 Go et les bibliothèques 3 Go : il faut 42 Go en tout avec la haute
résolution, 10 Go avec la basse, 9 Go avec une géographie déjà là. Cette place comprend ce qui
sert pendant l'installation. Une géographie trouvée sur l'ordinateur est choisie d'elle-même (la
haute résolution d'abord) : rien n'est téléchargé.

La géographie téléchargée ou envoyée va à côté du moteur, dans `geog/WPS_GEOG` ou
`geog/WPS_GEOG_LOW_RES` (moteur dans `/app/ows/moteur` : `/app/ows/geog/...`). Les données
d'entrée vont dans `donnees/`, au même niveau.

Certaines options de physique particulières demandent un complément de géographie. La fenêtre ne les
propose pas : choisir **Déjà sur ce PC** avec un dossier WPS_GEOG qui les contient, ou installer
à la main avec le kit et son option `--extra`.

## Pendant l'installation

Le logiciel contrôle d'abord la place, le réseau, les outils et le dossier : une ligne ne s'affiche
que s'il y a un problème. Il télécharge ensuite, puis compile : 20 minutes à 2 heures selon la
connexion et le processeur. La page **Calcul** montre l'avancement et ses étapes.

**Arrêter** interrompt l'installation ; **Reprendre** repart où elle s'est arrêtée, les étapes
terminées sont gardées. Une erreur est dite en quelques mots (disque plein, réseau, NCAR bloqué,
compilation…) ; le détail est dans **Journal**. Un WRF sans les sorties tslist est recompilé avec
elles.

La vérification finale porte sur les sources, exécutables, bibliothèques, MPI, NetCDF et index
géographiques. Le profil est configuré après succès. Aucune donnée météo ni simulation ne fait
partie de l'installation. La recette vise Linux x86_64, glibc 2.17 ou plus récent.

## Réinstaller ou supprimer

Dans **Calcul** :

- **Réinstaller** recompile WRF et WPS à partir de leurs sources officielles, dans le même
  dossier ; les bibliothèques, la géographie, les données et les calculs sont gardés. 15 minutes
  à 1 heure selon le processeur, sans moteur utilisable pendant ce temps. C'est aussi ce qui
  ajoute les sorties tslist à un moteur installé avant la 0.7.4, et le profil `.TK` à un moteur
  de la 0.7.4.
- **Supprimer** retire WRF, WPS et les bibliothèques. La géographie, les données d'entrée et
  les calculs restent ; Réinstaller remet le moteur comme il était, bibliothèques téléchargées
  de nouveau (20 minutes à 2 heures).

Rien n'est fait tant qu'un calcul utilise le moteur. Une réinstallation interrompue se reprend
par **Reprendre**.

Pour exécuter une étude sur une autre infrastructure : [fichiers et scripts exportés](doc:export).
